import GraduationPlan from '../models/GraduationPlan.js';
import * as drafts from '../services/graduationPlanService.js';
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
    query = { status: { $in: ['Submitted', 'Accepted', 'Rejected'] } };
  } else if (user.role === 'Advisor') {
    // Advisor: only their submitted plans
    query = { status: 'Submitted', advisor: user._id };
  } else {
    // Administrator or others: no plans
    return res.status(403).json({ message: 'Only advisors and coordinators can view submitted plans.' });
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

export const getBuilderContext = asyncHandler(async (req, res) => {
  res.json(await drafts.getGraduationPlanContext(req.user, req.params.studentId));
});
export const listDrafts = asyncHandler(async (req, res) => {
  res.json(await drafts.listMyGraduationDrafts(req.user));
});
export const getDraft = asyncHandler(async (req, res) => {
  res.json(await drafts.getMyGraduationDraft(req.user, req.params.planId));
});
export const createDraft = asyncHandler(async (req, res) => {
  res.status(201).json(await drafts.createGraduationDraft(req.user, req.body));
});
export const updateDraft = asyncHandler(async (req, res) => {
  res.json(await drafts.updateGraduationDraft(req.user, req.params.planId, req.body));
});
export const deleteDraft = asyncHandler(async (req, res) => {
  await drafts.deleteGraduationDraft(req.user, req.params.planId, req.body);
  res.status(204).end();
});
export const submitPlan = asyncHandler(async (req, res) => {
  res.json(await drafts.submitGraduationPlan(req.user, req.params.planId, req.body));
});
export const getMyAcceptedPlans = asyncHandler(async (req, res) => {
  res.json(await drafts.getMyAcceptedGraduationPlans(req.user, req.query));
});
