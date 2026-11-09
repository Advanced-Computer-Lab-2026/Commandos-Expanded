import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import asyncHandler from '../utils/asyncHandler.js';
import * as controller from '../controllers/scheduleLifecycleController.js';

// Mount at /api/schedule-lifecycle.
const router = Router();
router.use(auth, role('Advisor', 'Coordinator'), (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/students/:studentId/draft', asyncHandler(controller.getDraftSchedule));
router.put('/students/:studentId/draft', asyncHandler(controller.saveDraftSchedule));
router.delete('/students/:studentId/draft/courses/:courseId', asyncHandler(controller.removeCourseFromDraft));

export default router;
