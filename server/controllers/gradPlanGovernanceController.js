import {
  getGraduationPlanAdvisors as loadGraduationPlanAdvisors,
  getMySubmittedPlans as loadMySubmittedPlans,
  getSubmittedPlans as loadSubmittedPlans,
  decideGraduationPlan as saveGraduationPlanDecision,
  getAdvisorResubmissionCourses as loadAdvisorResubmissionCourses,
  resubmitGraduationPlan as saveGraduationPlanResubmission,
} from '../services/gradPlanGovernanceService.js';
import { ApiError } from '../utils/ApiError.js';

const allowedStatuses = new Set(['Submitted', 'Accepted', 'Rejected']);
const filterKeys = ['status', 'advisorId', 'from', 'to', 'submittedDate', 'search'];

function queryValues(query, key) {
  const value = query[key];
  if (value === undefined || value === '') return [];
  const values = Array.isArray(value) ? value : [value];
  if (values.length > 100) throw new ApiError(400, `Invalid ${key} filter.`);
  return [...new Set(values.map(item => queryValue({ [key]: item }, key)).filter(Boolean))];
}

function queryValue(query, key) {
  const value = query[key];
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string') throw new ApiError(400, `Invalid ${key} filter.`);
  const trimmed = value.trim();
  return trimmed || undefined;
}

function parseDateFilter(value, key) {
  if (value === undefined) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, `Invalid ${key} date. Use YYYY-MM-DD.`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, `Invalid ${key} date. Use a valid calendar date.`);
  }
  return date;
}

function hasCoordinatorFilters(query) {
  return filterKeys.some((key) => query[key] !== undefined && query[key] !== '');
}

function parseCoordinatorFilters(query) {
  const status = queryValues(query, 'status');
  const advisorId = queryValues(query, 'advisorId');
  const search = queryValue(query, 'search');
  const from = parseDateFilter(queryValue(query, 'from'), 'from');
  const to = parseDateFilter(queryValue(query, 'to'), 'to');
  const submittedDate = parseDateFilter(queryValue(query, 'submittedDate'), 'submission');

  if (status.some(value => !allowedStatuses.has(value))) {
    throw new ApiError(400, 'Invalid status filter.');
  }
  if (advisorId.some(value => !/^[a-f\d]{24}$/i.test(value))) {
    throw new ApiError(400, 'Invalid advisor filter.');
  }
  if (search && search.length > 120) {
    throw new ApiError(400, 'Search must be 120 characters or fewer.');
  }
  if (from && to && from > to) {
    throw new ApiError(400, 'The start date must be on or before the end date.');
  }

  return { status, advisorId, from, to, submittedDate, search };
}

/**
 * Controller for graduation plan governance operations (Req 110)
 * Enforces permissions using the authenticated user's actual ID and role
 */

/**
 * GET /api/grad-plan-governance/submitted
 * Coordinator sees all submitted plans and their statuses (Submitted, Accepted, Rejected)
 * Advisor sees only plans they submitted (status: 'Submitted')
 * Never sees Private Draft plans
 */
export const getSubmittedPlans = async (req, res) => {
  let filters = {};
  if (req.user.role === 'Coordinator') {
    filters = parseCoordinatorFilters(req.query);
  } else if (hasCoordinatorFilters(req.query)) {
    throw new ApiError(403, 'Only coordinators can filter submitted graduation plans.');
  }
  const plans = await loadSubmittedPlans(req.user, filters);
  res.json({ success: true, count: plans.length, plans });
};

export const getGraduationPlanAdvisors = async (req, res) => {
  const advisors = await loadGraduationPlanAdvisors();
  res.json({ success: true, count: advisors.length, advisors });
};

/**
 * GET /api/grad-plan-governance/my-submitted
 * Advisor sees their submitted plans (including reviewed statuses) and private drafts
 * Coordinator/administrator access denied
 */
export const getMySubmittedPlans = async (req, res) => {
  const plans = await loadMySubmittedPlans(req.user._id);
  res.json({ success: true, count: plans.length, plans });
};

export const decideGraduationPlan = async (req, res) => {
  const { decision, note } = req.body ?? {};
  const plan = await saveGraduationPlanDecision({
    coordinator: req.user,
    planId: req.params.planId,
    decision,
    note,
  });
  res.json({ success: true, plan });
};

export const resubmitGraduationPlan = async (req, res) => {
  const plan = await saveGraduationPlanResubmission({
    advisor: req.user,
    planId: req.params.planId,
    termsPlan: req.body?.termsPlan,
  });
  res.json({ success: true, plan });
};

export const getAdvisorResubmissionCourses = async (_req, res) => {
  const courses = await loadAdvisorResubmissionCourses();
  res.json({ success: true, count: courses.length, courses });
};

export default {
  getGraduationPlanAdvisors,
  getSubmittedPlans,
  getMySubmittedPlans,
  decideGraduationPlan,
  resubmitGraduationPlan,
  getAdvisorResubmissionCourses,
};
