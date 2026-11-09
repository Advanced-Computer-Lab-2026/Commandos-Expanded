import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import asyncHandler from '../utils/asyncHandler.js';
import * as controller from '../controllers/financialController.js';
const router = Router();
router.use(auth, role('Advising Student'));
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/me/wallet', asyncHandler(async (req, res) => {
  await controller.myWallet(req, res);
}));
router.get('/me/extra-hours', asyncHandler(controller.myExtraHoursSettlements));
router.get('/me/history', asyncHandler(controller.myFinancialHistory));
router.post('/me/extra-hours/:id/choice', asyncHandler(controller.chooseSettlement));
router.post('/me/extra-hours/:id/pay', asyncHandler(controller.payExtraHoursRequest));
router.post('/me/extra-hours/:id/retry', asyncHandler(controller.retryExtraHoursPayment));
router.get('/me/documents/:recordId.pdf', asyncHandler(controller.downloadFinancialDocument));
router.get('/me/documents/:recordId', asyncHandler(controller.financialDocument));
export default router;
