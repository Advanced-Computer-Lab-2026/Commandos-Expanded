import {hydrateScheduleNumbers} from './scheduleNumbers.js';
import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import CourseDropRequest from '../models/CourseDropRequest.js';
import { ApiError } from '../utils/ApiError.js';
import { scheduleDisplayStatus } from '../utils/scheduleWorkflowRules.js';

const studentRoles = ['Normal Student', 'Advising Student'];
const components = ['lecture', 'tutorial', 'lab'];
const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const referenceId = value => String(value?._id ?? value ?? '');

function completeReviewSchedule(schedule) {
  if (schedule.validationIssues?.length || !schedule.selectedCourses.length) return false;
  const slots = schedule.assignedSlots;
  const selectedIds = new Set(schedule.selectedCourses.map(item => referenceId(item.course)));
  if (slots.some(slot => !selectedIds.has(referenceId(slot.course)) || !components.includes(slot.componentType)
    || !slot.slotId || !slot.courseOffering || !slot.groupNumber?.trim() || !slot.room?.trim()
    || !days.includes(slot.day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.startTime)
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.endTime) || slot.startTime >= slot.endTime)) return false;
  for (const item of schedule.selectedCourses) {
    if (item.isBachelorProject) continue; // Registration-only projects have no weekly slot components.
    if (!item.course) return false;
    for (const component of components) {
      if (item.course[`${component}Hours`] > 0
        && slots.filter(slot => referenceId(slot.course) === referenceId(item.course) && slot.componentType === component).length < 1) return false;
    }
  }
  return !slots.some((slot, index) => slots.slice(index + 1).some(other =>
    slot.day === other.day && slot.startTime < other.endTime && other.startTime < slot.endTime));
}

// All lookups use the authenticated student and current term; callers cannot select another student.
export async function loadMySchedule(user, processedOnly = false, registeredCoursesOnly = false) {
  if (!user?._id) throw new ApiError(401, 'Please sign in to continue.');
  if (!studentRoles.includes(user.role)) throw new ApiError(403, 'Only students can view their registered schedule.');
  const term = await AcademicTerm.findOne({ isCurrent: true })
    .select('name academicYear season teachingStartDate teachingEndDate advisingDeadline normalStudentSwapDeadline').lean();
  if (!term) return { term: null, schedule: null };
  const schedule = await Schedule.findOne({ student: user._id, term: term._id })
    .select('student term scheduleType status version studyGroup tutorialNumber selectedCourses assignedSlots validationIssues processedAt reopeningReason updatedAt')
    .populate({ path: 'selectedCourses.course', model: Course, select: 'code name creditHours lectureHours tutorialHours labHours' })
    .populate({ path: 'student', model: User, select: 'fullName studentId' }).lean();
  if (!schedule) return { term, schedule: null };
  await hydrateScheduleNumbers([schedule]);
  if (processedOnly && schedule.status !== 'Processed') {
    throw new ApiError(409, 'Your schedule must be processed before you can download or print it.');
  }
  // Visibility follows the schedule lifecycle, independently of administrative blockers.
  const workflowStatus = scheduleDisplayStatus(schedule);
  const emptiedByApprovedDrop = user.role === 'Advising Student'
    && schedule.scheduleType === 'Advising'
    && schedule.status === 'Ready for Student Review'
    && schedule.selectedCourses.length === 0
    && await CourseDropRequest.exists({ student: user._id, term: term._id, status: 'Approved' });
  const visible = schedule.status === 'Processed' || (user.role === 'Advising Student'
    && schedule.scheduleType === 'Advising' && workflowStatus === 'Ready for Student Review'
    && (completeReviewSchedule(schedule) || emptiedByApprovedDrop));
  const normalProjectDraft = registeredCoursesOnly && user.role === 'Normal Student' && schedule.scheduleType === 'Standard'
    && ['Draft', 'Reopened'].includes(schedule.status) && schedule.selectedCourses.some(row => row.isBachelorProject);
  const coursesVisible = normalProjectDraft || (registeredCoursesOnly && user.role === 'Advising Student'
    && schedule.scheduleType === 'Advising' && schedule.status === 'Draft' && !schedule.reopeningReason && !schedule.processedAt);
  if (!visible && !coursesVisible) throw new ApiError(403, 'Your schedule is not yet available for student review.');
  if (normalProjectDraft) schedule.selectedCourses = schedule.selectedCourses.filter(row => row.isBachelorProject || row.extraHoursRequest);
  return { term, schedule };
}

function courseSummary(item) {
  // Keep the saved registration values, including zero credit hours, when the catalogue changes.
  const creditHours = item.creditHours ?? item.course?.creditHours;
  if (typeof creditHours !== 'number' || !Number.isFinite(creditHours) || creditHours < 0) {
    throw new ApiError(409, 'A registered course has missing or invalid credit hours. Please contact your coordinator.');
  }
  return {
    id: referenceId(item.course) || referenceId(item._id),
    courseCode: item.courseCode || item.course?.code || 'Unavailable',
    courseName: item.courseName || item.course?.name || 'Unavailable',
    creditHours,
  };
}

function summarize({ term, schedule }) {
  const courses = (schedule?.selectedCourses || []).map(courseSummary);
  return {
    term: term ? { id: referenceId(term), name: term.name, academicYear: term.academicYear, season: term.season } : null,
    schedule: schedule ? {
      id: referenceId(schedule), status: schedule.status, scheduleType: schedule.scheduleType,
      version: schedule.version, studyGroup: schedule.studyGroup || null, tutorialNumber: schedule.tutorialNumber || null,
      processedAt: schedule.processedAt, updatedAt: schedule.updatedAt,
    } : null,
    courses,
    // Compute from the same displayed records rather than trusting a potentially stale stored total.
    totalRegisteredHours: courses.reduce((total, course) => total + course.creditHours, 0),
    canExport: schedule?.status === 'Processed',
  };
}

async function slotDetails(schedule) {
  const slots = schedule.assignedSlots || [];
  const offeringIds = [...new Set(slots.map(slot => referenceId(slot.courseOffering)).filter(Boolean))];
  const offerings = offeringIds.length ? await CourseOffering.find({ _id: { $in: offeringIds }, term: schedule.term })
    .select('course slots._id slots.instructor').lean() : [];
  const offeringById = new Map(offerings.map(offering => [referenceId(offering), offering]));
  return [...slots].sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day)
    || (a.startTime || '').localeCompare(b.startTime || '')).map(slot => {
    const offering = offeringById.get(referenceId(slot.courseOffering));
    const offeredSlot = referenceId(offering?.course) === referenceId(slot.course)
      ? offering?.slots.find(item => referenceId(item) === referenceId(slot.slotId)) : null;
    return {
      id: referenceId(slot._id), slotId: referenceId(slot.slotId), courseId: referenceId(slot.course),
      componentType: slot.componentType, groupNumber: slot.groupNumber || null, tutorialNumber: slot.tutorialNumber || null,
      day: slot.day || null, startTime: slot.startTime || null, endTime: slot.endTime || null,
      room: slot.room || null, instructor: offeredSlot?.instructor || null,
    };
  });
}

export async function getMyRegisteredCourses(user) {
  return summarize(await loadMySchedule(user, false, true));
}

export async function getMyRegisteredCourseSlots(user, courseId) {
  if (typeof courseId !== 'string' || !mongoose.isValidObjectId(courseId)) throw new ApiError(400, 'Invalid course id.');
  const data = await loadMySchedule(user, false, user.role === 'Normal Student');
  const course = summarize(data).courses.find(item => item.id === courseId);
  if (!course) throw new ApiError(404, 'This course is not registered in your current schedule.');
  const slots = (await slotDetails(data.schedule)).filter(slot => slot.courseId === course.id);
  return { course, schedule: summarize(data).schedule, slots };
}

export async function getMyProcessedSchedule(user) {
  const data = await loadMySchedule(user, true);
  if (!data.schedule) throw new ApiError(404, 'No processed schedule is available for the current term.');
  const summary = summarize(data);
  const registeredIds = new Set(summary.courses.map(course => course.id));
  return {
    ...summary,
    student: { fullName: data.schedule.student?.fullName || user.fullName, studentId: data.schedule.student?.studentId || null },
    slots: (await slotDetails(data.schedule)).filter(slot => registeredIds.has(slot.courseId)),
  };
}
