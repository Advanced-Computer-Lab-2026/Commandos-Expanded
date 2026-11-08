import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { listRequests, getFilterOptions, getRequestDetails } from '../controllers/slotChangeAdjudicationController.js';

// Mounted at /api/slot-change-adjudication in server.js.
const router = Router();
router.use(auth);

/* Req 43-46 — Advisors (their assigned students) and Coordinators (all advising students) */
router.get('/requests', role('Advisor', 'Coordinator'), listRequests);
router.get('/requests/filter-options', role('Advisor', 'Coordinator'), getFilterOptions);
router.get('/requests/:id', role('Advisor', 'Coordinator'), getRequestDetails);

export default router;
