import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import { listAccounts, setAccountStatus } from '../controllers/userAccountController.js';

const router = Router();
router.use(auth, role('Administrator'));
router.get('/', listAccounts);
router.patch('/:id/status', setAccountStatus);
export default router;
