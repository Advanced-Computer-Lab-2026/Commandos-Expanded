import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { exportScheduleAudit, getScheduleAudit } from '../controllers/scheduleAuditController.js';

const router = Router();
router.use(auth, role('Coordinator', 'Administrator'));
router.get('/export', exportScheduleAudit);
router.get('/', getScheduleAudit);

export default router;
