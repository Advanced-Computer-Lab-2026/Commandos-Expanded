import { getMyWallet, getMyFinancialHistory } from '../services/financialService.js';
export const myWallet = async (req, res) => res.json(await getMyWallet(req.user));
export const myFinancialHistory = async (req, res) => res.json(await getMyFinancialHistory(req.user));
import * as settlement from '../services/extraHoursSettlementService.js';
import { createFinancialDocumentPdf, financialDocumentFilename } from '../services/financialDocumentService.js';
export const myExtraHoursSettlements = async (req, res) => res.json(await settlement.listMyExtraHoursSettlements(req.user));
export const chooseSettlement = async (req, res) => res.json(await settlement.chooseSettlement(req.user, req.params.id, req.body));
export const payExtraHoursRequest = async (req, res) => res.json(await settlement.payMyRequest(req.user, req.params.id, req.body));
export const retryExtraHoursPayment = async (req, res) => res.json(await settlement.retryMyPayment(req.user, req.params.id, req.body));
export const cancelExtraHoursPayment = async (req, res) => res.json(await settlement.cancelMyPayment(req.user, req.params.id));
export const financialDocument = async (req, res) => res.json(await settlement.getMyFinancialDocument(req.user, req.params.recordId));
export const downloadFinancialDocument = async (req, res) => {
  const data = await settlement.getMyFinancialDocument(req.user, req.params.recordId);
  const pdf = await createFinancialDocumentPdf(data);
  res.set('Content-Disposition', `attachment; filename="${financialDocumentFilename(data)}"`);
  res.type('application/pdf').send(pdf);
};
export const paymobCallback = async (req, res) => {
  await settlement.processPaymobCallback(req.body);
  res.sendStatus(200);
};
