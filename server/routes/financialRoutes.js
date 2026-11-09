import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import asyncHandler from '../utils/asyncHandler.js';
import { myWallet } from '../controllers/financialController.js';
const router = Router();
router.use(auth, role('Advising Student'));
router.get('/me/wallet', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  await myWallet(req, res);
}));
export default router;
