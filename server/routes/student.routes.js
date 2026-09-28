import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/role.js';
import {
  listStudents,
  getStudentDetail,
} from '../controllers/student.controller.js';

const router = Router();

/* Req 6, 7, 8 — Coordinator + Administrator */
router.get('/', auth, role('Coordinator', 'Administrator'), listStudents);

/* Req 9 — Coordinator / Administrator / Advisor */
router.get('/:id', auth, role('Coordinator', 'Administrator', 'Advisor'), getStudentDetail);

export default router;