import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { replicateTermController } from '../controllers/termReplicationController.js';

const router = Router();

// All routes are for Administrator only.
router.use(auth);
router.use(role('Administrator'));

router.post('/replicate', replicateTermController);

export default router;
