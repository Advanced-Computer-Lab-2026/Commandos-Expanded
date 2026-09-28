/**
 * Req 6 — Workflow status computation.
 * Uses Schedule + SwapRequest only (Sprint 1 safe).
 */

const NORMAL_STATUS = {
  SCHEDULE_ASSIGNED: 'Schedule Assigned',
  SWAP_OPEN: 'Swap Request Open',
  SWAP_COMPLETED: 'Swap Completed',
  SWAP_WITHDRAWN: 'Swap Withdrawn',
  SWAP_EXPIRED: 'Swap Expired',
  NOT_STARTED: 'Not Started',
};

const ADVISING_STATUS = {
  NOT_STARTED: 'Not Started',
  DRAFT: 'Draft',
  READY_FOR_REVIEW: 'Ready for Student Review',
  CHANGE_PENDING: 'Change Request Pending',
  PENDING_APPROVAL: 'Pending Approval',
  AWAITING_PAYMENT: 'Awaiting Payment Choice',
  DEFERRED: 'Deferred to Next Installment',
  READY_TO_PROCESS: 'Ready to Process',
  PROCESSED: 'Processed',
  REOPENED: 'Reopened',
};

export async function computeWorkflowStatus(student) {
  const { Schedule, SwapRequest } = await import('../models/index.js');

  if (student.studentType === 'Normal') {
    const swap = await SwapRequest.findOne({ requester: student._id }).sort('-updatedAt');

    if (swap) {
      if (swap.status === 'Open') {
        return {
          status: NORMAL_STATUS.SWAP_OPEN,
          blockingStep: 'Swap completion',
          lastUpdate: swap.updatedAt,
        };
      }
      if (swap.status === 'Completed') {
        return { status: NORMAL_STATUS.SWAP_COMPLETED, blockingStep: '—', lastUpdate: swap.updatedAt };
      }
      if (swap.status === 'Withdrawn') {
        return { status: NORMAL_STATUS.SWAP_WITHDRAWN, blockingStep: '—', lastUpdate: swap.updatedAt };
      }
      if (swap.status === 'Expired') {
        return { status: NORMAL_STATUS.SWAP_EXPIRED, blockingStep: '—', lastUpdate: swap.updatedAt };
      }
    }

    const schedule = await Schedule.findOne({ student: student._id, isProcessed: true })
      .sort('-updatedAt');

    if (schedule) {
      return {
        status: NORMAL_STATUS.SCHEDULE_ASSIGNED,
        blockingStep: '—',
        lastUpdate: schedule.updatedAt,
      };
    }

    return {
      status: NORMAL_STATUS.NOT_STARTED,
      blockingStep: 'Awaiting group assignment',
      lastUpdate: student.updatedAt,
    };
  }

  // Advising Students
  const schedule = await Schedule.findOne({ student: student._id }).sort('-updatedAt');

  if (!schedule) {
    return {
      status: ADVISING_STATUS.NOT_STARTED,
      blockingStep: 'Awaiting advisor',
      lastUpdate: student.updatedAt,
    };
  }

  if (schedule.status === 'Processed') {
    return { status: ADVISING_STATUS.PROCESSED, blockingStep: '—', lastUpdate: schedule.updatedAt };
  }
  if (schedule.status === 'Reopened') {
    return {
      status: ADVISING_STATUS.REOPENED,
      blockingStep: 'Advisor editing',
      lastUpdate: schedule.updatedAt,
    };
  }
  if (schedule.status === 'Ready for Student Review') {
    return {
      status: ADVISING_STATUS.READY_FOR_REVIEW,
      blockingStep: 'Student review',
      lastUpdate: schedule.updatedAt,
    };
  }
  if (schedule.status === 'Ready to Process') {
    return {
      status: ADVISING_STATUS.READY_TO_PROCESS,
      blockingStep: 'Processing',
      lastUpdate: schedule.updatedAt,
    };
  }

  // Sprint 2 will extend this block with slot-change / extra-hours / removal checks.
  return {
    status: schedule.status || ADVISING_STATUS.DRAFT,
    blockingStep: 'Advisor building',
    lastUpdate: schedule.updatedAt,
  };
}

export { NORMAL_STATUS, ADVISING_STATUS };