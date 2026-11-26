import UniversityInstallment from '../models/UniversityInstallment.js';
import AcademicTerm from '../models/AcademicTerm.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

// One next installment per student/registration term; no payment deadline is
// inferred from academic dates. Existing bills keep their reference and balance.
export async function addDeferredCharge(request, financialRecord, currentTerm, session) {
  const amountCents = Math.round(request.totalCost * 100);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new ApiError(409, 'The deferred amount is invalid.');
  // Serialize bill creation for this student, including concurrent requests.
  const locked = await User.updateOne({ _id: request.student, isActive: true }, { $inc: { __v: 1 } }, { session, timestamps: false });
  if (locked.modifiedCount !== 1) throw new ApiError(409, 'The student account changed during deferral.');
  let installment = await UniversityInstallment.findOne({ student: request.student, sourceTerm: currentTerm._id }).session(session);
  if (!installment) {
    const next = await AcademicTerm.findOne({ termStartDate: { $gt: currentTerm.termEndDate } })
      .sort({ termStartDate: 1, _id: 1 }).session(session).lean();
    installment = await UniversityInstallment.findOneAndUpdate({ student: request.student, sourceTerm: currentTerm._id }, {
      $setOnInsert: { student: request.student, sourceTerm: currentTerm._id, term: next?._id ?? null,
        label: next ? `${next.name} (${next.academicYear})` : `Next installment after ${currentTerm.name}`,
        status: 'Scheduled', outstandingCents: 0, charges: [] },
    }, { upsert: true, returnDocument: 'after', session, runValidators: true });
  }
  if (installment.status !== 'Scheduled') throw new ApiError(409, 'The next installment is closed.');
  const updated = await UniversityInstallment.findOneAndUpdate({ _id: installment._id, status: 'Scheduled',
    'charges.request': { $ne: request._id } }, {
    $push: { charges: { request: request._id, financialRecord, amountCents, status: 'Outstanding' } },
    $inc: { outstandingCents: amountCents, __v: 1 },
  }, { session, returnDocument: 'after', runValidators: true });
  if (!updated) throw new ApiError(409, 'This request is already linked to an installment.');
  return updated;
}

export async function cancelDeferredCharge(record, session) {
  // Legacy confirmations may predate installment records.
  if (!record.linkedInstallment) return;
  const amountCents = Math.round(record.amount * 100);
  const changed = await UniversityInstallment.updateOne({ _id: record.linkedInstallment, student: record.student,
    status: 'Scheduled', outstandingCents: { $gte: amountCents }, charges: { $elemMatch: {
      request: record.request, financialRecord: record._id, amountCents, status: 'Outstanding' } } }, {
    $set: { 'charges.$.status': 'Cancelled' }, $inc: { outstandingCents: -amountCents, __v: 1 },
  }, { session, runValidators: true });
  if (changed.modifiedCount !== 1) throw new ApiError(409, 'The installment charge cannot be cancelled in its current state.');
}
