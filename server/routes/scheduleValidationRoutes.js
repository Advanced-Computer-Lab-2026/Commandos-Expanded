import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import asyncHandler from '../utils/asyncHandler.js';
import * as validation from '../controllers/scheduleValidationController.js';
import { markReadyForReview } from '../controllers/scheduleLifecycleController.js';

// Both requirements share this mount to keep wiring within the allowed files.
const router = Router();
router.use(auth, role('Advisor', 'Coordinator'), (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/students/:studentId/draft', asyncHandler(validation.getDraftValidation));
router.post('/students/:studentId/draft/validate', asyncHandler(validation.validateDraftSchedule));
router.post('/students/:studentId/draft/ready-for-review', asyncHandler(markReadyForReview));
export default router;
