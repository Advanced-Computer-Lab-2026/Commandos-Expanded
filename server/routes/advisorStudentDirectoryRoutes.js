import express from 'express';
import { getMyStudents } from '../controllers/advisorStudentDirectoryController.js';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import asyncHandler from '../utils/asyncHandler.js';
import { listPendingRequestTypes } from '../services/pendingRequestFilterService.js';

const router = express.Router();

router.get('/', auth, role('Advisor', 'Coordinator'), getMyStudents);
router.get('/request-types', auth, role('Advisor', 'Coordinator'), asyncHandler(async (req, res) => {
  res.json({ items: await listPendingRequestTypes() });
}));

export default router;
