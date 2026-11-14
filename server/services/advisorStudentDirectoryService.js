import { withStudentWorkflows, advisingStatuses } from './studentWorkflow.js';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { pagination, searchText, enumeration } from '../utils/adminValidation.js';
import { ApiError } from '../utils/ApiError.js';
import { studentsWithPendingRequest } from './pendingRequestFilterService.js';

const STUDENT_ROLES = ['Advising Student'];

function selections(value, label) {
  if (value === undefined || value === '') return [];
  const values = Array.isArray(value) ? value : [value];
  if (values.length > 100 || values.some(item => typeof item !== 'string' || !item)) throw new ApiError(400, `Invalid ${label}.`);
  return [...new Set(values)];
}

export async function listStudents(advisorId, query) {

  const { page, limit } = pagination(query);

  const filter = {
    role: { $in: STUDENT_ROLES }
  };

  // Req 50/52: Advisors can view all students, or filter by specific advisor
  const advisors = selections(query.advisorId, 'advisor');
  const advisorIds = advisors.filter(value => value !== 'all').map(value => {
    const rawId = value === 'me' ? advisorId : value;
    if (!mongoose.isValidObjectId(rawId)) throw new ApiError(400, 'Invalid advisor.');
    return new mongoose.Types.ObjectId(rawId);
  });
  if (advisorIds.length && !advisors.includes('all')) filter.assignedAdvisor = { $in: advisorIds };

  // Multi-filters
  const requestTypes = selections(query.pendingRequestType, 'pending request type');
  if (requestTypes.length) {
    const matches = await Promise.all(requestTypes.map(async value => ({ _id: { [value === 'None' ? '$nin' : '$in']: await studentsWithPendingRequest(value) } })));
    filter.$and = [{ $or: matches }];
  }
  for (const [field, allowed] of [['major', ['CS', 'DMET']], ['academicStanding', ['Good Academic Standing', 'Probation']]]) {
    const values = selections(query[field], field).map(value => enumeration(value, allowed, field));
    if (values.length) filter[field] = { $in: values };
  }
  const workflowStatuses = selections(query.workflowStatus, 'workflow status').map(value => enumeration(value, advisingStatuses, 'workflow status'));
  const semesters = selections(query.currentSemester, 'semester');
  if (semesters.some(value => !/^(?:[1-9]|10)$/.test(value))) throw new ApiError(400, 'Invalid semester.');
  if (semesters.length) filter.currentSemester = { $in: semesters.map(Number) };
  const reasons = selections(query.advisingReason, 'advising reason');
  if (reasons.length) filter.advisingReasons = { $in: reasons };

  // Search
  if (query.search) {
    const match = { $regex: searchText(query.search), $options: 'i' };
    if (!query.searchBy) {
      filter.$or = ['fullName', 'studentId', 'email'].map(field => ({ [field]: match }));
    } else {
      const searchField = query.searchBy === 'email' ? 'email' : query.searchBy === 'studentId' ? 'studentId' : 'fullName';
      filter[searchField] = match;
    }
  }


  const candidates = await
    User.find(filter)
      .select('_id fullName email studentId role major academicStanding workflowStatus currentSemester assignedAdvisor blockingStep updatedAt')
      .populate('assignedAdvisor', 'fullName email')
      .sort({ fullName: 1, _id: 1 })
      .lean();

  const filtered = (await withStudentWorkflows(candidates)).filter(student => !workflowStatuses.length || workflowStatuses.includes(student.workflowStatus));
  const total = filtered.length, items = filtered.slice((page - 1) * limit, page * limit);


  return { items, total, page, limit };
}
