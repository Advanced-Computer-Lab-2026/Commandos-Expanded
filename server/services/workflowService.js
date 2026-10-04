import { ApiError } from '../utils/ApiError.js';
import Schedule from '../models/Schedule.js';
import SwapRequest from '../models/SwapRequest.js';

/**
 * Computes the current workflow status for a student.
 * Logic:
 * - If there is a pending SwapRequest, status is 'Advising' and the blocking step is the swap request.
 * - If there is no valid schedule for the current term, status is 'Advising' and the blocking step is 'Schedule Creation'.
 * - Otherwise, status is 'Normal'.
 */
export async function computeWorkflowStatus(studentId) {
  const studentIdStr = studentId.toString();

  // Fetch the most recent swap request and current schedule
  const [latestSwap, currentSchedule] = await Promise.all([
    SwapRequest.findOne({ student: studentIdStr }).sort({ createdAt: -1 }).lean(),
    Schedule.findOne({ student: studentIdStr }).sort({ termStartDate: -1 }).lean()
  ]);

  // 1. Check for pending swap requests (Blocking Step: Swap Approval)
  if (latestSwap && latestSwap.status === 'pending') {
    return {
      status: 'Advising',
      blockingStep: 'Swap Approval',
      lastUpdate: latestSwap.updatedAt || latestSwap.createdAt
    };
  }

  // 2. Check if the student has a current schedule (Blocking Step: Course Selection)
  if (!currentSchedule) {
    return {
      status: 'Advising',
      blockingStep: 'Schedule Creation',
      lastUpdate: new Date()
    };
  }

  // 3. Normal status
  return {
    status: 'Normal',
    blockingStep: null,
    lastUpdate: currentSchedule.updatedAt || currentSchedule.createdAt
  };
}
