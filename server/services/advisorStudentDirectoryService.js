import mongoose from 'mongoose';
import User from '../models/User.js';
import { pagination, searchText, enumeration } from '../utils/adminValidation.js';

const STUDENT_ROLES = ['Normal Student', 'Advising Student'];

export async function listStudents(advisorId, query) {
  const { page, limit } = pagination(query);

  // Only students assigned to this advisor
  const filter = {
    assignedAdvisor: advisorId,
    role: { $in: STUDENT_ROLES }
  };

  // Multi-filters
  if (query.major) filter.major = enumeration(query.major, ['CS', 'DMET'], 'major');
  if (query.academicStanding) filter.academicStanding = enumeration(query.academicStanding, ['Good Academic Standing', 'Probation'], 'academicStanding');
  if (query.workflowStatus) filter.workflowStatus = query.workflowStatus;
  if (query.currentSemester) filter.currentSemester = parseInt(query.currentSemester, 10);

  // Search
  const search = searchText(query.search);
  if (search) {
    filter.$or = ['fullName', 'email', 'studentId'].map(field => ({
      [field]: { $regex: search, $options: 'i' }
    }));
  }

  const [items, total] = await Promise.all([
    User.find(filter)
      .select('_id fullName email studentId role major academicStanding workflowStatus currentSemester assignedAdvisor')
      .sort({ fullName: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  return { items, total, page, limit };
}
