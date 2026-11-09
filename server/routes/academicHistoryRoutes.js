import express from 'express';
import { getStudentHistory, getTranscriptByYear } from '../controllers/academicHistoryController.js';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';

const router = express.Router();

router.get('/:studentId', auth, role('Advising Student', 'Advisor', 'Coordinator'), getStudentHistory);
router.get('/:studentId/transcript', auth, role('Advising Student', 'Advisor', 'Coordinator'), getTranscriptByYear);

export default router;
