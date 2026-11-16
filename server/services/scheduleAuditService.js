import ActivityLog from '../models/ActivityLog.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { enumeration, pagination, searchText, objectId } from '../utils/adminValidation.js';

const actions = ActivityLog.schema.path('action').enumValues;
const CSV_COLUMNS = [
  ['Action', entry => entry.action],
  ['Description', descriptionFor],
  ['Student ID', entry => entry.studentId || entry.student?.studentId],
  ['Student Name', entry => entry.student?.fullName],
  ['Staff Name', entry => entry.staffFullName],
  ['Staff Email', entry => entry.staffEmail],
  ['Staff Role', entry => entry.staffRole],
  ['Schedule Version', entry => entry.scheduleVersion],
  ['Related Entity', () => 'Student'],
  ['Action Date (UTC)', entry => entry.actionDate?.toISOString()],
  ['Reopening Reason', entry => entry.reopeningReason],
];

function calendarDate(value, label) {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, `Invalid ${label}.`);
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, `Invalid ${label}.`);
  }
  return value;
}

function descriptionFor(entry) {
  if (typeof entry.metadata?.description === 'string' && entry.metadata.description.trim()) {
    return entry.metadata.description.trim();
  }
  if (entry.action === 'Schedule Reopened' && entry.reopeningReason) return entry.reopeningReason;
  if (entry.metadata?.newGroup) {
    return entry.metadata.previousGroup
      ? `Group changed from ${entry.metadata.previousGroup} to ${entry.metadata.newGroup}.`
      : `Assigned to group ${entry.metadata.newGroup}.`;
  }
  if (Number.isInteger(entry.scheduleVersion) && entry.scheduleVersion > 0) {
    return `Schedule version ${entry.scheduleVersion}.`;
  }
  return 'No additional details recorded.';
}

function presentEntry(entry) {
  return {
    id: String(entry._id),
    action: entry.action,
    description: descriptionFor(entry),
    scheduleVersion: entry.scheduleVersion,
    reopeningReason: entry.reopeningReason || null,
    user: {
      name: entry.staffFullName,
      email: entry.staffEmail,
      role: entry.staffRole,
    },
    relatedEntity: {
      type: 'Student',
      name: entry.student?.fullName || null,
      identifier: entry.studentId || entry.student?.studentId || null,
    },
    actionDate: entry.actionDate,
  };
}

async function buildFilter(query = {}) {
  const filter = {};

  if (query.historyType) enumeration(query.historyType, ['processing'], 'history type');
  if (query.studentId || query.historyType === 'processing') {
    const students = await User.find({ role: 'Advising Student', ...(query.studentId ? { _id: objectId(query.studentId) } : {}) }).select('_id').lean();
    if (query.studentId && !students.length) throw new ApiError(404, 'Advising student not found.');
    filter.student = { $in: students.map(s => s._id) };
  }
  if (query.historyType === 'processing') filter.action = { $in: ['Schedule Processed', 'Schedule Reopened'] };

  if (query.action !== undefined && query.action !== '') {
    filter.action = enumeration(query.action, actions, 'action');
    if (query.historyType === 'processing' && !['Schedule Processed','Schedule Reopened'].includes(query.action)) throw new ApiError(400, 'Choose a processing or reopening action.');
  }

  const search = searchText(query.search);
  if (search) {
    filter.$or = ['studentId', 'staffFullName', 'staffEmail'].map(field => ({
      [field]: { $regex: search, $options: 'i' },
    }));
  }

  const startDate = calendarDate(query.startDate, 'start date');
  const endDate = calendarDate(query.endDate, 'end date');
  if (startDate && endDate && startDate > endDate) {
    throw new ApiError(400, 'Start date must be on or before end date.');
  }
  if (startDate || endDate) {
    // Match the Cairo dates displayed in the table, as financial history does.
    // MongoDB's timezone conversion also handles 23/25-hour DST days.
    const day = { $dateToString: { date: '$actionDate', format: '%Y-%m-%d', timezone: 'Africa/Cairo' } };
    filter.$expr = { $and: [
      ...(startDate ? [{ $gte: [day, startDate] }] : []),
      ...(endDate ? [{ $lte: [day, endDate] }] : []),
    ] };
  }

  return filter;
}

function findScheduleAudit(filter) {
  return ActivityLog.find(filter)
    .sort({ actionDate: -1, _id: -1 })
    .populate('student', 'fullName studentId')
    .lean();
}

function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export async function exportScheduleAuditCsv(query = {}) {
  const records = await findScheduleAudit(await buildFilter(query));
  const header = CSV_COLUMNS.map(([name]) => csvCell(name)).join(',');
  const rows = records.map(record => CSV_COLUMNS
    .map(([, value]) => csvCell(value(record)))
    .join(','));
  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}

export async function listScheduleAudit(query = {}) {
  const { page, limit } = pagination(query);
  const filter = await buildFilter(query);

  const [records, total] = await Promise.all([
    findScheduleAudit(filter)
      .skip((page - 1) * limit)
      .limit(limit),
    ActivityLog.countDocuments(filter),
  ]);

  return {
    items: records.map(presentEntry),
    total,
    page,
    limit,
    actions: query.historyType === 'processing' ? ['Schedule Processed', 'Schedule Reopened'] : [...actions],
  };
}
