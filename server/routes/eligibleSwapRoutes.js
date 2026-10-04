import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { getEligibleSwapGroups } from '../controllers/elligibleSwapController.js';

const router = Router();

// Requirement 34: Only Normal Students can view eligible swap groups
router.get('/eligible-swaps', auth, role('Normal Student'), getEligibleSwapGroups);

export default router;
