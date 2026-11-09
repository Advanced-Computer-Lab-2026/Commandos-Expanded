import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import {
  listRequests, getFilterOptions, getRequestDetails, getComparison, decideRequest, withdrawRequest,
} from '../controllers/slotChangeAdjudicationController.js';

// Mounted at /api/slot-change-adjudication in server.js.
const router = Router();
router.use(auth);

/* Req 43-46 — Advisors (their assigned students) and Coordinators (all advising students) */
router.get('/requests', role('Advisor', 'Coordinator'), listRequests);
router.get('/requests/filter-options', role('Advisor', 'Coordinator'), getFilterOptions);
router.get('/requests/:id', role('Advisor', 'Coordinator'), getRequestDetails);

/* Req 47 — compare the current slot with the alternatives */
router.get('/requests/:id/comparison', role('Advisor', 'Coordinator'), getComparison);

/* Req 48 — approve (with the chosen replacement slot) or reject */
router.post('/requests/:id/decision', role('Advisor', 'Coordinator'), decideRequest);

/* Req 42 — the student withdraws their own pending request */
router.post('/requests/:id/withdraw', role('Advising Student'), withdrawRequest);

export default router;
