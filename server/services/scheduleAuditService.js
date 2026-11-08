import ActivityLog from '../models/ActivityLog.js';
import { ApiError } from '../utils/ApiError.js';
import { enumeration, pagination } from '../utils/adminValidation.js';

const actions = ActivityLog.schema.path('action').enumValues;
const DAY_MS = 24 * 60 * 60 * 1000;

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

export async function listScheduleAudit(query = {}) {
  const { page, limit } = pagination(query);
  const filter = {};

  if (query.action !== undefined && query.action !== '') {
    filter.action = enumeration(query.action, actions, 'action');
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

  const [records, total] = await Promise.all([
    ActivityLog.find(filter)
      .sort({ actionDate: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('student', 'fullName studentId')
      .lean(),
    ActivityLog.countDocuments(filter),
  ]);

  return {
    items: records.map(presentEntry),
    total,
    page,
    limit,
    actions: [...actions],
  };
}
