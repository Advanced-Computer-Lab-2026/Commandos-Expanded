import crypto from 'node:crypto';
import { notifyStudent } from './studentNotificationService.js';
import mongoose from 'mongoose';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import FinancialRecord from '../models/FinancialRecord.js';
import FinancialReversalRequest from '../models/FinancialReversalRequest.js';
import PaymentAttempt from '../models/PaymentAttempt.js';
import Notification from '../models/Notification.js';
import Schedule from '../models/Schedule.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import { ApiError } from '../utils/ApiError.js';
import { requireActor, referenceId, validateId } from '../utils/advisingRules.js';
import { creditAllowance, isProbation, validateCompanionCourses } from './bachelorProjectService.js';
import { currentHourPolicy, lockHourPolicy } from './extraHoursLimitService.js';
import { slotAllowsMajor, effectiveSlotMajor } from '../utils/slotMajor.js';
import { releaseReservedExtraHoursSeats, simulatedPaymentMethod } from './extraHoursReversalService.js';
import { paymobConfiguration, paymobConfigured, paymobProvider } from './paymobProvider.js';

const money = value => Math.round(Number(value) * 100);
const reference = prefix => `${prefix}-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
const publicRequestFields = 'student term requestedCourses totalRequestedHours plannedOrdinaryHours plannedSemesterLoad totalCost coordinatorDecision coordinatorResponseNote settlementStatus settlementOption paymentChoice isHoursActivated nextInstallmentTerm createdAt reviewedAt updatedAt';

function safeRequest(request) {
  return {
    id: referenceId(request), term: request.term, requestedCourses: request.requestedCourses,
    totalRequestedHours: request.totalRequestedHours, plannedOrdinaryHours: request.plannedOrdinaryHours, plannedSemesterLoad: request.plannedSemesterLoad, totalCost: request.totalCost,
    coordinatorDecision: request.coordinatorDecision, coordinatorResponseNote: request.coordinatorResponseNote,
    settlementStatus: request.settlementStatus, settlementOption: request.settlementOption,
    paymentChoice: request.paymentChoice, isHoursActivated: request.isHoursActivated,
    nextInstallmentTerm: request.nextInstallmentTerm, createdAt: request.createdAt, reviewedAt: request.reviewedAt, updatedAt: request.updatedAt,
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

async function noPendingGateway(request, session) {
  if (await PaymentAttempt.exists({ request: request._id, provider: 'Paymob', status: 'Pending' }).session(session ?? null)) {
    throw new ApiError(409, 'A Paymob payment is awaiting provider confirmation. Refresh its status before starting another settlement.');
  }
}

async function nextInstallment(currentTerm, session) {
  const next = await AcademicTerm.findOne({ termStartDate: { $gt: currentTerm.termEndDate } })
    .sort({ termStartDate: 1, _id: 1 }).session(session ?? null).lean();
  return next ? `${next.name} (${next.academicYear})` : `Next installment after ${currentTerm.name}`;
}

async function settlementContext(request, session) {
  const student = await User.findOne({ _id: request.student, role: 'Advising Student', isActive: true }).session(session).lean();
  if (!student) throw new ApiError(409, 'The active advising student account is unavailable.');
  if (isProbation(student)) throw new ApiError(409, 'Probation students cannot receive extra hours. Ask the Coordinator to review this request.');
  const catalogue = await Course.find({}).session(session).lean();
  const courses = [];
  for (const item of request.requestedCourses) {
    if (!item.course || !mongoose.isValidObjectId(item.course)) throw new ApiError(409, 'The approved request contains a course without a valid catalogue reference.');
    const course = catalogue.find(row => referenceId(row) === referenceId(item.course));
    if (!course || course.isDeleted) throw new ApiError(409, `Approved course ${item.courseCode || ''} is no longer available.`);
    if (course.creditHours !== item.creditHours) throw new ApiError(409, 'Approved course hours changed. Ask the Coordinator to review the request before settlement.');
    courses.push({ course, item });
  }
  const schedule = await Schedule.findOne({ student: request.student, term: request.term }).session(session)
    ?? new Schedule({ student: request.student, term: request.term, scheduleType: 'Advising',
      status: 'Draft', studyGroup: student.studyGroup, allowedCreditHours: creditAllowance(student),
      remainingCreditHours: creditAllowance(student) });
  if (schedule.scheduleType !== 'Advising') throw new ApiError(409, 'The existing schedule is not an advising schedule. Ask the Advisor to review it.');
  if (!['Draft', 'Reopened', 'Ready for Student Review'].includes(schedule.status)) throw new ApiError(409, 'Reopen the processed schedule with a reason before activating extra hours.');
  const existing = new Set(schedule.selectedCourses.map(item => referenceId(item.course)));
  const duplicate = courses.find(({ course }) => existing.has(String(course._id)));
  if (duplicate) throw new ApiError(409, `Course ${duplicate.course.code} is already in the advising schedule.`);
  const requestedHours = courses.reduce((sum, { item, course }) => sum + Number(item.extraCreditHours ?? item.creditHours ?? course.creditHours), 0);
  if (Math.abs(requestedHours - request.totalRequestedHours) > 1e-6) throw new ApiError(409, 'Approved course hours do not match the approved extra-hours total.');
  const additions = courses.map(({ course, item }) => ({
    course: course._id, courseCode: item.courseCode || course.code, courseName: item.courseName || course.name,
    creditHours: item.creditHours ?? course.creditHours, isMandatory: false, isBachelorProject: false,
    extraHoursRequest: request._id,
  }));
  const selectedCourses = [...schedule.selectedCourses, ...additions];
  if (selectedCourses.some(row => row.isBachelorProject)) validateCompanionCourses(selectedCourses, catalogue);
  const term = await AcademicTerm.findById(request.term).session(session).lean();
  if (!term) throw new ApiError(409, 'The request term is no longer available.');
  const policy = await currentHourPolicy({ student, term, selectedCourses, catalogue, session });
  const total = selectedCourses.reduce((sum, row) => sum + Number(row.creditHours), 0);
  if (!Number.isFinite(total) || total > policy.maxAllowed) throw new ApiError(409, `The current schedule would exceed the ${policy.maxAllowed}-hour maximum. Ask the Advisor to review the draft and request.`);
  return { student, schedule, courses, additions, requestedHours, policy, total };
}

async function activateApprovedCourses(request, session) {
  if (request.isHoursActivated) return;
  const context = await settlementContext(request, session);
  await lockSettlementContext(context, session);
  const { student, schedule, courses, additions, requestedHours, total: newTotal } = context;
  const scheduledSlots = [...schedule.assignedSlots];
  for (const { course } of courses) {
    const offering = await CourseOffering.findOne({ course: course._id, term: request.term, isPublished: true }).session(session).lean();
    if (!offering) continue;
    for (const componentType of ['lecture', 'tutorial', 'lab']) {
      if (!(Number(course[`${componentType}Hours`]) > 0)) continue;
      const candidates = offering.slots.filter(slot => slot.componentType === componentType
        && (student.major ? slotAllowsMajor(slot, student.major, offering.eligibleMajorGroups) : effectiveSlotMajor(slot, offering.eligibleMajorGroups) === 'Both')
        && Number.isInteger(slot.maxCapacity) && slot.maxCapacity > 0 && Number.isInteger(slot.assignedStudentCount)
        && slot.assignedStudentCount >= 0 && slot.remainingCapacity > 0 && slot.assignedStudentCount + slot.remainingCapacity === slot.maxCapacity
        && !scheduledSlots.some(assigned => assigned.day === slot.day && assigned.startTime < slot.endTime && slot.startTime < assigned.endTime));
      // Payment activates courses, not an entitlement to a full class. Leave
      // unavailable components unassigned for the normal draft editor.
      const slot = candidates[0];
      if (!slot) continue;
      const claimed = await CourseOffering.updateOne({ _id: offering._id, isPublished: true,
        slots: { $elemMatch: { _id: slot._id, assignedStudentCount: slot.assignedStudentCount, remainingCapacity: slot.remainingCapacity } } },
      { $inc: { 'slots.$.assignedStudentCount': 1, 'slots.$.remainingCapacity': -1, __v: 1 } }, { session });
      if (claimed.modifiedCount !== 1) throw new ApiError(409, 'Slot availability changed. No payment was applied; refresh and retry.');
      scheduledSlots.push({ course: course._id, courseOffering: offering._id, slotId: slot._id, capacityReserved: true,
        componentType, major: slot.major || 'Both', groupNumber: slot.groupNumber,
        tutorialNumber: slot.tutorialNumber, day: slot.day, startTime: slot.startTime,
        endTime: slot.endTime, room: slot.room });
    }
  }
  const baseAllowance = creditAllowance(student);
  const priorApprovals = await ExtraHoursRequest.find({ _id: { $ne: request._id }, student: request.student, term: request.term,
    coordinatorDecision: 'Approved', isHoursActivated: true, settlementStatus: { $in: ['Paid', 'Deferred to Next Installment'] } }).select('totalRequestedHours').session(session).lean();
  const newAllowance = Math.min(34, baseAllowance + requestedHours + priorApprovals.reduce((sum, approval) => sum + approval.totalRequestedHours, 0));
  schedule.selectedCourses.push(...additions);
  schedule.assignedSlots = scheduledSlots;
  schedule.totalRegisteredHours = newTotal;
  schedule.allowedCreditHours = baseAllowance;
  schedule.extraCreditHours = Math.max(0, newTotal - baseAllowance);
  schedule.remainingCreditHours = Math.max(0, newAllowance - newTotal);
  schedule.status = 'Draft';
  // Keep the metadata of a legitimate reopening; settlement is not reopening.
  schedule.version += 1;
  await schedule.save({ session });
  const updated = await User.updateOne({ _id: request.student, role: 'Advising Student' },
    { $inc: { __v: 1 }, $set: { creditHourAllowance: baseAllowance, workflowStatus: 'Draft', blockingStep: 'Awaiting Draft Completion' } },
    { session, runValidators: true });
  if (updated.modifiedCount !== 1) throw new ApiError(409, 'The advising student account changed during settlement.');
  request.isHoursActivated = true;
}

async function lockSettlementContext(context, session) {
  await User.updateOne({ _id: context.student._id, isActive: true }, { $inc: { __v: 1 } }, { session, timestamps: false });
  await Course.updateMany({ _id: { $in: context.courses.map(({ course }) => course._id) } }, { $inc: { __v: 1 } }, { session, timestamps: false });
  await lockHourPolicy(context.policy, session);
}

export async function startPaymobCheckout(actor, requestId, body, retry = false) {
  requireActor(actor, ['Advising Student']);
  if (!body || Object.keys(body).some(key => !['method', 'phoneNumber'].includes(key)) || !/^\+?\d{10,15}$/.test(body.phoneNumber || '')) throw new ApiError(400, 'Enter a billing phone number of 10 to 15 digits. Card details belong only on Paymob.');
  const config = paymobConfiguration();
  const attempt = await ExtraHoursRequest.db.transaction(async session => {
    const request = await ownedRequest(referenceId(actor), requestId, session);
    await noPendingGateway(request, session);
    if (request.paymentChoice !== 'Pay Now' || request.isHoursActivated || !['Awaiting Payment Choice', 'Failed'].includes(request.settlementStatus) || retry && request.settlementStatus !== 'Failed') throw new ApiError(409, 'This request is not available for payment.');
    await lockSettlementContext(await settlementContext(request, session), session);
    // Always write to serialize concurrent attempts, even when retrying with
    // the same settlement option already stored.
    await ExtraHoursRequest.updateOne({ _id: request._id }, {
      $set: { settlementOption: 'Payment Gateway' }, $inc: { __v: 1 },
    }, { session, runValidators: true });
    const [created] = await PaymentAttempt.create([{ student: actor._id, request: request._id, provider: 'Paymob', status: 'Pending',
      attemptNumber: await PaymentAttempt.countDocuments({ request: request._id }).session(session) + 1,
      gatewayReference: reference('PAY'), gatewayAmountCents: money(request.totalCost), gatewayIntegrationId: config.integrationId, attemptedAt: new Date() }], { session });
    return created;
  });
  try {
    const student = await User.findById(actor._id).select('fullName email').lean();
    const checkout = await paymobProvider.createCheckout(config, { amount: attempt.gatewayAmountCents, currency: 'EGP', payment_methods: [config.integrationId],
      items: [{ name: 'Approved extra hours', amount: attempt.gatewayAmountCents, quantity: 1, description: 'University extra-hours settlement' }],
      billing_data: { first_name: student.fullName.split(' ')[0], last_name: student.fullName.split(' ').slice(1).join(' ') || 'Student', email: student.email,
        phone_number: body.phoneNumber, apartment: 'NA', floor: 'NA', street: 'NA', building: 'NA', shipping_method: 'NA', postal_code: 'NA', city: 'Cairo', country: 'EG', state: 'Cairo' },
      special_reference: attempt.gatewayReference, notification_url: `${config.apiBase}/api/financial/paymob/callback`, redirection_url: `${config.clientOrigin}/student/extra-hours-payment` });
    await PaymentAttempt.updateOne({ _id: attempt._id, status: 'Pending' }, { $set: { gatewayOrderId: checkout.orderId } });
    return { checkoutUrl: checkout.checkoutUrl };
  } catch (error) {
    // An ambiguous provider timeout may have created an intention. No checkout URL
    // reached the student, so this attempt cannot be used to submit a payment.
    await ExtraHoursRequest.db.transaction(async session => {
      await PaymentAttempt.updateOne({ _id: attempt._id, status: 'Pending' }, { $set: { status: 'Failed', failureReason: 'Provider checkout could not be created.' } }, { session });
      await ExtraHoursRequest.updateOne({ _id: requestId, isHoursActivated: false }, { $set: { settlementStatus: 'Failed' }, $inc: { __v: 1 } }, { session });
    });
    throw error;
  }
}

const paymobHmacFields = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];
export async function processPaymobCallback(body, signature) {
  const config = paymobConfiguration();
  const obj = body?.obj;
  if (!obj || typeof signature !== 'string' || !/^[a-f0-9]{128}$/i.test(signature)) throw new ApiError(400, 'Invalid provider callback.');
  const values = paymobHmacFields.map(path => path.split('.').reduce((value, key) => value?.[key], obj));
  if (values.some(value => value === undefined || value === null || typeof value === 'object')) throw new ApiError(400, 'Incomplete provider callback.');
  const expected = crypto.createHmac('sha512', config.hmacSecret).update(values.join('')).digest();
  if (!crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'))) throw new ApiError(401, 'Invalid provider signature.');
  return ExtraHoursRequest.db.transaction(async session => {
    const attempt = await PaymentAttempt.findOne({ provider: 'Paymob', gatewayOrderId: String(obj.order.id) }).session(session);
    if (!attempt) throw new ApiError(404, 'Payment attempt not found.');
    const request = await ownedRequest(referenceId(attempt.student), referenceId(attempt.request), session);
    if (Number(obj.amount_cents) !== attempt.gatewayAmountCents || money(request.totalCost) !== attempt.gatewayAmountCents || Number(obj.integration_id) !== attempt.gatewayIntegrationId || obj.currency !== 'EGP') throw new ApiError(409, 'Provider payment does not match this request.');
    if (attempt.status !== 'Pending') return { status: attempt.status };
    if (obj.pending === true) return { status: 'Pending' };
    if (typeof obj.success !== 'boolean' || typeof obj.pending !== 'boolean' || !/^\d+$/.test(String(obj.id))) throw new ApiError(400, 'Invalid provider payment state.');
    // Authorization alone, refunds and voids cannot activate a schedule.
    const paid = obj.success && !obj.error_occured && !obj.is_auth && !obj.is_refunded && !obj.is_voided;
    attempt.providerTransactionId = String(obj.id);
    attempt.status = paid ? 'Completed' : 'Failed';
    attempt.transactionReference = `PAYMOB-${obj.id}`;
    if (paid) {
      await activateApprovedCourses(request, session);
      request.settlementStatus = 'Paid';
      const [record] = await FinancialRecord.create([{ student: request.student, request: request._id, amount: request.totalCost,
        recordType: 'Payment Receipt', settlementOption: 'Payment Gateway', status: 'Completed', paymentMethod: 'Paymob hosted checkout', transactionReference: attempt.transactionReference, confirmationDate: new Date() }], { session });
      await notifyStudent({ studentId: request.student, event: 'payment', sourceId: record._id, session,
        message: `Your extra-hours payment of EGP ${request.totalCost.toFixed(2)} was confirmed. Reference: ${attempt.transactionReference}.` });
    } else { request.settlementStatus = 'Failed'; attempt.failureReason = 'Provider payment was not completed.'; }
    request.increment(); await request.save({ session }); await attempt.save({ session });
    return { status: attempt.status };
  });
}

export async function listMyExtraHoursSettlements(actor, options = {}) {
  requireActor(actor, ['Advising Student']);
  const studentId = referenceId(actor);
  const requests = await ExtraHoursRequest.find({ student: studentId, ...(options.includeDecisions === 'true' ? {} : { coordinatorDecision: 'Approved' }) })
    .select(publicRequestFields).populate('term', 'name academicYear season').sort({ updatedAt: -1, _id: -1 }).lean();
  const requestIds = requests.map(item => item._id);
  const [records, attempts, reversals] = await Promise.all([
    FinancialRecord.find({ student: studentId, request: { $in: requestIds } }).select('request amount recordType settlementOption status transactionReference deferredChargeReference linkedInstallmentTerm paymentMethod confirmationDate createdAt').sort({ createdAt: -1 }).lean(),
    PaymentAttempt.find({ student: studentId, request: { $in: requestIds } }).select('request attemptNumber provider status transactionReference failureReason attemptedAt').sort({ attemptedAt: -1 }).lean(),
    FinancialReversalRequest.find({ student: studentId, request: { $in: requestIds }, status: 'Pending' })
      .select('financialRecord status').lean(),
  ]);
  return { paymobConfigured: paymobConfigured(), requests: requests.map(request => ({ ...safeRequest(request), term: request.term,
    records: records.filter(record => String(record.request) === String(request._id)).map(record => {
      const pending = reversals.find(row => referenceId(row.financialRecord) === referenceId(record));
      return { ...record, id: referenceId(record), pendingReversal: pending ? { id: referenceId(pending), status: pending.status } : null };
    }),
    attempts: attempts.filter(attempt => String(attempt.request) === String(request._id)).map(attempt => ({ ...attempt, id: referenceId(attempt) })),
  })) };
}

export async function chooseSettlement(actor, requestId, body) {
  requireActor(actor, ['Advising Student']);
  if (!['Pay Now', 'Defer'].includes(body?.choice)) throw new ApiError(400, 'Choose Pay Now or Defer.');
  const studentId = referenceId(actor);
  return ExtraHoursRequest.db.transaction(async session => {
    const request = await ownedRequest(studentId, requestId, session);
    await noPendingGateway(request, session);
    if (request.isHoursActivated || ['Paid', 'Deferred to Next Installment', 'Refunded', 'Cancelled'].includes(request.settlementStatus)) throw new ApiError(409, 'This request has already been settled or closed.');
    if (body.choice === 'Pay Now') {
      if (request.paymentChoice === 'Pay Now') return safeRequest(request);
      if (request.settlementStatus !== 'Awaiting Payment Choice' || request.paymentChoice) throw new ApiError(409, 'This request cannot be changed to Pay Now.');
      request.paymentChoice = 'Pay Now';
      request.settlementOption = 'None';
      await request.save({ session });
      return safeRequest(request);
    }
    if (!['Awaiting Payment Choice', 'Failed'].includes(request.settlementStatus) || (request.paymentChoice && request.paymentChoice !== 'Pay Now')) {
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
    await noPendingGateway(request, session);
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

const TEST_GATEWAY_SCENARIOS = {
  approved: { status: 'Completed' },
  insufficient_funds: { status: 'Failed', reason: 'Payment declined: insufficient funds on the test card.' },
  declined: { status: 'Failed', reason: 'Payment declined by the test card issuer.' },
  cancelled: { status: 'Cancelled', reason: 'Checkout cancelled by student.' },
};

async function settleTestGateway(studentId, requestId, body = {}) {
  if (process.env.NODE_ENV === 'production') throw new ApiError(404, 'Not found.');
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Invalid sandbox payment data.');
  if (['cardNumber', 'cardholder', 'expiry', 'securityCode', 'cvc'].some(field => Object.hasOwn(body, field))) {
    throw new ApiError(400, 'Card details must not be sent to the sandbox API. Submit only a test scenario.');
  }
  if (Object.keys(body).some(field => !['method', 'scenario'].includes(field))) throw new ApiError(400, 'Sandbox checkout accepts only a test scenario.');
  const scenario = body.scenario;
  if (typeof scenario !== 'string' || !Object.hasOwn(TEST_GATEWAY_SCENARIOS, scenario)) throw new ApiError(400, 'Choose a supported test-card outcome.');
  const outcome = TEST_GATEWAY_SCENARIOS[scenario];
  return ExtraHoursRequest.db.transaction(async session => {
    const request = await ownedRequest(studentId, requestId, session);
    await noPendingGateway(request, session);
    const priorSandboxReceipt = await FinancialRecord.findOne({ student: studentId, request: request._id,
      recordType: 'Payment Receipt', paymentMethod: simulatedPaymentMethod }).session(session).lean();
    const replayingPaidSandbox = request.settlementStatus === 'Paid' && request.isHoursActivated
      && request.settlementOption === 'Payment Gateway' && Boolean(priorSandboxReceipt);
    if (request.paymentChoice !== 'Pay Now' || (!replayingPaidSandbox && (request.isHoursActivated
      || !['Awaiting Payment Choice', 'Failed'].includes(request.settlementStatus)))) {
      throw new ApiError(409, 'Choose Pay Now before using the test-card checkout.');
    }
    const attemptNumber = await PaymentAttempt.countDocuments({ request: request._id }).session(session) + 1;
    const attemptedAt = new Date();
    const transactionReference = reference('TST');
    const attempt = await PaymentAttempt.create([{
      student: studentId, request: request._id, attemptNumber, provider: 'Sandbox Gateway',
      status: outcome.status, transactionReference, failureReason: outcome.reason, attemptedAt,
    }], { session });
    request.settlementOption = 'Payment Gateway';
    if (outcome.status === 'Completed') {
      if (!replayingPaidSandbox) await activateApprovedCourses(request, session);
      request.settlementStatus = 'Paid';
      const [record] = await FinancialRecord.create([{
        student: studentId, request: request._id, amount: request.totalCost,
        recordType: 'Payment Receipt', settlementOption: 'Payment Gateway', status: 'Completed',
        paymentMethod: simulatedPaymentMethod, transactionReference, confirmationDate: new Date(),
      }], { session });
      await notifyStudent({ studentId, event: 'payment', sourceId: record._id,
        message: `Your simulated extra-hours payment of EGP ${request.totalCost.toFixed(2)} was approved in test mode. Reference: ${transactionReference}. No real payment was taken.`, session });
    } else if (!replayingPaidSandbox) {
      request.settlementStatus = 'Failed';
    }
    await request.save({ session });
    return { request: safeRequest(request), attempt: { status: attempt[0].status, transactionReference, failureReason: outcome.reason } };
  });
}

export async function payMyRequest(actor, requestId, body) {
  requireActor(actor, ['Advising Student']);
  if (body?.method === 'Wallet') return settleWallet(referenceId(actor), requestId);
  if (body?.method === 'Sandbox Gateway') return settleTestGateway(referenceId(actor), requestId, body);
  if (body?.method === 'Paymob') return startPaymobCheckout(actor, requestId, body);
  throw new ApiError(400, 'Choose Wallet or Sandbox Gateway.');
}

export async function retryMyPayment(actor, requestId, body) {
  requireActor(actor, ['Advising Student']);
  if (body?.method === 'Sandbox Gateway') return settleTestGateway(referenceId(actor), requestId, body);
  if (body?.method === 'Paymob') return startPaymobCheckout(actor, requestId, body, true);
  throw new ApiError(400, 'Choose Sandbox Gateway to retry the payment.');
}

export async function resetMySandboxPayment(actor, requestId) {
  requireActor(actor, ['Advising Student']);
  if (process.env.NODE_ENV === 'production') throw new ApiError(404, 'Not found.');
  const studentId = referenceId(actor);
  return ExtraHoursRequest.db.transaction(async session => {
    const request = await ownedRequest(studentId, requestId, session);
    await noPendingGateway(request, session);
    const sandboxAttempts = await PaymentAttempt.find({ student: studentId, request: request._id, provider: 'Sandbox Gateway' }).session(session).lean();
    if (!sandboxAttempts.length) throw new ApiError(409, 'This request has no sandbox gateway payment to reset.');
    if (request.settlementStatus === 'Awaiting Payment Choice' && request.settlementOption === 'None'
      && ['Pay Now', null, undefined].includes(request.paymentChoice) && !request.isHoursActivated) return safeRequest(request);

    const sandboxReceipts = await FinancialRecord.find({ student: studentId, request: request._id,
      recordType: 'Payment Receipt', paymentMethod: simulatedPaymentMethod, status: 'Completed' }).session(session);
    const otherCompletedReceipt = await FinancialRecord.exists({ student: studentId, request: request._id,
      recordType: 'Payment Receipt', status: 'Completed', paymentMethod: { $ne: simulatedPaymentMethod } }).session(session);
    if (otherCompletedReceipt) throw new ApiError(409, 'This request also has a non-sandbox payment and cannot be reset.');
    if (!['Paid', 'Failed'].includes(request.settlementStatus)
      || (request.settlementStatus === 'Paid' && (!request.isHoursActivated || request.settlementOption !== 'Payment Gateway' || !sandboxReceipts.length))
      || (request.settlementStatus === 'Failed' && request.isHoursActivated)) {
      throw new ApiError(409, 'This sandbox payment cannot be reset in its current state.');
    }

    if (request.isHoursActivated) {
      const schedule = await Schedule.findOne({ student: studentId, term: request.term, scheduleType: 'Advising' }).session(session);
      if (!schedule || schedule.status !== 'Draft' || schedule.processedAt || schedule.processedBy || schedule.reopeningReason) throw new ApiError(409, 'Reset is available only while the advising schedule is an unprocessed draft.');
      const appliedCourses = schedule.selectedCourses.filter(item => String(item.extraHoursRequest) === String(request._id));
      if (appliedCourses.length !== request.requestedCourses.length
        || appliedCourses.reduce((sum, item) => sum + Number(item.creditHours || 0), 0) !== request.requestedCourses.reduce((sum, item) => sum + Number(item.creditHours || 0), 0)) {
        throw new ApiError(409, 'The courses activated by this request have changed; the sandbox payment was not reset.');
      }
      if (appliedCourses.some(course => course.isMandatory || course.isBachelorProject)) throw new ApiError(409, 'Protected courses cannot be removed by a sandbox reset.');
      const courseIds = new Set(appliedCourses.map(item => String(item.course)));
      if (schedule.selectedCourses.some(item => courseIds.has(String(item.course)) && String(item.extraHoursRequest) !== String(request._id))) {
        throw new ApiError(409, 'Another schedule entry still uses a sandbox course. Remove that conflict before resetting.');
      }
      await releaseReservedExtraHoursSeats(schedule, courseIds, session);
      schedule.selectedCourses = schedule.selectedCourses.filter(item => String(item.extraHoursRequest) !== String(request._id));
      schedule.assignedSlots = schedule.assignedSlots.filter(item => !courseIds.has(String(item.course)));
      const student = await User.findById(studentId).session(session);
      if (!student) throw new ApiError(409, 'The student account is unavailable.');
      const standard = creditAllowance(student);
      const others = await ExtraHoursRequest.find({ _id: { $ne: request._id }, student: studentId, term: request.term,
        coordinatorDecision: 'Approved', isHoursActivated: true, settlementStatus: { $in: ['Paid', 'Deferred to Next Installment'] } }).session(session).lean();
      const covered = Math.min(Math.max(0, 34 - standard), others.reduce((sum, item) => sum + item.totalRequestedHours, 0));
      schedule.totalRegisteredHours = schedule.selectedCourses.reduce((sum, item) => sum + item.creditHours, 0);
      schedule.allowedCreditHours = standard;
      schedule.extraCreditHours = Math.max(0, schedule.totalRegisteredHours - schedule.allowedCreditHours);
      schedule.remainingCreditHours = Math.max(0, standard + covered - schedule.totalRegisteredHours);
      schedule.version += 1;
      await schedule.save({ session });
      const currentTerm = await AcademicTerm.exists({ _id: request.term, isCurrent: true }).session(session);
      const updated = await User.updateOne({ _id: studentId, role: 'Advising Student' },
        { $inc: { __v: 1 }, ...(currentTerm ? { $set: { creditHourAllowance: standard, workflowStatus: 'Awaiting Payment Choice', blockingStep: 'Awaiting Payment Choice' } } : {}) },
        { session, runValidators: true });
      if (updated.modifiedCount !== 1) throw new ApiError(409, 'The advising student account changed; the sandbox payment was not reset.');
    } else if (await AcademicTerm.exists({ _id: request.term, isCurrent: true }).session(session)) {
      await User.updateOne({ _id: studentId, role: 'Advising Student' },
        { $set: { workflowStatus: 'Awaiting Payment Choice', blockingStep: 'Awaiting Payment Choice' } }, { session });
    }

    if (sandboxReceipts.length) {
      const receiptIds = sandboxReceipts.map(record => record._id);
      await FinancialRecord.updateMany({ _id: { $in: receiptIds } }, { $set: {
        status: 'Cancelled', reversalReason: 'Sandbox payment reset for repeat testing.', reversedBy: studentId, reversedAt: new Date(),
      } }, { session, runValidators: true });
      await Notification.deleteMany({ recipientId: studentId,
        eventKey: { $in: receiptIds.map(id => `student:payment:${id}:1`) } }, { session });
    }

    request.settlementStatus = 'Awaiting Payment Choice';
    request.settlementOption = 'None';
    request.paymentChoice = 'Pay Now';
    request.isHoursActivated = false;
    request.nextInstallmentTerm = null;
    await request.save({ session });
    return safeRequest(request);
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
