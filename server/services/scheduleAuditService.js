import ActivityLog from '../models/ActivityLog.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { enumeration, objectId, pagination, searchText } from '../utils/adminValidation.js';

const actions = ActivityLog.schema.path('action').enumValues;
const historyViews = {
  all: null,
  processing: ['Schedule Processed'],
  reopening: ['Schedule Reopened'],
};
const DAY_MS = 24 * 60 * 60 * 1000;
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

function dateBoundary(value, label, endOfDay = false) {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, `Invalid ${label}.`);
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, `Invalid ${label}.`);
  }
  if (endOfDay) date.setTime(date.getTime() + DAY_MS - 1);
  return date;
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

function buildFilter(query = {}) {
  const filter = {};
  const selectedView = query.historyView === undefined || query.historyView === ''
    ? 'all'
    : enumeration(query.historyView, Object.keys(historyViews), 'history view');
  const viewActions = historyViews[selectedView];
  const selectedAction = query.action !== undefined && query.action !== ''
    ? enumeration(query.action, actions, 'action')
    : null;

  if (selectedAction && viewActions && !viewActions.includes(selectedAction)) {
    filter.action = { $in: [] };
  } else if (selectedAction) {
    filter.action = selectedAction;
  } else if (viewActions) {
    filter.action = { $in: viewActions };
  }

  if (query.student !== undefined && query.student !== '') {
    filter.student = objectId(query.student);
  }

  const search = searchText(query.search);
  if (search) {
    filter.$or = ['studentId', 'staffFullName', 'staffEmail'].map(field => ({
      [field]: { $regex: search, $options: 'i' },
    }));
  }

  const startDate = dateBoundary(query.startDate, 'start date');
  const endDate = dateBoundary(query.endDate, 'end date', true);
  if (startDate && endDate && startDate > endDate) {
    throw new ApiError(400, 'Start date must be on or before end date.');
  }
  if (startDate || endDate) {
    filter.actionDate = {
      ...(startDate ? { $gte: startDate } : {}),
      ...(endDate ? { $lte: endDate } : {}),
    };
  }

  return filter;
}

async function scheduleHistoryFilter(query = {}) {
  const filter = buildFilter(query);
  if (query.student === undefined || query.student === '') {
    filter.student = { $in: await User.find({ role: 'Advising Student' }).distinct('_id') };
  }
  return filter;
}

async function selectedStudent(query = {}) {
  if (query.student === undefined || query.student === '') return null;
  const studentId = objectId(query.student);
  const student = await User.findOne({ _id: studentId, role: 'Advising Student' })
    .select('fullName studentId email')
    .lean();
  if (!student) throw new ApiError(404, 'Advising student not found.');
  return {
    id: String(student._id),
    fullName: student.fullName,
    studentId: student.studentId || null,
    email: student.email || null,
  };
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
  await selectedStudent(query);
  const records = await findScheduleAudit(await scheduleHistoryFilter(query));
  const header = CSV_COLUMNS.map(([name]) => csvCell(name)).join(',');
  const rows = records.map(record => CSV_COLUMNS
    .map(([, value]) => csvCell(value(record)))
    .join(','));
  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}

export async function listScheduleAudit(query = {}) {
  const { page, limit } = pagination(query);
  const student = await selectedStudent(query);
  const filter = await scheduleHistoryFilter(query);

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
    student,
    actions: [...actions],
  };
}
