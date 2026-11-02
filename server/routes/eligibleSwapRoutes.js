import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import * as controller from '../controllers/elligibleSwapController.js';

const router = Router();

// Requirement 34: Only Normal Students can view eligible swap groups
router.use(auth, role('Normal Student'));
router.get('/eligible-swaps', controller.getEligibleSwapGroups);
router.post('/requests', controller.createSwapRequest);
router.get('/requests/eligible', controller.listEligibleSwapRequests);
router.get('/requests/mine', controller.listMySwapRequests);
router.post('/requests/:id/complete', controller.completeSwapRequest);
router.post('/requests/:id/withdraw', controller.withdrawSwapRequest);

export default router;
