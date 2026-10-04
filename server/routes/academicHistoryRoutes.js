import express from 'express';
import { getStudentHistory, getTranscriptByYear } from '../controllers/academicHistoryController.js';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';

const router = express.Router();

router.get('/:studentId', auth, role('Advisor', 'Coordinator'), getStudentHistory);
router.get('/:studentId/transcript', auth, role('Advisor', 'Coordinator'), getTranscriptByYear);

export default router;
