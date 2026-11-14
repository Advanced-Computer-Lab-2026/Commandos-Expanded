import AcademicTerm from '../models/AcademicTerm.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { standardCreditAllowance } from '../utils/creditHourRules.js';

export function summarizeHourPlan(student, requests = []) {
  const standardAllowance = standardCreditAllowance(student);
  const active = requests.filter(request => ['Pending', 'Approved'].includes(request.coordinatorDecision)
    && !['Cancelled', 'Refunded'].includes(request.settlementStatus));
  const extraCourseHours = active.reduce((sum, request) => sum + (request.requestedCourses || [])
    .reduce((hours, course) => hours + Number(course.creditHours), 0), 0);
  return { standardAllowance, plannedOrdinaryHours: standardAllowance,
    plannedSemesterLoad: standardAllowance + extraCourseHours };
}

export async function getCurrentHourPlan(student) {
  const term = await AcademicTerm.findOne({ isCurrent: true }).select('_id').lean();
  const requests = term ? await ExtraHoursRequest.find({ student: student._id, term: term._id })
    .select('requestedCourses coordinatorDecision settlementStatus').lean() : [];
  return summarizeHourPlan(student, requests);
}
