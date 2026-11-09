import { ApiError } from '../utils/ApiError.js';
import User from '../models/User.js';
import { withStudentWorkflows } from './studentWorkflow.js';


export async function computeWorkflowStatus(studentId) {
  const student = await User.findById(studentId).lean();
  if (!student) throw new ApiError(404, 'Student not found.');
  const [workflow] = await withStudentWorkflows([student]);
  return { status: workflow.workflowStatus, blockingStep: workflow.blockingStep, lastUpdate: workflow.lastUpdate };
}
