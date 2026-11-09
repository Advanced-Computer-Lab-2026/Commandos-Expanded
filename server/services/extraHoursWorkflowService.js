import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import User from '../models/User.js';
import FinancialRecord from '../models/FinancialRecord.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import { ApiError } from '../utils/ApiError.js';
import { cents } from '../utils/advisingRules.js';
import mongoose from 'mongoose';

/**
 * Logic for calculating standard credit hour allowance based on semester.
 */
function getStandardAllowance(semester) {
  if (semester >= 3 && semester <= 4) return 34;
  if (semester >= 5 && semester <= 6) return 30;
  if (semester === 7) return 28;
  if (semester >= 8) return 24;
  return 34; // Default
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function createRequest(actor, { studentId, termId, courses }) {
  if (!mongoose.isValidObjectId(studentId) || !mongoose.isValidObjectId(termId)) {
    throw new ApiError(400, 'A valid student and academic term are required.');
  }
  if (!Array.isArray(courses) || courses.length === 0) {
    throw new ApiError(400, 'Select at least one course for the extra-hours request.');
  }

  const student = await User.findById(studentId);
  if (!student) throw new ApiError(404, 'Student not found.');

  if (student.role !== 'Advising Student') {
    throw new ApiError(400, 'Extra credit hours can only be requested for an advising student.');
  }
  if (student.assignedAdvisor && student.assignedAdvisor.toString() !== actor._id.toString()) {
    throw new ApiError(403, 'You can only request extra hours for a student assigned to you.');
  }

  if (student.academicStanding === 'Probation') {
    throw new ApiError(400, 'Probation students are not eligible for extra credit hours.');
  }

  const standardAllowance = getStandardAllowance(student.currentSemester);

  // The request adds courses to the term schedule. Enforce the limit against
  // the student's existing and already-requested courses, not against this
  // request in isolation.
  const schedule = await Schedule.findOne({ student: studentId, term: termId }).lean();
  const scheduledCourses = schedule?.selectedCourses ?? [];
  const scheduledIds = new Set(scheduledCourses.map(row => String(row.course?._id ?? row.course ?? '')));
  const scheduledCodes = new Set(scheduledCourses.map(row => String(row.courseCode ?? '').trim().toUpperCase()).filter(Boolean));
  const scheduledHours = scheduledCourses.length
    ? scheduledCourses.reduce((sum, row) => sum + Number(row.creditHours || 0), 0)
    : Number(schedule?.totalRegisteredHours || 0);

  const openRequests = await ExtraHoursRequest.find({
    student: studentId,
    term: termId,
    coordinatorDecision: { $in: ['Pending', 'Approved'] },
  }).select('requestedCourses').lean();
  const reservedIds = new Set();
  const reservedCodes = new Set();
  let reservedHours = 0;
  for (const request of openRequests) {
    for (const row of request.requestedCourses ?? []) {
      const id = String(row.course?._id ?? row.course ?? '');
      const code = String(row.courseCode ?? '').trim().toUpperCase();
      if ((id && scheduledIds.has(id)) || (code && scheduledCodes.has(code))) continue;
      if ((id && reservedIds.has(id)) || (code && reservedCodes.has(code))) continue;
      if (id) reservedIds.add(id);
      if (code) reservedCodes.add(code);
      reservedHours += Number(row.creditHours || 0);
    }
  }

  const courseIds = courses.map(row => row?.courseId ?? row?.course?._id ?? row?.course);
  if (courseIds.some(id => !mongoose.isValidObjectId(id)) || new Set(courseIds.map(String)).size !== courseIds.length) {
    throw new ApiError(400, 'The course selection is invalid or contains duplicates.');
  }
  const offerings = await CourseOffering.find({
    term: termId,
    isPublished: true,
    course: { $in: courseIds },
  }).populate('course').lean();
  const offeringByCourseId = new Map(offerings
    .filter(row => row.course)
    .map(row => [String(row.course._id), row]));

  let totalRequestedHours = 0;
  let totalCostCents = 0;
  const itemizedCourses = courses.map((input, index) => {
    const courseId = String(courseIds[index]);
    const offering = offeringByCourseId.get(courseId);
    const course = offering?.course;
    if (!course || !offering.eligibleMajorGroups?.some(group =>
      (group.major === 'Both' || group.major === student.major) && group.semester === student.currentSemester)) {
      throw new ApiError(400, 'One or more selected courses are not eligible for this student in the selected term.');
    }

    const courseCode = String(course.code).trim().toUpperCase();
    if (scheduledIds.has(courseId) || scheduledCodes.has(courseCode)
      || reservedIds.has(courseId) || reservedCodes.has(courseCode)) {
      throw new ApiError(409, `${courseCode} is already scheduled or included in another extra-hours request.`);
    }

    const creditHours = Number(course.creditHours);
    if (!Number.isFinite(creditHours) || creditHours <= 0) {
      throw new ApiError(400, `${courseCode} has invalid credit-hour data.`);
    }
    const hasPriorAttempt = (student.academicResults ?? []).some(result =>
      String(result.course?._id ?? result.course ?? '') === courseId
      || String(result.courseCode ?? '').trim().toUpperCase() === courseCode)
      || (student.failedCourses ?? []).some(value => String(value?._id ?? value) === courseId)
      || (student.unattendedCourses ?? []).some(value => String(value?._id ?? value) === courseId);
    if (input.isRepeated && !hasPriorAttempt) {
      throw new ApiError(400, `${courseCode} cannot be marked as repeated because the student has no recorded prior attempt.`);
    }
    const isRepeated = Boolean(input.isRepeated || hasPriorAttempt);
    const pricePerHour = isRepeated ? 1000 : 800;
    const subtotal = creditHours * pricePerHour;
    totalRequestedHours += creditHours;
    totalCostCents += cents(subtotal);
    return {
      course: course._id,
      courseCode,
      courseName: course.name,
      creditHours,
      isRepeated,
      pricePerHour,
      subtotal,
    };
  });

  const isGraduatingWithinYear = Number(student.currentSemester) >= 7;
  const maxAllowed = Math.min(34, isGraduatingWithinYear ? 34 : standardAllowance + 3);
  const projectedTotalHours = scheduledHours + reservedHours + totalRequestedHours;
  if (projectedTotalHours > maxAllowed) {
    throw new ApiError(400, `This request would bring the student's term total to ${projectedTotalHours} hours. The maximum for this student is ${maxAllowed} hours.`);
  }

  const request = await ExtraHoursRequest.create({
    student: studentId,
    advisor: actor._id,
    term: termId,
    requestedCourses: itemizedCourses,
    totalRequestedHours,
    totalCost: totalCostCents / 100,
    coordinatorDecision: 'Pending',
    settlementStatus: 'Awaiting Coordinator Approval',
  });

  return request;
}

export async function listRequests(actor, filters) {
  const query = {};
  if (actor.role === 'Advising Student') {
    query.student = actor._id;
    query.coordinatorDecision = 'Approved';
  } else {
    if (actor.role === 'Advisor') query.advisor = actor._id;
    const studentSearch = String(filters.studentId ?? '').trim();
    if (studentSearch) {
      const matchedStudents = await User.find({
        studentId: { $regex: `^${escapeRegex(studentSearch)}`, $options: 'i' },
      }).select('_id').lean();
      const studentIds = matchedStudents.map(student => student._id);
      if (mongoose.isValidObjectId(studentSearch)) studentIds.push(studentSearch);
      if (!studentIds.length) return [];
      query.student = { $in: studentIds };
    }
    if (actor.role !== 'Advisor' && filters.advisorId) query.advisor = filters.advisorId;
    if (filters.decision) query.coordinatorDecision = filters.decision;
    if (filters.settlementStatus) query.settlementStatus = filters.settlementStatus;
  }

  return await ExtraHoursRequest.find(query)
    .populate('student', 'fullName studentId academicStanding currentSemester')
    .populate('advisor', 'fullName')
    .populate('reviewedBy', 'fullName')
    .sort({ createdAt: -1 });
}

export async function decideRequest(actor, requestId, { decision, note }) {
  const request = await ExtraHoursRequest.findById(requestId);
  if (!request) throw new ApiError(404, 'Request not found.');

  if (request.coordinatorDecision !== 'Pending') {
    throw new ApiError(400, 'Only pending requests can be adjudicated.');
  }

  request.coordinatorDecision = decision;
  request.coordinatorResponseNote = note;
  request.reviewedBy = actor._id;
  request.reviewedAt = new Date();

  if (decision === 'Approved') {
    request.settlementStatus = 'Awaiting Payment Choice';
  } else {
    request.settlementStatus = 'Cancelled';
  }

  return await request.save();
}

export async function withdrawRequest(actor, requestId) {
  const request = await ExtraHoursRequest.findById(requestId);
  if (!request) throw new ApiError(404, 'Request not found.');

  // Only the requesting advisor can withdraw, and only if pending
  if (request.advisor.toString() !== actor._id.toString()) {
    throw new ApiError(403, 'Only the requesting advisor can withdraw this request.');
  }
  if (request.coordinatorDecision !== 'Pending' || request.settlementStatus !== 'Awaiting Coordinator Approval') {
    throw new ApiError(400, 'Approved or rejected requests cannot be withdrawn.');
  }

  request.coordinatorDecision = 'Rejected';
  request.coordinatorResponseNote = 'Withdrawn by requesting Advisor.';
  request.settlementStatus = 'Cancelled';

  return await request.save();
}

export async function settlePayment(actor, requestId, { option }) {
  const request = await ExtraHoursRequest.findById(requestId);
  if (!request) throw new ApiError(404, 'Request not found.');

  const student = await User.findById(request.student);
  if (actor.role === 'Advising Student' && actor._id.toString() !== student._id.toString()) {
    throw new ApiError(403, 'You can only settle your own request.');
  }

  if (request.settlementStatus !== 'Awaiting Payment Choice') {
    throw new ApiError(400, 'Request is not awaiting payment.');
  }

  if (option === 'Wallet') {
    if (student.walletBalance < request.totalCost) {
      throw new ApiError(400, 'Insufficient wallet balance.');
    }
    student.walletBalance -= request.totalCost;
    await student.save();
  }

  // Create financial record
  await FinancialRecord.create({
    student: student._id,
    request: requestId,
    amount: request.totalCost,
    recordType: option === 'Wallet' ? 'Payment Receipt' : 'Deferred-Payment Confirmation',
    settlementOption: option,
    status: option === 'Deferred Installment' ? 'Deferred' : 'Completed',
  });

  request.settlementStatus = option === 'Deferred Installment' ? 'Deferred to Next Installment' : 'Paid';
  request.settlementOption = option;
  request.isHoursActivated = true;

  return await request.save();
}
