import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import { registeredCourseState } from '../utils/extraHoursQuote.js';
import { referenceId } from '../utils/advisingRules.js';
import { normalizeOfferingCode } from '../utils/offeringValidation.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { standardCreditAllowance } from '../utils/creditHourRules.js';

export function summarizeHourPlan(student, requests = [], schedule = null) {
  const standardAllowance = standardCreditAllowance(student);
  const active = requests.filter(request => ['Pending', 'Approved'].includes(request.coordinatorDecision)
    && !['Cancelled', 'Refunded'].includes(request.settlementStatus));
  const registered = registeredCourseState(schedule);
  const pendingCourses = new Map();
  for (const request of active.filter(request => !request.isHoursActivated)) for (const course of request.requestedCourses || []) {
    if (!registered.ids.has(referenceId(course.course)) && !registered.codes.has(normalizeOfferingCode(course.courseCode))) pendingCourses.set(referenceId(course.course) || normalizeOfferingCode(course.courseCode), course);
  }
  const pendingHours = [...pendingCourses.values()].reduce((sum, course) => sum + Number(course.creditHours), 0);
  return { standardAllowance, plannedOrdinaryHours: registered.hours,
    plannedSemesterLoad: registered.hours + pendingHours };
}

export async function getCurrentHourPlan(student) {
  const term = await AcademicTerm.findOne({ isCurrent: true }).select('_id').lean();
  const requests = term ? await ExtraHoursRequest.find({ student: student._id, term: term._id })
    .select('requestedCourses coordinatorDecision settlementStatus isHoursActivated').lean() : [];
  const schedule = term ? await Schedule.findOne({ student:student._id, term:term._id }).lean() : null;
  return summarizeHourPlan(student, requests, schedule);
}
