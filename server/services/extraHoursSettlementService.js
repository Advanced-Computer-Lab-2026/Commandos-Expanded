import { addDeferredCharge } from './universityInstallmentService.js';
import crypto from 'node:crypto';
import { notifyStudent } from './studentNotificationService.js';
import mongoose from 'mongoose';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import FinancialRecord from '../models/FinancialRecord.js';
import FinancialReversalRequest from '../models/FinancialReversalRequest.js';
import PaymentAttempt from '../models/PaymentAttempt.js';
import Schedule from '../models/Schedule.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import { ApiError } from '../utils/ApiError.js';
import { requireActor, referenceId, validateId, extraHoursStudentRoles } from '../utils/advisingRules.js';
import { creditAllowance, isProbation, validateCompanionCourses, validateProjectCompanionState } from './bachelorProjectService.js';
import { currentHourPolicy, lockHourPolicy } from './extraHoursLimitService.js';
import { assertNormalProjectDraft } from './extraHoursEligibilityService.js';
import { slotAllowsMajor, effectiveSlotMajor } from '../utils/slotMajor.js';
import { stripeConfiguration, stripeConfigured, stripeProvider, verifyStripeWebhook } from './stripeProvider.js';

const money = value => Math.round(Number(value) * 100);
const reference = prefix => `${prefix}-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
const publicRequestFields = 'student term requestedCourses totalRequestedHours plannedOrdinaryHours plannedSemesterLoad totalCost coordinatorDecision coordinatorResponseNote settlementStatus settlementOption paymentChoice isHoursActivated nextInstallmentTerm nextInstallment createdAt reviewedAt updatedAt';

function safeRequest(request) {
  return {
    id: referenceId(request), term: request.term, requestedCourses: request.requestedCourses,
    totalRequestedHours: request.totalRequestedHours, plannedOrdinaryHours: request.plannedOrdinaryHours, plannedSemesterLoad: request.plannedSemesterLoad, totalCost: request.totalCost,
    coordinatorDecision: request.coordinatorDecision, coordinatorResponseNote: request.coordinatorResponseNote,
    settlementStatus: request.settlementStatus, settlementOption: request.settlementOption,
    paymentChoice: request.paymentChoice, isHoursActivated: request.isHoursActivated,
    nextInstallmentTerm: request.nextInstallmentTerm, nextInstallment: request.nextInstallment ?? null, createdAt: request.createdAt, reviewedAt: request.reviewedAt, updatedAt: request.updatedAt,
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
  const pending = await PaymentAttempt.findOne({ request: request._id, provider: 'Stripe', status: 'Pending' })
    .select('provider').session(session ?? null).lean();
  if (pending) throw new ApiError(409, `A ${pending.provider} payment is awaiting provider confirmation. Refresh its status before starting another settlement.`);
}

async function settlementContext(request, session) {
  const student = await User.findOne({ _id: request.student, role: { $in: extraHoursStudentRoles }, isActive: true }).session(session).lean();
  if (!student) throw new ApiError(409, 'The active student account is unavailable.');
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
  const normal = student.role === 'Normal Student';
  const term = await AcademicTerm.findById(request.term).session(session).lean();
  if (!term) throw new ApiError(409, 'The request term is no longer available.');
  let schedule = await Schedule.findOne({ student: request.student, term: request.term }).session(session);
  if (normal) assertNormalProjectDraft(student, schedule, term, catalogue);
  if (normal) await validateProjectCompanionState({student, term, courses: catalogue}, schedule.selectedCourses, session);
  schedule ??= new Schedule({ student: request.student, term: request.term, scheduleType: 'Advising',
      status: 'Draft', studyGroup: student.studyGroup, allowedCreditHours: creditAllowance(student),
      remainingCreditHours: creditAllowance(student) });
  if (!normal && schedule.scheduleType !== 'Advising') throw new ApiError(409, 'The existing schedule is not an advising schedule. Ask the Advisor to review it.');
  if (!['Draft', 'Reopened', 'Ready for Student Review'].includes(schedule.status)) throw new ApiError(409, 'Reopen the processed schedule with a reason before activating extra hours.');
  const existing = new Set(schedule.selectedCourses.map(item => referenceId(item.course)));
  const duplicate = courses.find(({ course }) => existing.has(String(course._id)));
  if (duplicate) throw new ApiError(409, `Course ${duplicate.course.code} is already in the schedule.`);
  const requestedHours = courses.reduce((sum, { item, course }) => sum + Number(item.extraCreditHours ?? item.creditHours ?? course.creditHours), 0);
  if (Math.abs(requestedHours - request.totalRequestedHours) > 1e-6) throw new ApiError(409, 'Approved course hours do not match the approved extra-hours total.');
  const additions = courses.map(({ course, item }) => ({
    course: course._id, courseCode: item.courseCode || course.code, courseName: item.courseName || course.name,
    creditHours: item.creditHours ?? course.creditHours, isMandatory: false, isBachelorProject: false,
    extraHoursRequest: request._id,
  }));
  const selectedCourses = [...schedule.selectedCourses, ...additions];
  if (selectedCourses.some(row => row.isBachelorProject)) validateCompanionCourses(selectedCourses, catalogue);
  const policy = normal ? { maxAllowed: 34 } : await currentHourPolicy({ student, term, selectedCourses, catalogue, session });
  const total = selectedCourses.reduce((sum, row) => sum + Number(row.creditHours), 0);
  if (!Number.isFinite(total) || total > policy.maxAllowed) throw new ApiError(409, `The current schedule would exceed the ${policy.maxAllowed}-hour maximum. Ask the Advisor to review the draft and request.`);
  const priorApprovals = await ExtraHoursRequest.find({ _id:{ $ne:request._id }, student:request.student, term:request.term,
    coordinatorDecision:'Approved', isHoursActivated:true, settlementStatus:{ $in:['Paid','Deferred to Next Installment'] } }).select('totalRequestedHours').session(session).lean();
  const coveredHours = Math.min(34, creditAllowance(student) + request.totalRequestedHours + priorApprovals.reduce((sum, approval) => sum + approval.totalRequestedHours, 0));
  if (total > coveredHours + 1e-6) throw new ApiError(409, 'The draft changed and now needs more extra hours than this request approves. Ask the Advisor to submit a revised request before settlement.');
  return { student, schedule, courses, additions, requestedHours, policy, total, term };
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
  const normal = student.role === 'Normal Student';
  const baseAllowance = normal ? 0 : creditAllowance(student);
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
  const updated = await User.updateOne({ _id: request.student, role: student.role },
    { $inc: { __v: 1 }, ...(normal ? {} : { $set: { creditHourAllowance: baseAllowance, workflowStatus: 'Draft', blockingStep: 'Awaiting Draft Completion' } }) },
    { session, runValidators: true });
  if (updated.modifiedCount !== 1) throw new ApiError(409, 'The student account changed during settlement.');
  request.isHoursActivated = true;
}

async function lockSettlementContext(context, session) {
  await User.updateOne({ _id: context.student._id, isActive: true }, { $inc: { __v: 1 } }, { session, timestamps: false });
  await Course.updateMany({ _id: { $in: context.courses.map(({ course }) => course._id) } }, { $inc: { __v: 1 } }, { session, timestamps: false });
  await lockHourPolicy(context.policy, session);
  if (context.student.role === 'Normal Student') {
    await AcademicTerm.updateOne({ _id: context.term._id, isCurrent: true }, { $inc: { __v: 1 } }, { session, timestamps: false });
  }
}

export async function startStripeCheckout(actor, requestId, retry = false) {
  requireActor(actor, extraHoursStudentRoles);
  const config = stripeConfiguration();
  const attempt = await ExtraHoursRequest.db.transaction(async session => {
    const request = await ownedRequest(referenceId(actor), requestId, session);
    await noPendingGateway(request, session);
    if (request.paymentChoice !== 'Pay Now' || request.isHoursActivated || !['Awaiting Payment Choice', 'Failed'].includes(request.settlementStatus)
      || retry && request.settlementStatus !== 'Failed') throw new ApiError(409, 'This request is not available for payment.');
    await lockSettlementContext(await settlementContext(request, session), session);
    await ExtraHoursRequest.updateOne({ _id: request._id }, { $set: { settlementOption: 'Payment Gateway' }, $inc: { __v: 1 } }, { session, runValidators: true });
    const [created] = await PaymentAttempt.create([{ student: actor._id, request: request._id, provider: 'Stripe', status: 'Pending',
      attemptNumber: await PaymentAttempt.countDocuments({ request: request._id }).session(session) + 1,
      gatewayReference: reference('STR'), gatewayAmountCents: money(request.totalCost), attemptedAt: new Date() }], { session });
    return created;
  });
  try {
    const student = await User.findById(actor._id).select('email').lean();
    if (!student?.email) throw new ApiError(409, 'The student account has no email address for Stripe Checkout.');
    const checkout = await stripeProvider.createCheckout(config, {
      attemptId: referenceId(attempt), requestId: referenceId(attempt.request), studentId: referenceId(actor),
      email: student.email, amountCents: attempt.gatewayAmountCents, productName: 'Approved university extra hours',
    });
    const updated = await PaymentAttempt.updateOne({ _id: attempt._id, provider: 'Stripe', status: 'Pending' }, { $set: { gatewayOrderId: checkout.id } });
    if (updated.modifiedCount !== 1) throw new ApiError(409, 'The Stripe payment attempt changed. Refresh before continuing.');
    return { checkoutUrl: checkout.checkoutUrl, attemptId: referenceId(attempt) };
  } catch (error) {
    await ExtraHoursRequest.db.transaction(async session => {
      await PaymentAttempt.updateOne({ _id: attempt._id, status: 'Pending' }, { $set: { status: 'Failed', failureReason: 'Stripe test checkout could not be created.' } }, { session });
      await ExtraHoursRequest.updateOne({ _id: requestId, isHoursActivated: false }, { $set: { settlementStatus: 'Failed' }, $inc: { __v: 1 } }, { session });
    });
    throw error;
  }
}

async function completeStripeCheckout(sessionObject) {
  if (!sessionObject || sessionObject.object !== 'checkout.session' || sessionObject.livemode !== false
    || sessionObject.mode !== 'payment' || sessionObject.payment_status !== 'paid') return { status: 'Pending' };
  return ExtraHoursRequest.db.transaction(async session => {
    const attempt = await PaymentAttempt.findOne({ provider: 'Stripe', gatewayOrderId: sessionObject.id }).session(session);
    if (!attempt) return { status: 'Ignored' };
    const metadata = sessionObject.metadata || {};
    if (metadata.attemptId !== referenceId(attempt) || metadata.requestId !== referenceId(attempt.request)
      || metadata.studentId !== referenceId(attempt.student) || Number(sessionObject.amount_total) !== attempt.gatewayAmountCents
      || sessionObject.currency !== 'egp') {
      if (attempt.status === 'Pending') {
        attempt.status = 'Failed'; attempt.failureReason = 'Stripe session details did not match the approved request.';
        await attempt.save({ session });
      }
      return { status: 'Failed' };
    }
    if (attempt.status !== 'Pending') return { status: attempt.status };
    const request = await ownedRequest(referenceId(attempt.student), referenceId(attempt.request), session);
    if (request.isHoursActivated || ['Paid', 'Deferred to Next Installment', 'Refunded', 'Cancelled'].includes(request.settlementStatus)) {
      attempt.status = 'Failed'; attempt.failureReason = 'The approved request was no longer available when Stripe confirmed payment.';
      await attempt.save({ session });
      return { status: 'Failed' };
    }
    await activateApprovedCourses(request, session);
    const paymentIntentId = typeof sessionObject.payment_intent === 'string' ? sessionObject.payment_intent : sessionObject.payment_intent?.id;
    const transactionReference = `STRIPE-${paymentIntentId || sessionObject.id}`;
    request.settlementStatus = 'Paid'; request.settlementOption = 'Payment Gateway'; request.paymentChoice = 'Pay Now';
    await request.save({ session });
    const [record] = await FinancialRecord.create([{ student: attempt.student, request: request._id, amount: request.totalCost,
      recordType: 'Payment Receipt', settlementOption: 'Payment Gateway', status: 'Completed',
      paymentMethod: 'Stripe Checkout (test mode)', transactionReference, confirmationDate: new Date() }], { session });
    attempt.status = 'Completed'; attempt.providerTransactionId = paymentIntentId;
    attempt.transactionReference = transactionReference; attempt.failureReason = undefined;
    await attempt.save({ session });
    await notifyStudent({ studentId: attempt.student, event: 'payment', sourceId: record._id, session,
      message: `Your extra-hours payment of EGP ${request.totalCost.toFixed(2)} was confirmed by Stripe test mode. Reference: ${transactionReference}. No real payment was taken.` });
    return { status: 'Completed', transactionReference };
  });
}

async function closeStripeCheckout(sessionId, { failureReason = 'Stripe Checkout was cancelled or expired.', failed = false } = {}) {
  return ExtraHoursRequest.db.transaction(async session => {
    const attempt = await PaymentAttempt.findOne({ provider: 'Stripe', gatewayOrderId: sessionId }).session(session);
    if (!attempt) return { status: 'Ignored' };
    if (attempt.status !== 'Pending') return { status: attempt.status };
    const request = await ExtraHoursRequest.findById(attempt.request).session(session);
    if (!request) {
      attempt.status = 'Failed'; attempt.failureReason = 'The approved request no longer exists.';
      await attempt.save({ session });
      return { status: attempt.status };
    }
    attempt.status = (attempt.failureReason || failed) ? 'Failed' : 'Cancelled';
    attempt.failureReason ||= failureReason;
    await attempt.save({ session });
    if (!request.isHoursActivated && request.settlementStatus !== 'Paid') {
      request.settlementStatus = 'Failed'; request.settlementOption = 'Payment Gateway';
      await request.save({ session });
    }
    return { status: attempt.status, failureReason: attempt.failureReason };
  });
}

async function reconcilePendingStripeAttempt(attempt) {
  if (!attempt || attempt.status !== 'Pending' || !attempt.gatewayOrderId) return { status: attempt?.status || 'Pending' };
  const checkout = await stripeProvider.retrieveCheckout(stripeConfiguration(), attempt.gatewayOrderId);
  if (checkout.payment_status === 'paid') return completeStripeCheckout(checkout);
  if (checkout.status === 'expired') return closeStripeCheckout(checkout.id);
  return { status: 'Pending' };
}

export async function processStripeWebhook(rawBody, signature) {
  const config = stripeConfiguration();
  const event = verifyStripeWebhook(rawBody, signature, config.webhookSecret);
  const object = event?.data?.object;
  if (event?.type === 'checkout.session.completed') return completeStripeCheckout(object);
  if (event?.type === 'checkout.session.expired' && object?.id) return closeStripeCheckout(object.id);
  if (event?.type === 'payment_intent.payment_failed' && object?.metadata?.attemptId) {
    const attempt = await PaymentAttempt.findOne({ _id: object.metadata.attemptId, provider: 'Stripe' });
    if (attempt?.status === 'Pending') {
      attempt.failureReason = object.last_payment_error?.message?.slice(0, 300) || 'Stripe declined this test payment.';
      await attempt.save();
    }
  }
  return { received: true };
}

export async function getMyStripeAttemptStatus(actor, attemptId) {
  requireActor(actor, extraHoursStudentRoles);
  validateId(attemptId);
  const query = { _id: attemptId, student: referenceId(actor), provider: 'Stripe' };
  let attempt = await PaymentAttempt.findOne(query).select('status failureReason transactionReference gatewayOrderId').lean();
  if (!attempt) throw new ApiError(404, 'Stripe payment attempt not found.');
  if (attempt.status === 'Pending') {
    await reconcilePendingStripeAttempt(attempt);
    attempt = await PaymentAttempt.findOne(query).select('status failureReason transactionReference').lean();
  }
  return { status: attempt.status, failureReason: attempt.failureReason, transactionReference: attempt.transactionReference };
}

export async function cancelMyStripeAttempt(actor, attemptId) {
  requireActor(actor, extraHoursStudentRoles);
  validateId(attemptId);
  const config = stripeConfiguration();
  const attempt = await PaymentAttempt.findOne({ _id: attemptId, student: referenceId(actor), provider: 'Stripe' }).lean();
  if (!attempt) throw new ApiError(404, 'Stripe payment attempt not found.');
  if (attempt.status !== 'Pending') return { status: attempt.status, failureReason: attempt.failureReason };
  if (!attempt.gatewayOrderId) throw new ApiError(409, 'Stripe has not returned a checkout session for this attempt yet.');
  let checkout = await stripeProvider.retrieveCheckout(config, attempt.gatewayOrderId);
  if (checkout.payment_status === 'paid') return completeStripeCheckout(checkout);
  if (checkout.status === 'open') {
    try { checkout = await stripeProvider.expireCheckout(config, attempt.gatewayOrderId); }
    catch { checkout = await stripeProvider.retrieveCheckout(config, attempt.gatewayOrderId); }
    if (checkout.status === 'expired') checkout = await stripeProvider.retrieveCheckout(config, attempt.gatewayOrderId);
  }
  if (checkout.payment_status === 'paid') return completeStripeCheckout(checkout);
  const paymentIntent = typeof checkout.payment_intent === 'object' ? checkout.payment_intent : null;
  const decline = paymentIntent?.last_payment_error?.message || attempt.failureReason;
  return closeStripeCheckout(attempt.gatewayOrderId, {
    failureReason: decline || 'Stripe Checkout was cancelled by the student.', failed: Boolean(decline),
  });
}

export async function listMyExtraHoursSettlements(actor, options = {}) {
  requireActor(actor, extraHoursStudentRoles);
  const studentId = referenceId(actor);
  const requestFilter = { student: studentId, ...(options.includeDecisions === 'true' ? {} : { coordinatorDecision: 'Approved' }) };
  let requests = await ExtraHoursRequest.find(requestFilter)
    .select(publicRequestFields).populate('term', 'name academicYear season').sort({ updatedAt: -1, _id: -1 }).lean();
  const requestIds = requests.map(item => item._id);
  let [records, attempts, reversals] = await Promise.all([
    FinancialRecord.find({ student: studentId, request: { $in: requestIds } }).select('request amount recordType settlementOption status transactionReference deferredChargeReference linkedInstallmentTerm linkedInstallment paymentMethod confirmationDate createdAt').populate('linkedInstallment', 'reference outstandingCents label').sort({ createdAt: -1 }).lean(),
    PaymentAttempt.find({ student: studentId, request: { $in: requestIds } }).select('request attemptNumber provider status transactionReference failureReason attemptedAt').sort({ attemptedAt: -1 }).lean(),
    FinancialReversalRequest.find({ student: studentId, request: { $in: requestIds }, status: 'Pending' })
      .select('financialRecord status').lean(),
  ]);
  if (stripeConfigured()) {
    const pendingStripeAttempts = await PaymentAttempt.find({ student: studentId, request: { $in: requestIds }, provider: 'Stripe', status: 'Pending' })
      .select('status gatewayOrderId').lean();
    if (pendingStripeAttempts.length) {
      await Promise.all(pendingStripeAttempts.map(async attempt => {
        try { await reconcilePendingStripeAttempt(attempt); }
        catch (error) { console.warn('Stripe payment status reconciliation deferred:', error.message); }
      }));
      [requests, records, attempts] = await Promise.all([
        ExtraHoursRequest.find(requestFilter).select(publicRequestFields).populate('term', 'name academicYear season').sort({ updatedAt: -1, _id: -1 }).lean(),
        FinancialRecord.find({ student: studentId, request: { $in: requestIds } }).select('request amount recordType settlementOption status transactionReference deferredChargeReference linkedInstallmentTerm linkedInstallment paymentMethod confirmationDate createdAt').populate('linkedInstallment', 'reference outstandingCents label').sort({ createdAt: -1 }).lean(),
        PaymentAttempt.find({ student: studentId, request: { $in: requestIds } }).select('request attemptNumber provider status transactionReference failureReason attemptedAt').sort({ attemptedAt: -1 }).lean(),
      ]);
    }
  }
  return { stripeConfigured: stripeConfigured(), requests: requests.map(request => ({ ...safeRequest(request), term: request.term,
    records: records.filter(record => String(record.request) === String(request._id)).map(record => {
      const pending = reversals.find(row => referenceId(row.financialRecord) === referenceId(record));
      return { ...record, id: referenceId(record), pendingReversal: pending ? { id: referenceId(pending), status: pending.status } : null };
    }),
    attempts: attempts.filter(attempt => String(attempt.request) === String(request._id)).map(attempt => ({ ...attempt, id: referenceId(attempt) })),
  })) };
}

export async function chooseSettlement(actor, requestId, body) {
  requireActor(actor, extraHoursStudentRoles);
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
    const recordId = new mongoose.Types.ObjectId();
    const installment = await addDeferredCharge(request, recordId, term, session);
    await activateApprovedCourses(request, session);
    request.paymentChoice = 'Defer';
    request.settlementOption = 'Deferred Installment';
    request.settlementStatus = 'Deferred to Next Installment';
    request.nextInstallmentTerm = installment.label;
    request.nextInstallment = installment._id;
    await request.save({ session });
    const [record] = await FinancialRecord.create([{ _id: recordId, student: studentId, request: request._id, amount: request.totalCost,
      recordType: 'Deferred-Payment Confirmation', settlementOption: 'Deferred Installment', status: 'Deferred',
      deferredChargeReference: reference('DEF'), linkedInstallmentTerm: installment.label, linkedInstallment: installment._id, confirmationDate: new Date(), paymentMethod: 'Deferred to university installment' }], { session });
    await notifyStudent({ studentId, event: 'deferred', sourceId: record._id,
      message: `Your extra-hours charge of EGP ${request.totalCost.toFixed(2)} was deferred to ${installment.label}. This is an amount due, not a paid receipt.`, session });
    return safeRequest(request);
  });
}

async function settleWallet(studentId, requestId) {
  const result = await ExtraHoursRequest.db.transaction(async session => {
    const request = await ownedRequest(studentId, requestId, session);
    await noPendingGateway(request, session);
    if (request.paymentChoice !== 'Pay Now' || request.isHoursActivated || !['Awaiting Payment Choice', 'Failed'].includes(request.settlementStatus)) throw new ApiError(409, 'Choose Pay Now before paying this request.');
    const user = await User.findOne({ _id: studentId, role: { $in: extraHoursStudentRoles }, isActive: true }).select('walletBalance').session(session);
    if (!user) throw new ApiError(404, 'Student not found.');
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

export async function payMyRequest(actor, requestId, body) {
  requireActor(actor, extraHoursStudentRoles);
  if (body?.method === 'Wallet') return settleWallet(referenceId(actor), requestId);
  if (body?.method === 'Stripe') return startStripeCheckout(actor, requestId, false);
  throw new ApiError(400, 'Choose Wallet or Stripe.');
}

export async function retryMyPayment(actor, requestId, body) {
  requireActor(actor, extraHoursStudentRoles);
  if (body?.method === 'Stripe') return startStripeCheckout(actor, requestId, true);
  throw new ApiError(400, 'Choose Stripe to retry the payment.');
}

export async function getMyFinancialDocument(actor, recordId) {
  requireActor(actor, extraHoursStudentRoles);
  validateId(recordId);
  const record = await FinancialRecord.findOne({ _id: recordId, student: referenceId(actor), recordType: { $in: ['Payment Receipt', 'Deferred-Payment Confirmation'] } })
    .populate('request', 'totalRequestedHours').populate('student', 'fullName studentId').populate('linkedInstallment', 'reference outstandingCents label').lean();
  if (!record) throw new ApiError(404, 'Payment document not found.');
  const paid = record.recordType === 'Payment Receipt';
  if (record.status === 'Refunded' || record.status === 'Cancelled') throw new ApiError(409, 'This charge was reversed.');
  if (paid && (record.status !== 'Completed' || !record.transactionReference)) throw new ApiError(409, 'This payment receipt is incomplete.');
  if (!paid && (!record.linkedInstallmentTerm || !record.deferredChargeReference)) throw new ApiError(409, 'This deferred-payment confirmation is incomplete.');
  return { id: referenceId(record), documentType: record.recordType, paid,
    studentName: record.student?.fullName || 'Student', studentId: record.student?.studentId || null,
    amount: record.amount, paymentMethod: paid ? record.paymentMethod || record.settlementOption : null,
    transactionReference: paid ? record.transactionReference : null,
    installment: paid ? null : record.linkedInstallmentTerm,
    installmentId: !paid && record.linkedInstallment ? referenceId(record.linkedInstallment) : null,
    installmentReference: !paid ? record.linkedInstallment?.reference ?? null : null,
    installmentOutstandingAmount: !paid && record.linkedInstallment ? record.linkedInstallment.outstandingCents / 100 : null, deferredChargeReference: paid ? null : record.deferredChargeReference,
    confirmationDate: record.confirmationDate || record.createdAt, courseHours: record.request?.totalRequestedHours ?? null };
}
