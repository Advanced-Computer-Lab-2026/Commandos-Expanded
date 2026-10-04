import User from '../models/User.js';
import FinancialRecord from '../models/FinancialRecord.js';
import { requireActor, referenceId, deriveWalletHistory } from '../utils/advisingRules.js';
import { ApiError } from '../utils/ApiError.js';

export async function getMyWallet(actor) {
  requireActor(actor, ['Advising Student']);
  const id = referenceId(actor);
  const target = await User.findOne({ _id: id, role: 'Advising Student' }).select('walletBalance').lean();
  if (!target) throw new ApiError(404, 'Advising student not found.');
  deriveWalletHistory(target.walletBalance, []);
  const records = await FinancialRecord.find({ student: id })
    .select('request amount recordType settlementOption status transactionReference createdAt').lean();
  try {
    return { ...deriveWalletHistory(target.walletBalance, records), historyAvailable: true };
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    return { balance: target.walletBalance, transactions: null, historyAvailable: false, historyIssue: error.message };
  }
}
