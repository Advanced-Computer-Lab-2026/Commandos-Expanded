import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import User from '../models/User.js';
import GraduationPlan from '../models/GraduationPlan.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import SwapRequest from '../models/SwapRequest.js';

export async function courseReferences(course, session) {
  // Legacy snapshots may omit IDs and use codes without spaces or in a different case.
  const escapedCharacters = course.code.replace(/\s/g, '').split('')
    .map(character => character.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const code = new RegExp('^\\s*' + escapedCharacters.join('\\s*') + '\\s*$', 'i');
  const checks = [
    [Course, 'prerequisites', ['prerequisites'], ['prerequisiteCodes']],
    [CourseOffering, 'course offerings', ['course']],
    [Schedule, 'student schedules', ['selectedCourses.course', 'assignedSlots.course'], ['selectedCourses.courseCode']],
    [ScheduleTemplate, 'schedule templates', ['courseIds', 'slots.course'], ['courseCodes']],
    [User, 'academic records', ['academicResults.course', 'completedCourses.course', 'failedCourses', 'unattendedCourses'],
      ['academicResults.courseCode', 'completedCourses.courseCode']],
    [GraduationPlan, 'graduation plans', ['termsPlan.courses.course'], ['termsPlan.courses.courseCode']],
    [ExtraHoursRequest, 'extra-hours requests', ['requestedCourses.course'], ['requestedCourses.courseCode']],
    [MandatoryRemovalRequest, 'mandatory-course removal requests', ['course']],
    [SlotChangeRequest, 'slot-change requests', ['course']],
    [ExitExamRequest, 'exit-exam requests', ['course']],
    [SwapRequest, 'swap requests', [], ['requesterCourseCodes']],
  ];
  const references = [];
  // Queries sharing a transaction session must run sequentially.
  for (const [Model, label, idFields, codeFields = []] of checks) {
    const alternatives = [
      ...idFields.map(field => ({ [field]: course._id })),
      ...codeFields.map(field => ({ [field]: code })),
    ];
    const filter = { $or: alternatives };
    if (Model === Course) filter._id = { $ne: course._id };
    if (await Model.exists(filter).session(session)) references.push(label);
  }
  return references;
}
