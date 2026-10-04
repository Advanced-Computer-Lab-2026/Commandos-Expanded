import mongoose from 'mongoose';
import User from '../models/User.js';
import { computeWorkflowStatus } from './workflowService.js';
import { ApiError } from '../utils/ApiError.js';

export async function listStudents(filters = {}) {
  // The frontend sends 'status' for workflow filtering, but we use 'workflowStatus' logic
  const { search, studentType, advisor, major, semester, standing, status, blockingStep, accountStatus } = filters;

  const query = {
    role: { $in: ['Normal Student', 'Advising Student'] }
  };

  // Req 7: Search by ID, Name, or Email (case-insensitive partial match)
  if (search) {
    const escapedSearch = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.$or = [
      { studentId: { $regex: escapedSearch, $options: 'i' } },
      { fullName: { $regex: escapedSearch, $options: 'i' } },
      { email: { $regex: escapedSearch, $options: 'i' } }
    ];
  }

  // Req 8: Filters
  if (studentType) {
    const types = {
      normal: 'Normal Student',
      'normal student': 'Normal Student',
      advising: 'Advising Student',
      'advising student': 'Advising Student',
    };
    const value = types[String(studentType).trim().toLowerCase()];
    if (!value) throw new ApiError(400, 'Invalid student type.');
    query.studentType = value;
  }
  if (advisor) {
    const value = String(advisor).trim();
    if (value.toLowerCase() === 'unassigned') {
      query.assignedAdvisor = null;
    } else if (mongoose.isValidObjectId(value)) {
      query.assignedAdvisor = value;
    } else {
      throw new ApiError(400, 'Invalid advisor.');
    }
  }
  if (major) {
    const value = String(major).trim().toUpperCase();
    if (!['CS', 'DMET'].includes(value)) throw new ApiError(400, 'Invalid major.');
    query.major = value;
  }
  if (semester) {
    const value = Number(semester);
    if (!Number.isInteger(value) || value < 1 || value > 10) {
      throw new ApiError(400, 'Invalid semester.');
    }
    query.currentSemester = value;
  }
  if (standing) {
    const values = {
      good: 'Good Academic Standing',
      'good academic standing': 'Good Academic Standing',
      probation: 'Probation',
    };
    const value = values[String(standing).trim().toLowerCase()];
    if (!value) throw new ApiError(400, 'Invalid academic standing.');
    query.academicStanding = value;
  }
  if (accountStatus) {
    const value = String(accountStatus).trim().toLowerCase();
    if (!['active', 'inactive'].includes(value)) {
      throw new ApiError(400, 'Invalid account status.');
    }
    query.isActive = value === 'active';
  }

  const students = await User.find(query)
    .select('fullName email studentId studentType major currentSemester academicStanding assignedAdvisor isActive')
    .populate('assignedAdvisor', 'fullName email')
    .lean();

  // Attach computed workflow status for each student
  const items = await Promise.all(students.map(async (student) => {
    const workflow = await computeWorkflowStatus(student._id);

    // Since workflowStatus and blockingStep are computed, we filter them after the DB query
    const matchesStatus = !status || workflow.status === status;
    const matchesBlocking = !blockingStep || workflow.blockingStep === blockingStep;

    if (!matchesStatus || !matchesBlocking) {
      return null;
    }

    return {
      ...student,
      workflowStatus: workflow.status,
      blockingStep: workflow.blockingStep,
      lastUpdate: workflow.lastUpdate
    };
  }));

  // Filter out students who didn't match the computed filters
  const filteredItems = items.filter(item => item !== null);

  // Return standardized response shape: { items, total }
  return {
    items: filteredItems,
    total: filteredItems.length
  };
}

export async function getStudentDetail(studentId) {
  const student = await User.findById(studentId).lean();
  if (!student) throw new ApiError(404, 'Student not found');

  const workflow = await computeWorkflowStatus(student._id);
  return {
    ...student,
    workflowStatus: workflow.status,
    blockingStep: workflow.blockingStep,
    lastUpdate: workflow.lastUpdate
  };
}
