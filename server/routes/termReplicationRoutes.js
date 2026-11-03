import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import {
  previewTermReplicationController,
  replicateTermController,
  termReplicationOptionsController,
} from '../controllers/termReplicationController.js';

const router = Router();

// All routes are for Administrator only.
router.use(auth);
router.use(role('Administrator'));

router.get('/options', termReplicationOptionsController);
router.post('/preview', previewTermReplicationController);
router.post('/replicate', replicateTermController);

export default router;
