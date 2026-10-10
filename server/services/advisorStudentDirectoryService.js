import { withStudentWorkflows, advisingStatuses } from './studentWorkflow.js';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { pagination, searchText, enumeration } from '../utils/adminValidation.js';
import { ApiError } from '../utils/ApiError.js';
import { studentsWithPendingRequest } from './pendingRequestFilterService.js';

const STUDENT_ROLES = ['Advising Student'];

export async function listStudents(advisorId, query) {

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
  if (query.pendingRequestType) {
    const studentIds = await studentsWithPendingRequest(query.pendingRequestType);
    filter._id = query.pendingRequestType === 'None' ? { $nin: studentIds } : { $in: studentIds };
  }
  if (query.major) filter.major = enumeration(query.major, ['CS', 'DMET'], 'major');
  if (query.academicStanding) filter.academicStanding = enumeration(query.academicStanding, ['Good Academic Standing', 'Probation'], 'academicStanding');
  const workflowStatus = query.workflowStatus ? enumeration(query.workflowStatus, advisingStatuses, 'workflow status') : '';
  if (query.currentSemester) filter.currentSemester = parseInt(query.currentSemester, 10);
  if (query.advisingReason) filter.advisingReasons = query.advisingReason;

  // Search
  if (query.search) {
    const searchField = query.searchBy === 'email' ? 'email' : query.searchBy === 'studentId' ? 'studentId' : 'fullName';
    filter[searchField] = { $regex: searchText(query.search), $options: 'i' };
  }


  const candidates = await
    User.find(filter)
      .select('_id fullName email studentId role major academicStanding workflowStatus currentSemester assignedAdvisor blockingStep updatedAt')
      .populate('assignedAdvisor', 'fullName email')
      .sort({ fullName: 1, _id: 1 })
      .lean();

  const filtered = (await withStudentWorkflows(candidates)).filter(student => !workflowStatus || student.workflowStatus === workflowStatus);
  const total = filtered.length, items = filtered.slice((page - 1) * limit, page * limit);


  return { items, total, page, limit };
}
