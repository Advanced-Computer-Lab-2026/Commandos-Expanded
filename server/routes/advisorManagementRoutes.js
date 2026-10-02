import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import {
  listAdvisors,
  lookupAdvisor,
  addAdvisor,
  removeAdvisor,
  assignAdvisor,
} from '../controllers/advisorManagementController.js';

const router = Router();

/* Req 11, 12, 14 — Coordinator only */
router.use(auth, role('Coordinator'));

router.get('/', listAdvisors);
router.get('/lookup', lookupAdvisor);
router.post('/', addAdvisor);
router.delete('/', removeAdvisor);
router.put('/students/:studentId/advisor', assignAdvisor);

export default router;
