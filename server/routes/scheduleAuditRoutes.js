import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { getScheduleAudit } from '../controllers/scheduleAuditController.js';

const router = Router();
router.use(auth, role('Coordinator', 'Administrator'));
router.get('/', getScheduleAudit);

export default router;
