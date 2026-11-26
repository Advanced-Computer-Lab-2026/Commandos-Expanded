import mongoose from 'mongoose';
import FinancialRecord from '../models/FinancialRecord.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { referenceId, requireActor, validateId } from '../utils/advisingRules.js';
import { staffFinancialRoles, financialReversalAvailability } from './extraHoursReversalService.js';

const { ObjectId } = mongoose.Types;
const dateValue = { $ifNull: ['$confirmationDate', '$createdAt'] };
const recordFields = 'student request amount recordType settlementOption status transactionReference deferredChargeReference linkedInstallmentTerm linkedInstallment paymentMethod confirmationDate createdAt reversalReason reversedBy reversedAt';

function field(value, max, name) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max) throw new ApiError(400, `Invalid ${name}.`);
  return value.trim();
}

function dateFilter(value, name) {
  const day = field(value, 10, name);
  if (!day) return '';
  const date = new Date(day + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(+date) || !date.toISOString().startsWith(day + 'T')) {
    throw new ApiError(400, `Invalid ${name}. Use YYYY-MM-DD.`);
  }
  return day;
}

async function recordFilter(query) {
  const filter = {};
  for (const key of ['settlementOption', 'status']) {
    if (query[key] === undefined || query[key] === '') continue;
    const values = (Array.isArray(query[key]) ? query[key] : [query[key]]).map(value => field(value, 60, key));
    if (values.length > 20 || values.some(value => !FinancialRecord.schema.path(key).enumValues.includes(value))) throw new ApiError(400, `Invalid ${key}.`);
    if (values.length) filter[key] = { $in: [...new Set(values)] };
  }

  const start = dateFilter(query.startDate, 'start date');
  const end = dateFilter(query.endDate, 'end date');
  const selectedDate = dateFilter(query.date, 'date');
  if (start && end && start > end) throw new ApiError(400, 'Start date must be on or before end date.');
  if (selectedDate || start || end) {
    const day = { $dateToString: { date: dateValue, format: '%Y-%m-%d', timezone: 'Africa/Cairo' } };
    filter.$expr = selectedDate ? { $eq: [day, selectedDate] }
      : { $and: [...(start ? [{ $gte: [day, start] }] : []), ...(end ? [{ $lte: [day, end] }] : [])] };
  }

  const search = field(query.search, 120, 'search');
  if (search) {
    const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const students = await User.distinct('_id', { studentId: pattern });
    filter.$or = [
      { student: { $in: students } }, { transactionReference: pattern }, { deferredChargeReference: pattern },
      { $expr: { $regexMatch: { input: { $convert: { input: '$request', to: 'string', onError: '', onNull: '' } }, regex: pattern.source, options: 'i' } } },
      ...(/^[a-f\d]{24}$/i.test(search) ? [{ student: new ObjectId(search) }] : []),
    ];
  }
  return filter;
}

function summary(record) {
  return {
    id: referenceId(record),
    student: record.student ? { name: record.student.fullName, studentId: record.student.studentId ?? null } : null,
    requestId: referenceId(record.request),
    amount: record.amount,
    recordType: record.recordType,
    settlementOption: record.settlementOption,
    status: record.status,
    transactionReference: record.transactionReference ?? null,
    deferredChargeReference: record.deferredChargeReference ?? null,
    date: record.confirmationDate ?? record.createdAt ?? null,
  };
}

async function matchedRecords(filter, paging = []) {
  const records = await FinancialRecord.aggregate([
    { $match: filter }, { $set: { recordDate: dateValue } }, { $sort: { recordDate: -1, _id: -1 } },
    ...paging, { $project: Object.fromEntries(recordFields.split(' ').map(key => [key, 1])) },
  ]);
  await FinancialRecord.populate(records, { path: 'student', select: 'fullName studentId' });
  return records.map(summary);
}

export async function listStaffFinancialRecords(actor, query = {}) {
  requireActor(actor, staffFinancialRoles);
  const page = Number(field(query.page, 6, 'page') || 1);
  if (!Number.isInteger(page) || page < 1) throw new ApiError(400, 'Invalid page.');
  const limit = 20;
  const filter = await recordFilter(query);
  const [items, total] = await Promise.all([
    matchedRecords(filter, [{ $skip: (page - 1) * limit }, { $limit: limit }]),
    FinancialRecord.countDocuments(filter),
  ]);
  return { items, total, page, limit };
}

export async function getStaffFinancialRecord(actor, id) {
  requireActor(actor, staffFinancialRoles);
  const record = await FinancialRecord.findById(validateId(id)).select(recordFields)
    .populate('student', 'fullName studentId')
    .populate('reversedBy', 'fullName')
    .populate('linkedInstallment', 'reference outstandingCents label')
    .populate({ path: 'request', select: 'term requestedCourses totalRequestedHours settlementStatus isHoursActivated',
      populate: { path: 'term', select: 'name academicYear' } }).lean();
  if (!record) throw new ApiError(404, 'Financial record not found.');
  return {
    ...summary(record),
    linkedInstallmentTerm: record.linkedInstallmentTerm ?? null,
    linkedInstallment: record.linkedInstallment ?? null,
    paymentMethod: record.paymentMethod ?? null,
    request: record.request ? {
      term: record.request.term ? { name: record.request.term.name, academicYear: record.request.term.academicYear } : null,
      hours: record.request.totalRequestedHours,
      status: record.request.settlementStatus,
      courses: (record.request.requestedCourses || []).map(({ courseCode, courseName, creditHours, extraCreditHours, subtotal }) =>
        ({ courseCode, courseName, creditHours, extraCreditHours, subtotal })),
    } : null,
    reversal: record.reversedAt ? {
      date: record.reversedAt, by: record.reversedBy?.fullName ?? null, reason: record.reversalReason ?? null,
    } : null,
    reversalAvailability: await financialReversalAvailability(record),
  };
}

const columns = [
  ['Student ID', r => r.student?.studentId], ['Student', r => r.student?.name], ['Request ID', r => r.requestId],
  ['Record ID', r => r.id], ['Amount (EGP)', r => r.amount], ['Settlement option', r => r.settlementOption],
  ['Transaction reference', r => r.transactionReference], ['Deferred charge reference', r => r.deferredChargeReference],
  ['Date (UTC)', r => r.date?.toISOString()], ['Status', r => r.status], ['Record type', r => r.recordType],
];

function csvCell(value) {
  let cell = String(value ?? '');
  if (/^[\t\r\n ]*[=+@-]|^[\t\r\n]/.test(cell)) cell = "'" + cell;
  return '"' + cell.replaceAll('"', '""') + '"';
}

export async function exportStaffFinancialRecords(actor, query = {}) {
  requireActor(actor, staffFinancialRoles);
  const records = await matchedRecords(await recordFilter(query));
  return '\uFEFF' + [
    columns.map(([name]) => csvCell(name)).join(','),
    ...records.map(record => columns.map(([, read]) => csvCell(read(record))).join(',')),
  ].join('\r\n') + '\r\n';
}
