import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { getStudentDetail } from '../controllers/studentDetailController.js';

const router = Router();

/* Req 9 — Coordinator / Administrator */
router.get('/:id', auth, role('Coordinator', 'Administrator'), getStudentDetail);

export default router;
