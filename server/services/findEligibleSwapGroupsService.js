import mongoose from 'mongoose';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { ApiError } from '../utils/ApiError.js';
import { loadMySchedule } from './studentScheduleViewService.js';

const studentRoles = ['Normal Student', 'Advising Student'];
const publicFields = 'student term scheduleType status studyGroup selectedCourses assignedSlots validationIssues updatedAt';

function courseSet(schedule) {
  return schedule.selectedCourses.map(course => String(course.course?._id ?? course.course ?? course.courseCode)).sort().join(',');
}

function formatSchedule(schedule) {
  return {
    ...schedule,
    assignedSlots: schedule.assignedSlots.map(slot => ({
      ...slot, courseCode: slot.course?.code || schedule.selectedCourses.find(course =>
        String(course.course?._id ?? course.course) === String(slot.course?._id ?? slot.course))?.courseCode || 'Unknown',
    })),
  };
}

export async function viewSchedule(userId, studentId, role) {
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
      .select(publicFields).populate('assignedSlots.course', 'code').lean();
  }
  if (!schedule) throw new ApiError(404, 'No schedule is available for the current term.');
  return formatSchedule(schedule);
}

export async function findEligibleSwapGroups(userId) {
  const { schedule } = await loadMySchedule({ _id: userId, role: 'Normal Student' });
  if (!schedule) throw new ApiError(404, 'You must have a current-term schedule to view eligible swaps.');
  const ownCourses = courseSet(schedule);
  // Limit the database result to current-term processed schedules and public timetable fields.
  const candidates = await Schedule.find({ term: schedule.term, student: { $ne: userId }, status: 'Processed' })
    .select('term studyGroup selectedCourses assignedSlots status')
    .populate('assignedSlots.course', 'code').lean();
  return candidates.filter(candidate => courseSet(candidate) === ownCourses).map(formatSchedule);
}
