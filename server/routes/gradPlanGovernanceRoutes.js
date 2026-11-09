import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import asyncHandler from '../utils/asyncHandler.js';
import * as controller from '../controllers/gradPlanGovernanceController.js';

// Router for submitted graduation plans monitoring (Req 110)
// - Advisor sees only plans they submitted (status: 'Submitted')
// - Coordinator sees all submitted plans and their statuses (Submitted, Accepted, Rejected)
// - Private drafts (status: 'Private Draft') are only visible to their creating Advisor
// - Coordinator must NEVER see Private Drafts
// - Advisors must NEVER see another Advisor's plans

const router = Router();

router.get('/advisors', auth, role('Coordinator'), asyncHandler(controller.getGraduationPlanAdvisors));
router.get('/resubmission-courses', auth, role('Advisor'), asyncHandler(controller.getAdvisorResubmissionCourses));

// GET /api/grad-plan-governance/submitted
// Coordinator sees all submitted plans and their statuses
// Advisor sees only plans they submitted with status 'Submitted'
router.get('/submitted', auth, role('Coordinator', 'Advisor'), asyncHandler(controller.getSubmittedPlans));

// GET /api/grad-plan-governance/my-submitted
// Advisor sees their submitted plans (including reviewed statuses) and private drafts
router.get('/my-submitted', auth, role('Advisor'), asyncHandler(controller.getMySubmittedPlans));
router.post('/:planId/decision', auth, role('Coordinator'), asyncHandler(controller.decideGraduationPlan));
router.post('/:planId/resubmit', auth, role('Advisor'), asyncHandler(controller.resubmitGraduationPlan));

export default router;