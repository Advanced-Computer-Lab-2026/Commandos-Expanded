import { slotAllowsMajor, effectiveSlotMajor } from '../utils/slotMajor.js';
import {hydrateScheduleNumbers} from './scheduleNumbers.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import {registeredCourseCodes, standardScheduleDestinations, taughtCourseCodes} from '../utils/standardScheduleDestinations.js';
import mongoose from 'mongoose';
import { deadlineAvailability } from './academicTermService.js';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { loadMySchedule } from './studentScheduleViewService.js';

const studentRoles = ['Normal Student', 'Advising Student'];
const publicFields = 'student term scheduleType status studyGroup tutorialNumber selectedCourses assignedSlots validationIssues updatedAt';

function formatSchedule(schedule) {
  return {
    ...schedule,
    assignedSlots: schedule.assignedSlots.map(slot => ({
      ...slot, courseCode: slot.course?.code || schedule.selectedCourses.find(course =>
        String(course.course?._id ?? course.course) === String(slot.course?._id ?? slot.course))?.courseCode || schedule.selectedCourses.find(course =>
        String(course.course?._id ?? course.course) === String(slot.course?._id ?? slot.course))?.course?.code || 'Unknown',
      courseName: slot.course?.name || schedule.selectedCourses.find(course =>
        String(course.course?._id ?? course.course) === String(slot.course?._id ?? slot.course))?.courseName || schedule.selectedCourses.find(course =>
        String(course.course?._id ?? course.course) === String(slot.course?._id ?? slot.course))?.course?.name || 'Course name unavailable',
    })),
  };
}

export async function viewSchedule(userId, studentId, role) {
  if (![...studentRoles, 'Administrator', 'Coordinator', 'Advisor'].includes(role)) throw new ApiError(403, 'Schedule access is not permitted.');
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Invalid student id.');
  if (studentRoles.includes(role) && String(userId) !== String(studentId)) {
    throw new ApiError(403, 'You can only view your own schedule.');
  }
  let schedule;
  if (studentRoles.includes(role)) {
    ({ schedule } = await loadMySchedule({ _id: userId, role }));
  } else {
    const term = await AcademicTerm.findOne({ isCurrent: true }).select('_id').lean();
    if (term) schedule = await Schedule.findOne({ student: studentId, term: term._id })
      .select(publicFields).populate('assignedSlots.course', 'code name').lean();
  }
  if (!schedule) throw new ApiError(404, 'No schedule is available for the current term.');
  await hydrateScheduleNumbers([schedule]);
  return formatSchedule(schedule);
}

export async function listStudentSchedules(query = {}, role) {
  if (!['Advisor', 'Coordinator', 'Administrator'].includes(role)) throw new ApiError(403, 'Staff access is required.');
  const page = Number(query.page ?? 1), limit = Number(query.limit ?? 12);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new ApiError(400, 'Invalid schedule pagination.');
  }
  const term = await AcademicTerm.findOne({ isCurrent: true }).select('_id name academicYear season').lean();
  if (!term) return { items: [], total: 0, page, limit, term: null };
  const filter = { term: term._id, $or: [
    { scheduleType: 'Standard', status: 'Processed' },
    { scheduleType: 'Advising', status: { $in: ['Draft', 'Ready for Student Review', 'Processed', 'Reopened'] } },
  ] };
  const [schedules, total] = await Promise.all([
    Schedule.find(filter).sort({ 'student': 1 }).skip((page - 1) * limit).limit(limit)
      .select('student term scheduleType status studyGroup tutorialNumber selectedCourses assignedSlots updatedAt')
      .populate('student', 'fullName studentId role studentType')
      .populate('selectedCourses.course', 'code name')
      .populate('assignedSlots.course', 'code name').lean(),
    Schedule.countDocuments(filter),
  ]);
  await hydrateScheduleNumbers(schedules);
  return { term, total, page, limit, items: schedules.map(schedule => ({
    id: String(schedule._id), student: schedule.student ? {
      id: String(schedule.student._id), fullName: schedule.student.fullName,
      studentId: schedule.student.studentId || '',
      studentType: schedule.student.studentType || schedule.student.role,
    } : null,
    scheduleType: schedule.scheduleType, status: schedule.status, studyGroup: schedule.studyGroup, tutorialNumber: schedule.tutorialNumber, updatedAt: schedule.updatedAt,
    assignedSlots: schedule.assignedSlots.map(slot => ({
      ...slot, courseCode: slot.course?.code || schedule.selectedCourses.find(item =>
        String(item.course?._id ?? item.course) === String(slot.course?._id ?? slot.course))?.courseCode || 'Unknown',
      courseName: slot.course?.name || schedule.selectedCourses.find(item =>
        String(item.course?._id ?? item.course) === String(slot.course?._id ?? slot.course))?.courseName || '',
    })),
  })) };
}

export async function findEligibleSwapGroups(userId, query = {}) {
  const page = Number(query.page ?? 1), limit = Number(query.limit ?? 20);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError(400, 'Invalid swap pagination.');
  }
  const { schedule, term } = await loadMySchedule({ _id: userId, role: 'Normal Student' });
  if (!schedule) throw new ApiError(404, 'You must have a current-term schedule to view eligible swaps.');
  if (schedule.scheduleType !== 'Standard' || schedule.status !== 'Processed') throw new ApiError(403, 'Only a processed standard schedule can be used for whole-schedule swaps.');
  const student = await User.findById(userId).select('major currentSemester').lean();
  if (!student) throw new ApiError(404, 'Student not found.');
  const codes = registeredCourseCodes(schedule);
  if (codes.length !== schedule.selectedCourses.length) throw new ApiError(409, 'Your schedule has missing or duplicate course codes. Contact your coordinator.');
  const templates = await ScheduleTemplate.find({ term: schedule.term, isPublished: true,
    major: student.major, semester: student.currentSemester,
    $expr: { $setEquals: ['$courseCodes', taughtCourseCodes(schedule)] } })
    .populate('courseIds', 'code name').populate('slots.course', 'code name').lean();
  const offeringIds=[...new Set(templates.flatMap(template=>template.slots.map(slot=>String(slot.courseOffering))))];
  const offerings=offeringIds.length?await CourseOffering.find({_id:{$in:offeringIds},term:schedule.term,isPublished:true}).select('course slots eligibleMajorGroups').lean():[];
  const byOffering=new Map(offerings.map(offering=>[String(offering._id),offering]));
  const currentTemplates=templates.filter(template=>template.slots.every(slot=>{
    const offering=byOffering.get(String(slot.courseOffering));
    const live=offering?.slots.find(item=>String(item._id)===String(slot.slotId));
    return live && slotAllowsMajor(live, student.major, offering.eligibleMajorGroups) && (slot.major || effectiveSlotMajor(live, offering.eligibleMajorGroups)) === effectiveSlotMajor(live, offering.eligibleMajorGroups) && String(offering.course)===String(slot.course?._id??slot.course) &&
      ['componentType','groupNumber','tutorialNumber','day','startTime','endTime','room'].every(field=>(slot[field]??'')===(live[field]??''));
  }));
  const destinations = currentTemplates.flatMap(template => standardScheduleDestinations(template, schedule))
    .sort((a,b)=>a.studyGroup.localeCompare(b.studyGroup,undefined,{numeric:true}) || String(a.tutorialNumber??'').localeCompare(String(b.tutorialNumber??''),undefined,{numeric:true}));
  return { term, availability: deadlineAvailability(term, 'swap'), currentSchedule: formatSchedule(schedule), items: destinations.slice((page-1)*limit,page*limit).map(formatSchedule), total: destinations.length, page, limit };
}
