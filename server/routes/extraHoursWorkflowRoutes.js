import express from 'express';
import * as controller from '../controllers/extraHoursWorkflowController.js';
import { auth as protect } from '../middleware/auth.js';

const router = express.Router();

router.get('/available-courses', protect, controller.getAvailableCourses);
router.post('/requests', protect, controller.createRequest);
router.post('/requests/preview', protect, controller.previewRequest);
router.get('/requests', protect, controller.listRequests);
router.get('/requests/filter-options', protect, controller.filterOptions);
router.patch('/requests/:id/decide', protect, controller.decideRequest);
router.patch('/requests/:id/withdraw', protect, controller.withdrawRequest);
router.post('/requests/:id/settle', protect, controller.settleRequest);
router.get('/requests/:id', protect, controller.getRequestDetails);

export default router;
