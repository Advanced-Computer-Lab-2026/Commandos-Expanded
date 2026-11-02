import GraduationPlan from '../models/GraduationPlan.js';
import User from '../models/User.js';
import asyncHandler from '../utils/asyncHandler.js';

// GET /api/graduation-plans/submitted
// Coordinator sees all submitted plans and their statuses (excluding Private Draft)
// Advisor sees only plans they submitted (status: 'Submitted')
export const getSubmittedPlans = asyncHandler(async (req, res) => {
  const user = req.user;

  // Coordinator sees all plans except Private Draft (status: Submitted, Accepted, Rejected)
  // Advisor sees only plans they submitted with status 'Submitted'
  let query;

  if (user.role === 'Coordinator') {
    // Coordinator: all plans except Private Draft
    query = { status: { $ne: 'Private Draft' } };
  } else if (user.role === 'Advisor') {
    // Advisor: only their submitted plans
    query = { status: 'Submitted', advisor: user._id };
  } else {
    // Administrator or others: no plans
    query = { status: 'Submitted' };
  }

  const plans = await GraduationPlan.find(query)
    .populate('student', 'fullName email studentId')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName email')
    .sort({ submittedAt: -1 });

  res.json({ success: true, count: plans.length, plans });
});

// GET /api/graduation-plans/my-submitted
// Advisor sees only plans they submitted (status: 'Submitted' or 'Private Draft')
export const getMySubmittedPlans = asyncHandler(async (req, res) => {
  const user = req.user;

  if (user.role !== 'Advisor') {
    return res.status(403).json({
      success: false,
      message: 'Only advisors can access their submitted plans',
    });
  }

  // Advisor: their submitted plans AND their private drafts
  const plans = await GraduationPlan.find({
    advisor: user._id,
    $or: [{ status: 'Submitted' }, { status: 'Private Draft' }],
  })
    .populate('student', 'fullName email studentId')
    .populate('advisor', 'fullName email')
    .sort({ submittedAt: -1 });

  res.json({ success: true, count: plans.length, plans });
});

export default { getSubmittedPlans, getMySubmittedPlans };