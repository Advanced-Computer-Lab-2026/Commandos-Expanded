import mongoose from 'mongoose';
import CourseDropRequest from '../models/CourseDropRequest.js';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import { notifyStudent } from '../services/studentNotificationService.js';
import { ApiError } from '../utils/ApiError.js';

const requestFields = 'student course term reason status reviewedBy reviewedAt createdAt';
const idOf = value => String(value?._id ?? value ?? '');
const roundHours = value => Math.round(value * 1e6) / 1e6;

function ownsReservedSeat(schedule, slot) {
  const course = schedule.selectedCourses.find(item => idOf(item.course) === idOf(slot.course));
  return slot.capacityReserved === true || (slot.capacityReserved !== false && !course?.extraHoursRequest);
}

function presentRequest(request) {
  return {
    id: String(request._id),
    reason: request.reason,
    status: request.status,
    createdAt: request.createdAt,
    reviewedAt: request.reviewedAt,
    student: request.student && {
      id: idOf(request.student),
      fullName: request.student.fullName,
      studentId: request.student.studentId || '',
    },
    course: request.course && {
      id: idOf(request.course),
      code: request.course.code,
      name: request.course.name,
    },
    term: request.term && { id: idOf(request.term), name: request.term.name },
    reviewedBy: request.reviewedBy && {
      id: idOf(request.reviewedBy),
      fullName: request.reviewedBy.fullName,
    },
  };
}

export async function createDropRequest(req, res) {
  if (req.user.role !== 'Advising Student') throw new ApiError(403, 'Only advising students can request a course drop.');
  const { courseId, termId, reason } = req.body ?? {};
  if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(termId)) {
    throw new ApiError(400, 'A valid course and term are required.');
  }
  if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 2000) {
    throw new ApiError(400, 'Please provide a reason of no more than 2000 characters.');
  }

  const [term, schedule] = await Promise.all([
    AcademicTerm.findOne({ _id: termId, isCurrent: true }).select('_id').lean(),
    Schedule.findOne({
      student: req.user._id,
      term: termId,
      scheduleType: 'Advising',
      status: 'Ready for Student Review',
    }).select('selectedCourses').lean(),
  ]);
  if (!term || !schedule) throw new ApiError(409, 'Drop requests are only available for a schedule ready for student review.');
  if (!schedule.selectedCourses.some(item => idOf(item.course) === String(courseId))) {
    throw new ApiError(400, 'The selected course is not part of your current advising schedule.');
  }
  if (await CourseDropRequest.exists({ student: req.user._id, course: courseId, term: termId, status: 'Pending' })) {
    throw new ApiError(409, 'A pending drop request already exists for this course.');
  }

  try {
    const request = await CourseDropRequest.create({
      student: req.user._id,
      course: courseId,
      term: termId,
      reason: reason.trim(),
    });
    await request.populate([
      { path: 'student', select: 'fullName studentId' },
      { path: 'course', select: 'code name' },
      { path: 'term', select: 'name' },
    ]);
    res.status(201).json({ request: presentRequest(request) });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'A pending drop request already exists for this course.');
    throw error;
  }
}

export async function listMyDropRequests(req, res) {
  if (req.user.role !== 'Advising Student') throw new ApiError(403, 'Only advising students can view their drop requests.');
  const term = await AcademicTerm.findOne({ isCurrent: true }).select('_id').lean();
  const requests = term ? await CourseDropRequest.find({ student: req.user._id, term: term._id })
    .sort({ createdAt: -1, _id: -1 })
    .select('course status createdAt')
    .lean() : [];
  res.json({ requests: requests.map(request => ({
    courseId: idOf(request.course),
    status: request.status,
    createdAt: request.createdAt,
  })) });
}

export async function listDropRequests(req, res) {
  if (req.user.role !== 'Advisor') throw new ApiError(403, 'Only advisors can review course drop requests.');
  const students = await User.find({ role: 'Advising Student', assignedAdvisor: req.user._id })
    .select('_id')
    .lean();
  const requests = students.length ? await CourseDropRequest.find({ student: { $in: students.map(student => student._id) } })
    .sort({ createdAt: -1, _id: -1 })
    .select(requestFields)
    .populate('student', 'fullName studentId')
    .populate('course', 'code name')
    .populate('term', 'name')
    .populate('reviewedBy', 'fullName')
    .lean() : [];
  res.json({ items: requests.map(presentRequest) });
}

export async function reviewDropRequest(req, res) {
  if (req.user.role !== 'Advisor') throw new ApiError(403, 'Only advisors can review course drop requests.');
  const { id } = req.params;
  const { status } = req.body ?? {};
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid drop request identifier.');
  if (!['Approved', 'Rejected'].includes(status)) throw new ApiError(400, 'Decision must be Approved or Rejected.');

  const reviewed = await CourseDropRequest.db.transaction(async session => {
    const request = await CourseDropRequest.findById(id).session(session);
    if (!request) throw new ApiError(404, 'Drop request not found.');
    if (request.status !== 'Pending') throw new ApiError(409, 'This drop request has already been reviewed.');

    const student = await User.findOne({ _id: request.student, role: 'Advising Student' })
      .select('assignedAdvisor')
      .session(session)
      .lean();
    if (!student || idOf(student.assignedAdvisor) !== String(req.user._id)) {
      throw new ApiError(403, 'You can only review requests from your assigned students.');
    }

    const course = await Course.findById(request.course).select('code').session(session).lean();
    let courseCode = course?.code;
    if (status === 'Approved') {
      const currentTerms = await AcademicTerm.find({ isCurrent: true }).limit(2).session(session).lean();
      if (currentTerms.length !== 1 || idOf(currentTerms[0]) !== idOf(request.term)) {
        throw new ApiError(409, 'Only a request for the current term can be approved.');
      }

      const schedule = await Schedule.findOne({
        student: request.student,
        term: currentTerms[0]._id,
        scheduleType: 'Advising',
      }).session(session);
      if (!schedule || schedule.status !== 'Ready for Student Review') {
        throw new ApiError(409, 'The student schedule must be Ready for Student Review before this request can be approved.');
      }

      const courseRows = schedule.selectedCourses.filter(item => idOf(item.course) === idOf(request.course));
      if (!courseRows.length) throw new ApiError(409, 'The requested course is no longer in the student schedule.');
      if (!courseCode) courseCode = courseRows[0].courseCode;
      if (!courseCode) throw new ApiError(409, 'The requested course details are unavailable.');

      const removedHours = courseRows.reduce((total, item) => {
        if (!Number.isFinite(item.creditHours) || item.creditHours < 0) {
          throw new ApiError(409, 'The requested course has invalid credit-hour data.');
        }
        return total + item.creditHours;
      }, 0);
      const remainingCourses = schedule.selectedCourses.filter(item => idOf(item.course) !== idOf(request.course));
      const totalRegisteredHours = remainingCourses.reduce((total, item) => {
        if (!Number.isFinite(item.creditHours) || item.creditHours < 0) {
          throw new ApiError(409, 'The schedule has invalid credit-hour data.');
        }
        return total + item.creditHours;
      }, 0);
      if (!Number.isFinite(schedule.allowedCreditHours) || !Number.isFinite(schedule.remainingCreditHours)) {
        throw new ApiError(409, 'The schedule credit-hour totals are unavailable.');
      }

      const removedSlots = schedule.assignedSlots.filter(slot => idOf(slot.course) === idOf(request.course));
      const releasedSlots = new Set();
      for (const assigned of removedSlots) {
        if (!ownsReservedSeat(schedule, assigned)) continue;
        const key = `${idOf(assigned.courseOffering)}:${idOf(assigned.slotId)}`;
        if (releasedSlots.has(key)) continue;
        releasedSlots.add(key);

        const offering = await CourseOffering.findOne({
          _id: assigned.courseOffering,
          term: currentTerms[0]._id,
          course: request.course,
        }).session(session);
        const offeredSlot = offering?.slots.id(assigned.slotId);
        if (!offering || !offeredSlot
          || !Number.isInteger(offeredSlot.maxCapacity)
          || !Number.isInteger(offeredSlot.assignedStudentCount)
          || offeredSlot.assignedStudentCount < 1
          || !Number.isInteger(offeredSlot.remainingCapacity)
          || offeredSlot.remainingCapacity !== offeredSlot.maxCapacity - offeredSlot.assignedStudentCount) {
          throw new ApiError(409, 'A course seat could not be verified for release. No changes were applied.');
        }

        const released = await CourseOffering.updateOne(
          {
            _id: offering._id,
            __v: offering.__v,
            slots: { $elemMatch: {
              _id: offeredSlot._id,
              maxCapacity: offeredSlot.maxCapacity,
              assignedStudentCount: offeredSlot.assignedStudentCount,
              remainingCapacity: offeredSlot.remainingCapacity,
            } },
          },
          { $inc: { 'slots.$.assignedStudentCount': -1, 'slots.$.remainingCapacity': 1, __v: 1 } },
          { session }
        );
        if (released.modifiedCount !== 1) {
          throw new ApiError(409, 'A course seat changed while approving this request. No changes were applied.');
        }
      }

      schedule.selectedCourses = remainingCourses;
      schedule.assignedSlots = schedule.assignedSlots.filter(slot => idOf(slot.course) !== idOf(request.course));
      schedule.totalRegisteredHours = roundHours(totalRegisteredHours);
      schedule.extraCreditHours = roundHours(Math.max(0, totalRegisteredHours - schedule.allowedCreditHours));
      schedule.remainingCreditHours = roundHours(schedule.remainingCreditHours + removedHours);
      schedule.version += 1;
      await schedule.save({ session });
    } else if (!courseCode) {
      courseCode = 'the course';
    }

    const updated = await CourseDropRequest.findOneAndUpdate(
      { _id: request._id, status: 'Pending' },
      { $set: { status, reviewedBy: req.user._id, reviewedAt: new Date() } },
      { returnDocument: 'after', runValidators: true, session }
    );
    if (!updated) throw new ApiError(409, 'This drop request has already been reviewed.');

    await notifyStudent({
      studentId: request.student,
      event: 'courseDropDecision',
      sourceId: request._id,
      message: status === 'Approved'
        ? `Your request to drop ${courseCode} has been approved.`
        : `Your request to drop ${courseCode} was rejected.`,
      session,
    });

    const populated = await CourseDropRequest.findById(updated._id)
      .select(requestFields)
      .populate('student', 'fullName studentId')
      .populate('course', 'code name')
      .populate('term', 'name')
      .populate('reviewedBy', 'fullName')
      .session(session)
      .lean();
    return presentRequest(populated);
  });
  res.json({ request: reviewed });
}
