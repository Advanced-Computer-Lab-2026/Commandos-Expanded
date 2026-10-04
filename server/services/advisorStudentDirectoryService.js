import mongoose from 'mongoose';
import User from '../models/User.js';
import { pagination, searchText, enumeration } from '../utils/adminValidation.js';
import { ApiError } from '../utils/ApiError.js';
import { studentsWithPendingRequest } from './pendingRequestFilterService.js';

const STUDENT_ROLES = ['Advising Student'];

export async function listStudents(advisorId, query) {
  console.log('--- Advisor Directory Fetch ---');
  console.log('Received advisorId:', advisorId);
  console.log('Received query:', JSON.stringify(query));

  const { page, limit } = pagination(query);

  const filter = {
    role: { $in: STUDENT_ROLES }
  };

  // Req 50/52: Advisors can view all students, or filter by specific advisor
  if (query.advisorId) {
    if (query.advisorId !== 'all') {
      const rawId = query.advisorId === 'me' ? advisorId : query.advisorId;
      if (!mongoose.isValidObjectId(rawId)) throw new ApiError(400, 'Invalid advisor.');
      // Explicitly cast to ObjectId to ensure type match in MongoDB
      filter.assignedAdvisor = new mongoose.Types.ObjectId(rawId);
    }
  }

  // Multi-filters
  if (query.pendingRequestType) filter._id = { $in: await studentsWithPendingRequest(query.pendingRequestType) };
  if (query.major) filter.major = enumeration(query.major, ['CS', 'DMET'], 'major');
  if (query.academicStanding) filter.academicStanding = enumeration(query.academicStanding, ['Good Academic Standing', 'Probation'], 'academicStanding');
  if (query.workflowStatus) filter.workflowStatus = enumeration(query.workflowStatus, ['Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened'], 'workflow status');
  if (query.currentSemester) filter.currentSemester = parseInt(query.currentSemester, 10);
  if (query.advisingReason) filter.advisingReasons = query.advisingReason;

  // Search
  if (query.search) {
    const searchField = query.searchBy === 'email' ? 'email' : query.searchBy === 'studentId' ? 'studentId' : 'fullName';
    filter[searchField] = { $regex: query.search, $options: 'i' };
  }

  console.log('Final MongoDB Filter:', JSON.stringify(filter, null, 2));

  const [items, total] = await Promise.all([
    User.find(filter)
      .select('_id fullName email studentId role major academicStanding workflowStatus currentSemester assignedAdvisor blockingStep updatedAt')
      .populate('assignedAdvisor', 'fullName email')
      .sort({ fullName: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  console.log('Results found:', items.length, 'out of', total);
  console.log('-----------------------------');

  return { items, total, page, limit };
}
