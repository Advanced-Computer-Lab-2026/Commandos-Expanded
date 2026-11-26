import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import asyncHandler from '../utils/asyncHandler.js';
import * as controller from '../controllers/financialController.js';
import { listStaffFinancialRecords, getStaffFinancialRecord, exportStaffFinancialRecords } from '../services/staffFinancialRecordsService.js';
import { staffFinancialRoles, reverseStaffFinancialRecord } from '../services/extraHoursReversalService.js';
import { requestFinancialReversal, listFinancialReversalRequests, decideFinancialReversalRequest } from '../services/financialReversalRequestService.js';
import { extraHoursStudentRoles } from '../utils/advisingRules.js';
const router = Router();
router.post('/stripe/webhook', asyncHandler(controller.stripeWebhook));
router.use(auth);
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/reversal-requests', asyncHandler(async (req, res) => res.json(await listFinancialReversalRequests(req.user))));
router.post('/reversal-requests/:id/decision', role(...staffFinancialRoles), asyncHandler(async (req, res) => res.json(await decideFinancialReversalRequest(req.user, req.params.id, req.body))));
router.get('/records', role(...staffFinancialRoles), asyncHandler(async (req, res) => {
  res.json(await listStaffFinancialRecords(req.user, req.query));
}));
router.get('/records/export', role(...staffFinancialRoles), asyncHandler(async (req, res) => {
  const csv = await exportStaffFinancialRecords(req.user, req.query);
  res.attachment('extra-hours-financial-records.csv').type('text/csv').send(csv);
}));
router.get('/records/:id', role(...staffFinancialRoles), asyncHandler(async (req, res) => {
  res.json(await getStaffFinancialRecord(req.user, req.params.id));
}));
router.post('/records/:id/reverse', role(...staffFinancialRoles), asyncHandler(async (req, res) => {
  res.json(await reverseStaffFinancialRecord(req.user, req.params.id, req.body));
}));
router.use('/me', role(...extraHoursStudentRoles));
router.post('/me/documents/:recordId/reversal-request', asyncHandler(async (req, res) => res.status(201).json(await requestFinancialReversal(req.user, req.params.recordId, req.body))));
router.get('/me/wallet', asyncHandler(async (req, res) => {
  await controller.myWallet(req, res);
}));
router.get('/me/extra-hours', asyncHandler(controller.myExtraHoursSettlements));
router.get('/me/history', asyncHandler(controller.myFinancialHistory));
router.post('/me/extra-hours/:id/choice', asyncHandler(controller.chooseSettlement));
router.post('/me/extra-hours/:id/pay', asyncHandler(controller.payExtraHoursRequest));
router.post('/me/extra-hours/:id/retry', asyncHandler(controller.retryExtraHoursPayment));
router.get('/me/stripe/attempts/:id', asyncHandler(controller.stripeAttemptStatus));
router.post('/me/stripe/attempts/:id/cancel', asyncHandler(controller.cancelStripeAttempt));
router.get('/me/documents/:recordId.pdf', asyncHandler(controller.downloadFinancialDocument));
router.get('/me/documents/:recordId', asyncHandler(controller.financialDocument));
export default router;
