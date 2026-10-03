import express from 'express';
import { getMyStudents } from '../controllers/advisorStudentDirectoryController.js';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';

const router = express.Router();

router.get('/', auth, role('Advisor'), getMyStudents);

export default router;
