import express from 'express';
import * as controller from '../controllers/advisingOverviewController.js';
import { auth as protect } from '../middleware/auth.js';

const router = express.Router();

router.get('/advisor', protect, controller.getAdvisorOverview);

router.get('/student/:id/overview', protect, controller.getStudentOverview);

export default router;
