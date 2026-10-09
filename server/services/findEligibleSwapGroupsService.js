import mongoose from 'mongoose';
import { deadlineAvailability } from './academicTermService.js';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { loadMySchedule } from './studentScheduleViewService.js';

const studentRoles = ['Normal Student', 'Advising Student'];
const publicFields = 'student term scheduleType status studyGroup selectedCourses assignedSlots validationIssues updatedAt';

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
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Invalid student id.');
  if (role === 'Advisor' && !(await User.exists({ _id: studentId, role: 'Advising Student' }))) {
    throw new ApiError(403, 'Advisors may only view advising students\' schedules.');
  }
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
  if (role === 'Advisor' && schedule.scheduleType !== 'Advising') throw new ApiError(403, 'Advisors may only view advising students\' schedules.');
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
  if (role === 'Advisor') {
    const students = await User.find({ role: 'Advising Student' }).select('_id').lean();
    filter.student = { $in: students.map(student => student._id) };
    filter.$or = [filter.$or[1]];
  }
  const [schedules, total] = await Promise.all([
    Schedule.find(filter).sort({ 'student': 1 }).skip((page - 1) * limit).limit(limit)
      .select('student scheduleType status selectedCourses assignedSlots updatedAt')
      .populate('student', 'fullName studentId role studentType')
      .populate('selectedCourses.course', 'code name')
      .populate('assignedSlots.course', 'code name').lean(),
    Schedule.countDocuments(filter),
  ]);
  return { term, total, page, limit, items: schedules.map(schedule => ({
    id: String(schedule._id), student: schedule.student ? {
      id: String(schedule.student._id), fullName: schedule.student.fullName,
      studentId: schedule.student.studentId || '',
      studentType: schedule.student.studentType || schedule.student.role,
    } : null,
    scheduleType: schedule.scheduleType, status: schedule.status, updatedAt: schedule.updatedAt,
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
  const courses = schedule.selectedCourses.map(item => new mongoose.Types.ObjectId(String(item.course?._id ?? item.course)));
  // Match courses in MongoDB, then select one timetable per named group before pagination.
  const [result] = await Schedule.aggregate([
    { $match: { term: schedule.term, student: { $ne: new mongoose.Types.ObjectId(String(userId)) },
      status: 'Processed', scheduleType: 'Standard', studyGroup: { $nin: [null, '', schedule.studyGroup] },
      $expr: { $setEquals: ['$selectedCourses.course', courses] } } },
    { $sort: { updatedAt: -1, _id: 1 } },
    { $group: { _id: '$studyGroup', schedule: { $first: '$$ROOT' } } },
    { $sort: { _id: 1 } },
    { $facet: { total: [{ $count: 'count' }], items: [{ $skip: (page - 1) * limit }, { $limit: limit },
      { $replaceRoot: { newRoot: '$schedule' } },
      { $project: { studyGroup: 1, selectedCourses: 1, assignedSlots: 1, status: 1, term: 1 } }] } },
  ]);
  const items = await Schedule.populate(result.items, [
    { path: 'assignedSlots.course', select: 'code name' },
    { path: 'selectedCourses.course', select: 'code name' },
  ]);
  return { term, availability: deadlineAvailability(term, 'swap'), items: items.map(formatSchedule), total: result.total[0]?.count ?? 0, page, limit };
}
