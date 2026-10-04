import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { getStudentDetail, listStudents } from '../controllers/studentDetailController.js';

const router = Router();

/* Req 9 — Coordinator / Administrator / Advisor */
router.get('/', auth, role('Coordinator', 'Administrator'), listStudents);
router.get('/:id', auth, role('Coordinator', 'Administrator', 'Advisor'), getStudentDetail);

export default router;
