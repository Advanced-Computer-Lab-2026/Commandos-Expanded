import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import asyncHandler from '../utils/asyncHandler.js';
import * as controller from '../controllers/graduationPlanController.js';

// Router for submitted graduation plans monitoring (Req 110)
// - Advisor sees only plans they submitted (status: 'Submitted')
// - Coordinator sees all submitted plans and their statuses
// - Private drafts (status: 'Private Draft') are only visible to their creating Advisor

const router = Router();

// GET /api/graduation-plans/submitted
// Coordinator sees all submitted plans
// Advisor sees only plans they submitted
router.get('/submitted', auth, asyncHandler(controller.getSubmittedPlans));

// GET /api/graduation-plans/my-submitted
// Advisor sees only plans they submitted
router.get('/my-submitted', auth, asyncHandler(controller.getMySubmittedPlans));

export default router;