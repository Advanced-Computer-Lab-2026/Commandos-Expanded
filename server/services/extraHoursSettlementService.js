import crypto from 'node:crypto';
import { notifyStudent } from './studentNotificationService.js';
import mongoose from 'mongoose';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import FinancialRecord from '../models/FinancialRecord.js';
import PaymentAttempt from '../models/PaymentAttempt.js';
import Schedule from '../models/Schedule.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import { ApiError } from '../utils/ApiError.js';
import { requireActor, referenceId, validateId } from '../utils/advisingRules.js';

const money = value => Math.round(Number(value) * 100);
const reference = prefix => `${prefix}-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
const publicRequestFields = 'student term requestedCourses totalRequestedHours totalCost coordinatorDecision coordinatorResponseNote settlementStatus settlementOption paymentChoice isHoursActivated nextInstallmentTerm updatedAt';

function safeRequest(request) {
  return {
    id: referenceId(request), term: request.term, requestedCourses: request.requestedCourses,
    totalRequestedHours: request.totalRequestedHours, totalCost: request.totalCost,
    coordinatorDecision: request.coordinatorDecision, coordinatorResponseNote: request.coordinatorResponseNote,
    settlementStatus: request.settlementStatus, settlementOption: request.settlementOption,
    paymentChoice: request.paymentChoice, isHoursActivated: request.isHoursActivated,
    nextInstallmentTerm: request.nextInstallmentTerm, updatedAt: request.updatedAt,
  };
}

async function ownedRequest(studentId, requestId, session) {
  validateId(requestId);
  const request = await ExtraHoursRequest.findOne({ _id: requestId, student: studentId }).select(publicRequestFields).session(session ?? null);
  if (!request) throw new ApiError(404, 'Extra-hours request not found.');
  if (request.coordinatorDecision !== 'Approved') throw new ApiError(409, 'Only an approved extra-hours request can be settled.');
  if (!Number.isFinite(request.totalCost) || request.totalCost <= 0 || !Number.isFinite(request.totalRequestedHours) || request.totalRequestedHours <= 0) {
    throw new ApiError(409, 'The approved request has invalid amount or hour values.');
  }
  return request;
}

async function nextInstallment(currentTerm, session) {
  const next = await AcademicTerm.findOne({ termStartDate: { $gt: currentTerm.termEndDate } })
    .sort({ termStartDate: 1, _id: 1 }).session(session ?? null).lean();
  return next ? `${next.name} (${next.academicYear})` : `Next installment after ${currentTerm.name}`;
}

async function activateApprovedCourses(request, session) {
  if (request.isHoursActivated) return;
  const courses = [];
  for (const item of request.requestedCourses) {
    if (!item.course || !mongoose.isValidObjectId(item.course)) throw new ApiError(409, 'The approved request contains a course without a valid catalogue reference.');
    const course = await Course.findById(item.course).select('code name creditHours lectureHours tutorialHours labHours isDeleted').session(session).lean();
    if (!course || course.isDeleted) throw new ApiError(409, `Approved course ${item.courseCode || ''} is no longer available.`);
    courses.push({ course, item });
  }
  const schedule = await Schedule.findOne({ student: request.student, term: request.term, scheduleType: 'Advising' }).session(session);
  if (!schedule) throw new ApiError(409, 'An advising schedule must exist before approved extra-hours courses can be activated.');
  const existing = new Set(schedule.selectedCourses.map(item => referenceId(item.course)));
  const duplicate = courses.find(({ course }) => existing.has(String(course._id)));
  if (duplicate) throw new ApiError(409, `Course ${duplicate.course.code} is already in the advising schedule.`);
  const requestedHours = courses.reduce((sum, { item, course }) => sum + Number(item.creditHours ?? course.creditHours), 0);
  if (requestedHours !== request.totalRequestedHours) throw new ApiError(409, 'Approved course hours do not match the approved extra-hours total.');
  const additions = courses.map(({ course, item }) => ({
    course: course._id, courseCode: item.courseCode || course.code, courseName: item.courseName || course.name,
    creditHours: item.creditHours ?? course.creditHours, isMandatory: false, isBachelorProject: false,
    extraHoursRequest: request._id,
  }));
  const scheduledSlots = [...schedule.assignedSlots];
  for (const { course } of courses) {
    const offering = await CourseOffering.findOne({ course: course._id, term: request.term, isPublished: true }).session(session).lean();
    if (!offering) continue;
    for (const componentType of ['lecture', 'tutorial', 'lab']) {
      if (!(Number(course[`${componentType}Hours`]) > 0)) continue;
      const candidates = offering.slots.filter(slot => slot.componentType === componentType);
      const slot = candidates.find(candidate => !scheduledSlots.some(assigned => assigned.day === candidate.day
        && assigned.startTime < candidate.endTime && candidate.startTime < assigned.endTime));
      if (!slot) continue;
      scheduledSlots.push({ course: course._id, courseOffering: offering._id, slotId: slot._id,
        componentType, major: slot.major || 'Both', groupNumber: slot.groupNumber,
        tutorialNumber: slot.tutorialNumber, day: slot.day, startTime: slot.startTime,
        endTime: slot.endTime, room: slot.room });
    }
  }
  const newTotal = schedule.totalRegisteredHours + requestedHours;
  const newAllowance = schedule.allowedCreditHours + request.totalRequestedHours;
  schedule.selectedCourses.push(...additions);
  schedule.assignedSlots = scheduledSlots;
  schedule.totalRegisteredHours = newTotal;
  schedule.allowedCreditHours = newAllowance;
  schedule.extraCreditHours = Math.max(0, newTotal - newAllowance);
  schedule.remainingCreditHours = Math.max(0, newAllowance - newTotal);
  schedule.status = 'Draft';
  schedule.processedAt = null;
  schedule.processedBy = null;
  schedule.version += 1;
  await schedule.save({ session });
  const updated = await User.updateOne({ _id: request.student, role: 'Advising Student' },
    { $inc: { creditHourAllowance: request.totalRequestedHours }, $set: { workflowStatus: 'Draft', blockingStep: 'Awaiting Draft Completion' } },
    { session, runValidators: true });
  if (updated.modifiedCount !== 1) throw new ApiError(409, 'The advising student account changed during settlement.');
  request.isHoursActivated = true;
}

export async function listMyExtraHoursSettlements(actor) {
  requireActor(actor, ['Advising Student']);
  const studentId = referenceId(actor);
  const requests = await ExtraHoursRequest.find({ student: studentId, coordinatorDecision: 'Approved' })
    .select(publicRequestFields).populate('term', 'name academicYear season').sort({ updatedAt: -1, _id: -1 }).lean();
  const requestIds = requests.map(item => item._id);
  const [records, attempts] = await Promise.all([
    FinancialRecord.find({ student: studentId, request: { $in: requestIds } }).select('request amount recordType settlementOption status transactionReference deferredChargeReference linkedInstallmentTerm paymentMethod confirmationDate createdAt').sort({ createdAt: -1 }).lean(),
    PaymentAttempt.find({ student: studentId, request: { $in: requestIds } }).select('request attemptNumber status transactionReference failureReason attemptedAt').sort({ attemptedAt: -1 }).lean(),
  ]);
  return { requests: requests.map(request => ({ ...safeRequest(request), term: request.term,
    records: records.filter(record => String(record.request) === String(request._id)).map(record => ({ ...record, id: referenceId(record) })),
    attempts: attempts.filter(attempt => String(attempt.request) === String(request._id)).map(attempt => ({ ...attempt, id: referenceId(attempt) })),
  })) };
}

export async function chooseSettlement(actor, requestId, body) {
  requireActor(actor, ['Advising Student']);
  if (!['Pay Now', 'Defer'].includes(body?.choice)) throw new ApiError(400, 'Choose Pay Now or Defer.');
  const studentId = referenceId(actor);
  return ExtraHoursRequest.db.transaction(async session => {
    const request = await ownedRequest(studentId, requestId, session);
    if (request.isHoursActivated || ['Paid', 'Deferred to Next Installment', 'Refunded', 'Cancelled'].includes(request.settlementStatus)) throw new ApiError(409, 'This request has already been settled or closed.');
    if (body.choice === 'Pay Now') {
      if (request.settlementStatus === 'Failed' && request.paymentChoice !== 'Pay Now') throw new ApiError(409, 'This request was deferred and cannot be changed to payment.');
      request.paymentChoice = 'Pay Now';
      request.settlementOption = 'None';
      await request.save({ session });
      return safeRequest(request);
    }
    if (request.settlementStatus !== 'Awaiting Payment Choice' || request.paymentChoice === 'Pay Now' && request.settlementStatus === 'Failed') {
      throw new ApiError(409, 'This request cannot be deferred in its current state.');
    }
    const term = await AcademicTerm.findById(request.term).session(session).lean();
    if (!term) throw new ApiError(409, 'The request term is no longer available.');
    const installment = await nextInstallment(term, session);
    await activateApprovedCourses(request, session);
    request.paymentChoice = 'Defer';
    request.settlementOption = 'Deferred Installment';
    request.settlementStatus = 'Deferred to Next Installment';
    request.nextInstallmentTerm = installment;
    await request.save({ session });
    const [record] = await FinancialRecord.create([{ student: studentId, request: request._id, amount: request.totalCost,
      recordType: 'Deferred-Payment Confirmation', settlementOption: 'Deferred Installment', status: 'Deferred',
      deferredChargeReference: reference('DEF'), linkedInstallmentTerm: installment, confirmationDate: new Date(), paymentMethod: 'Deferred to university installment' }], { session });
    await notifyStudent({ studentId, event: 'deferred', sourceId: record._id,
      message: `Your extra-hours charge of EGP ${request.totalCost.toFixed(2)} was deferred to ${installment}. This is an amount due, not a paid receipt.`, session });
    return safeRequest(request);
  });
}

async function settleWallet(studentId, requestId) {
  const result = await ExtraHoursRequest.db.transaction(async session => {
    const request = await ownedRequest(studentId, requestId, session);
    if (request.paymentChoice !== 'Pay Now' || request.isHoursActivated || !['Awaiting Payment Choice', 'Failed'].includes(request.settlementStatus)) throw new ApiError(409, 'Choose Pay Now before paying this request.');
    const user = await User.findOne({ _id: studentId, role: 'Advising Student' }).select('walletBalance').session(session);
    if (!user) throw new ApiError(404, 'Advising student not found.');
    if (!Number.isFinite(user.walletBalance) || money(user.walletBalance) < money(request.totalCost)) {
      const previous = await PaymentAttempt.find({ request: request._id }).session(session).lean();
      const attemptNumber = previous.length + 1;
      const attemptedAt = new Date();
      const failureReason = 'Payment declined: insufficient wallet balance.';
      await PaymentAttempt.create([{ student: studentId, request: request._id, attemptNumber, provider: 'Wallet', status: 'Failed', failureReason, attemptedAt }], { session });
      return { insufficient: failureReason };
    }
    await activateApprovedCourses(request, session);
    const changed = await User.updateOne({ _id: studentId, walletBalance: user.walletBalance }, { $inc: { walletBalance: -request.totalCost } }, { session });
    if (changed.modifiedCount !== 1) throw new ApiError(409, 'Your wallet changed. Refresh and try again.');
    const transactionReference = reference('WAL');
    request.settlementStatus = 'Paid'; request.settlementOption = 'Wallet'; await request.save({ session });
    const [record] = await FinancialRecord.create([{ student: studentId, request: request._id, amount: request.totalCost,
      recordType: 'Payment Receipt', settlementOption: 'Wallet', status: 'Completed', paymentMethod: 'Student wallet', transactionReference, confirmationDate: new Date() }], { session });
    await notifyStudent({ studentId, event: 'payment', sourceId: record._id,
      message: `Your extra-hours payment of EGP ${request.totalCost.toFixed(2)} from your wallet was confirmed. Reference: ${transactionReference}.`, session });
    return { request: safeRequest(request), transactionReference };
  });
  if (result.insufficient) throw new ApiError(409, result.insufficient);
  return result;
}

async function paymobGateway(studentId, requestId, body = {}) {
  const secretKey = process.env.PAYMOB_SECRET_KEY;
  const publicKey = process.env.PAYMOB_PUBLIC_KEY;
  const integrationId = process.env.PAYMOB_INTEGRATION_ID;
  const hmacSecret = process.env.PAYMOB_HMAC_SECRET;
  const appUrl = process.env.APP_URL;
  const clientUrl = process.env.CLIENT_URL;
  const setupIssues = [];
  if (!secretKey) setupIssues.push('PAYMOB_SECRET_KEY');
  else if (!/(^|_)sk_test_/.test(secretKey)) setupIssues.push('PAYMOB_SECRET_KEY must be a Test-mode key');
  if (!publicKey) setupIssues.push('PAYMOB_PUBLIC_KEY');
  else if (!/(^|_)pk_test_/.test(publicKey)) setupIssues.push('PAYMOB_PUBLIC_KEY must be a Test-mode key');
  if (!integrationId) setupIssues.push('PAYMOB_INTEGRATION_ID');
  if (!hmacSecret) setupIssues.push('PAYMOB_HMAC_SECRET');
  if (!appUrl) setupIssues.push('APP_URL');
  if (!clientUrl) setupIssues.push('CLIENT_URL');
  if (appUrl) {
    try { if (new URL(appUrl).protocol !== 'https:') setupIssues.push('APP_URL must use HTTPS'); }
    catch { setupIssues.push('APP_URL must be a valid HTTPS API origin'); }
  }
  if (setupIssues.length) {
    const message = process.env.NODE_ENV === 'production'
      ? 'The payment service is temporarily unavailable. Please contact support.'
      : `Paymob Test checkout is not configured: ${setupIssues.join(', ')}. Add the Test-mode values to server/.env and restart the API. See server/PAYMENT_SANDBOX_SETUP.md.`;
    throw new ApiError(503, message);
  }
  const phone = String(body.phoneNumber || '').trim();
  if (!/^\+?[0-9 ()-]{8,20}$/.test(phone)) throw new ApiError(400, 'Enter a valid phone number for the hosted checkout.');
  const request = await ownedRequest(studentId, requestId);
  if (request.paymentChoice !== 'Pay Now' || request.isHoursActivated || !['Awaiting Payment Choice', 'Failed'].includes(request.settlementStatus)) throw new ApiError(409, 'Choose Pay Now before using the payment gateway.');
  const student = await User.findById(studentId).select('fullName email').lean();
  const nameParts = String(student.fullName || 'Student').trim().split(/\s+/);
  const specialReference = reference('EH');
  let apiBase;
  let webBase;
  try {
    apiBase = new URL(appUrl);
    webBase = new URL(clientUrl);
    if (apiBase.protocol !== 'https:' || !['http:', 'https:'].includes(webBase.protocol)) throw new Error('Invalid public URL.');
  } catch {
    throw new ApiError(503, 'The payment service is temporarily unavailable. Please contact support.');
  }
  const callbackBase = `${apiBase.toString().replace(/\/$/, '')}/api/financial/paymob/callback`;
  let response;
  try {
    response = await fetch('https://accept.paymob.com/v1/intention/', {
      method: 'POST',
      headers: { Authorization: `Token ${secretKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: money(request.totalCost), currency: 'EGP', payment_methods: [Number(integrationId)],
        items: [{ name: `Approved extra hours (${request.totalRequestedHours} hours)`, amount: money(request.totalCost), quantity: 1 }],
        billing_data: { first_name: nameParts[0], last_name: nameParts.slice(1).join(' ') || nameParts[0], email: student.email,
          phone_number: phone, apartment: 'NA', floor: 'NA', street: 'NA', building: 'NA', city: 'Cairo', state: 'Cairo', country: 'EG' },
        special_reference: specialReference, expiration: 3600,
        notification_url: callbackBase, redirection_url: `${webBase.toString().replace(/\/$/, '')}/student/extra-hours-payment?payment=return`,
      }),
    });
  } catch { throw new ApiError(502, 'Could not connect to the payment provider. Please try again.'); }
  const intention = await response.json().catch(() => ({}));
  if (!response.ok || !intention.client_secret) throw new ApiError(502, 'The payment provider could not create a checkout session.');
  const gatewayReference = String(intention.id || specialReference);
  const attemptNumber = (await PaymentAttempt.countDocuments({ request: request._id })) + 1;
  const attemptedAt = new Date();
  await PaymentAttempt.create({ student: studentId, request: request._id, attemptNumber, provider: 'Paymob', status: 'Pending',
    gatewayReference: specialReference, gatewayOrderId: intention.intention_order_id ? String(intention.intention_order_id) : undefined,
    transactionReference: gatewayReference, attemptedAt });
  const checkoutUrl = new URL('https://eg.checkout.paymob.com/');
  checkoutUrl.searchParams.set('publicKey', publicKey);
  checkoutUrl.searchParams.set('clientSecret', intention.client_secret);
  return { checkoutUrl: checkoutUrl.toString() };
}

export async function payMyRequest(actor, requestId, body) {
  requireActor(actor, ['Advising Student']);
  if (body?.method === 'Wallet') return settleWallet(referenceId(actor), requestId);
  if (body?.method === 'Payment Gateway') return paymobGateway(referenceId(actor), requestId, body);
  throw new ApiError(400, 'Choose Wallet or Payment Gateway.');
}

export async function retryMyPayment(actor, requestId, body) {
  requireActor(actor, ['Advising Student']);
  const request = await ownedRequest(referenceId(actor), requestId);
  if (request.settlementStatus !== 'Failed' || request.settlementOption !== 'Payment Gateway' || request.paymentChoice !== 'Pay Now') throw new ApiError(409, 'Only a failed or cancelled gateway attempt can be retried.');
  return paymobGateway(referenceId(actor), requestId, body);
}

export async function processPaymobCallback(payload = {}) {
  const secret = process.env.PAYMOB_HMAC_SECRET;
  const object = payload.obj;
  if (!secret || !object || typeof payload.hmac !== 'string') throw new ApiError(400, 'Invalid payment callback.');
  const fields = [object.amount_cents, object.created_at, object.currency, object.error_occured, object.has_parent_transaction,
    object.id, object.integration_id, object.is_3d_secure, object.is_auth, object.is_capture, object.is_refunded,
    object.is_standalone_payment, object.is_voided, object.order?.id, object.owner, object.pending,
    object.source_data?.pan, object.source_data?.sub_type, object.source_data?.type, object.success];
  const expected = crypto.createHmac('sha512', secret).update(fields.map(value => String(value ?? '')).join('')).digest('hex');
  const supplied = Buffer.from(payload.hmac.toLowerCase(), 'hex');
  const expectedBuffer = Buffer.from(expected, 'hex');
  if (supplied.length !== expectedBuffer.length || !crypto.timingSafeEqual(supplied, expectedBuffer)) throw new ApiError(401, 'Payment callback signature is invalid.');
  const specialReference = String(object.order?.merchant_order_id || object.merchant_order_id || '');
  const transactionId = String(object.id || '');
  if (!specialReference || !transactionId) throw new ApiError(400, 'Payment callback is missing its order reference.');
  return PaymentAttempt.db.transaction(async session => {
    const attempt = await PaymentAttempt.findOne({ gatewayReference: specialReference, provider: 'Paymob' }).session(session);
    if (!attempt) throw new ApiError(404, 'Payment attempt not found.');
    if (attempt.status !== 'Pending') return { duplicate: true };
    const request = await ownedRequest(attempt.student, referenceId(attempt.request), session);
    if (Number(object.amount_cents) !== money(request.totalCost) || String(object.currency).toUpperCase() !== 'EGP') {
      throw new ApiError(409, 'Payment callback amount does not match the approved request.');
    }
    const paid = object.success === true && object.pending === false && object.is_voided !== true && object.is_refunded !== true;
    attempt.providerTransactionId = transactionId;
    attempt.transactionReference = transactionId;
    attempt.status = paid ? 'Completed' : 'Failed';
    attempt.failureReason = paid ? undefined : String(object.data?.message || object.data?.txn_response_code || 'Payment declined by provider.');
    await attempt.save({ session });
    request.settlementOption = 'Payment Gateway';
    if (paid) {
      await activateApprovedCourses(request, session);
      request.settlementStatus = 'Paid';
      const [record] = await FinancialRecord.create([{ student: attempt.student, request: request._id, amount: request.totalCost,
        recordType: 'Payment Receipt', settlementOption: 'Payment Gateway', status: 'Completed', paymentMethod: 'Paymob hosted checkout', transactionReference: transactionId, confirmationDate: new Date() }], { session });
      await notifyStudent({ studentId: attempt.student, event: 'payment', sourceId: record._id,
        message: `Your extra-hours payment of EGP ${request.totalCost.toFixed(2)} through Paymob was confirmed. Reference: ${transactionId}.`, session });
    } else request.settlementStatus = 'Failed';
    await request.save({ session });
    return { duplicate: false };
  });
}

export async function cancelMyPayment(actor, requestId) {
  requireActor(actor, ['Advising Student']);
  const studentId = referenceId(actor);
  return ExtraHoursRequest.db.transaction(async session => {
    const request = await ownedRequest(studentId, requestId, session);
    if (request.paymentChoice !== 'Pay Now' || request.isHoursActivated || !['Awaiting Payment Choice', 'Failed'].includes(request.settlementStatus)) {
      throw new ApiError(409, 'This payment checkout cannot be cancelled in its current state.');
    }
    const previous = await PaymentAttempt.find({ request: request._id }).session(session).lean();
    const attemptedAt = new Date();
    const attemptNumber = previous.length + 1;
    const transactionReference = reference('PM');
    await PaymentAttempt.create([{ student: studentId, request: request._id, attemptNumber, provider: 'Paymob',
      status: 'Cancelled', transactionReference, failureReason: 'Checkout cancelled by student.', attemptedAt }], { session });
    request.settlementOption = 'Payment Gateway';
    request.settlementStatus = 'Failed';
    await request.save({ session });
    return { request: safeRequest(request), attempt: { attemptNumber, status: 'Cancelled', transactionReference, attemptedAt } };
  });
}

export async function getMyFinancialDocument(actor, recordId) {
  requireActor(actor, ['Advising Student']);
  validateId(recordId);
  const record = await FinancialRecord.findOne({ _id: recordId, student: referenceId(actor), recordType: { $in: ['Payment Receipt', 'Deferred-Payment Confirmation'] } })
    .populate('request', 'totalRequestedHours').populate('student', 'fullName studentId').lean();
  if (!record) throw new ApiError(404, 'Payment document not found.');
  const paid = record.recordType === 'Payment Receipt';
  if (record.status === 'Refunded' || record.status === 'Cancelled') throw new ApiError(409, 'This charge was reversed.');
  if (paid && (record.status !== 'Completed' || !record.transactionReference)) throw new ApiError(409, 'This payment receipt is incomplete.');
  if (!paid && (!record.linkedInstallmentTerm || !record.deferredChargeReference)) throw new ApiError(409, 'This deferred-payment confirmation is incomplete.');
  return { id: referenceId(record), documentType: record.recordType, paid,
    studentName: record.student?.fullName || 'Student', studentId: record.student?.studentId || null,
    amount: record.amount, paymentMethod: paid ? record.paymentMethod || record.settlementOption : null,
    transactionReference: paid ? record.transactionReference : null,
    installment: paid ? null : record.linkedInstallmentTerm, deferredChargeReference: paid ? null : record.deferredChargeReference,
    confirmationDate: record.confirmationDate || record.createdAt, courseHours: record.request?.totalRequestedHours ?? null };
}
