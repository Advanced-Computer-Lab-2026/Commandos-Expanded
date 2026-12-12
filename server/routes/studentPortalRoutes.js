import { withStudentWorkflows } from '../services/studentWorkflow.js';
import { Router } from 'express';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { ApiError } from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { getAcademicFutureContext } from '../services/academicFutureService.js';
import { getSavedAcademicFuture, saveAcademicFutureAction } from '../services/academicFutureScenarioService.js';

const router = Router();

router.get('/me/future-simulator', auth, role('Normal Student', 'Advising Student'), asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const context = await getAcademicFutureContext(req.user);
  res.json({ ...context, savedScenario: await getSavedAcademicFuture(req.user, context) });
}));

router.put('/me/future-simulator/scenario', auth, role('Normal Student', 'Advising Student'), asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await saveAcademicFutureAction(req.user, req.body));
}));

router.get('/me', auth, role('Normal Student', 'Advising Student'), asyncHandler(async (req, res) => {
  const student = await User.findById(req.user._id)
    .select('fullName email studentId role studentType major currentSemester academicStanding assignedAdvisor isActive advisingReasons workflowStatus blockingStep updatedAt')
    .populate('assignedAdvisor', 'fullName email')
    .lean();

  if (!student) throw new ApiError(404, 'Student not found.');

  const term = await AcademicTerm.findOne({ isCurrent: true })
    .select('name academicYear season teachingStartDate teachingEndDate')
    .lean();

  const scheduleQuery = { student: student._id };
  if (term) scheduleQuery.term = term._id;

  const schedule = await Schedule.findOne(scheduleQuery)
    .sort({ updatedAt: -1 })
    .select('scheduleType status studyGroup selectedCourses assignedSlots totalRegisteredHours allowedCreditHours extraCreditHours remainingCreditHours updatedAt')
    .lean();

  const [workflow] = await withStudentWorkflows([student]);

  res.json({
    student: {
      id: String(student._id),
      fullName: student.fullName,
      email: student.email,
      studentId: student.studentId,
      studentType: student.studentType || student.role,
      major: student.major,
      currentSemester: student.currentSemester,
      academicStanding: student.academicStanding,
      isActive: student.isActive,
      isAdvising: student.role === 'Advising Student' || student.academicStanding === 'Probation',
      advisingReasons: student.advisingReasons || [],
      advisor: student.assignedAdvisor
        ? {
            id: String(student.assignedAdvisor._id),
            fullName: student.assignedAdvisor.fullName,
            email: student.assignedAdvisor.email,
          }
        : null,
      workflowStatus: workflow.workflowStatus,
      blockingStep: workflow.blockingStep,
      lastUpdate: schedule?.updatedAt || student.updatedAt,
    },
    term: term
      ? {
          name: term.name,
          academicYear: term.academicYear,
          season: term.season,
          teachingStartDate: term.teachingStartDate,
          teachingEndDate: term.teachingEndDate,
        }
      : null,
    schedule: schedule
      ? {
          scheduleType: schedule.scheduleType,
          status: schedule.status,
          studyGroup: schedule.studyGroup,
          selectedCourses: schedule.selectedCourses,
          assignedSlots: schedule.assignedSlots,
          totalRegisteredHours: schedule.totalRegisteredHours,
          allowedCreditHours: schedule.allowedCreditHours,
          extraCreditHours: schedule.extraCreditHours,
          remainingCreditHours: schedule.remainingCreditHours,
        }
      : null,
  });
}));

export default router;
