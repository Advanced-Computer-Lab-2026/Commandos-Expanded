import GraduationPlan from '../models/GraduationPlan.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

const submittedStatuses = ['Submitted', 'Accepted', 'Rejected'];
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Service for graduation plan governance operations (Req 110)
 * Role-based filtering using the authenticated user's actual ID and role
 */

/**
 * Coordinators see all submitted plans and advisors see only their own submitted plans.
 */
export const getSubmittedPlans = async (user, filters = {}) => {
  if (!['Coordinator', 'Advisor'].includes(user.role)) {
    throw new ApiError(403, 'You do not have access to submitted graduation plans.');
  }

  if (filters.status && !submittedStatuses.includes(filters.status)) {
    throw new ApiError(400, 'Invalid status filter.');
  }
  if (filters.search !== undefined && (typeof filters.search !== 'string' || filters.search.length > 120)) {
    throw new ApiError(400, 'Invalid search query. Search must be 120 characters or fewer.');
  }
  for (const key of ['from', 'to']) {
    if (filters[key] !== undefined && (!(filters[key] instanceof Date) || Number.isNaN(filters[key].getTime()))) {
      throw new ApiError(400, `Invalid ${key} date filter.`);
    }
  }
  if (filters.from && filters.to && filters.from > filters.to) {
    throw new ApiError(400, 'The start date must be on or before the end date.');
  }

  const query = user.role === 'Coordinator'
    ? { status: { $in: submittedStatuses } }
    : { status: 'Submitted', advisor: user._id };

  if (user.role === 'Coordinator') {
    if (filters.status) query.status = filters.status;
    if (filters.advisorId) {
      const advisor = await User.findOne({ _id: filters.advisorId, role: 'Advisor' }).select('_id');
      if (!advisor) throw new ApiError(400, 'The selected advisor does not exist.');
      query.advisor = advisor._id;
    }

    if (filters.from || filters.to) {
      query.submittedAt = {};
      if (filters.from) query.submittedAt.$gte = filters.from;
      if (filters.to) {
        const endExclusive = new Date(filters.to);
        endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
        query.submittedAt.$lt = endExclusive;
      }
    }

    if (filters.search?.trim()) {
      const searchPattern = new RegExp(escapeRegex(filters.search.trim()), 'i');
      const [students, advisors] = await Promise.all([
        User.find({ studentId: searchPattern }).select('_id').lean(),
        User.find({
          role: 'Advisor',
          $or: [{ fullName: searchPattern }, { email: searchPattern }],
        }).select('_id').lean(),
      ]);

      query.$or = [
        { student: { $in: students.map((student) => student._id) } },
        { advisor: { $in: advisors.map((advisor) => advisor._id) } },
      ];
    }
  }

  const plans = await GraduationPlan.find(query)
    .populate('student', 'fullName email studentId')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName email')
    .sort({ submittedAt: -1 });

  return plans;
};

export const getGraduationPlanAdvisors = async () => User.find({ role: 'Advisor' })
  .select('_id fullName email')
  .sort({ fullName: 1 });

/**
 * Get advisor's own graduation plans (Advisor view)
 * - Advisor sees their submitted plans and private drafts
 * - Never sees another Advisor's plans
 * - Sorts by submission date (newest first)
 */
export const getMySubmittedPlans = async (advisorId) => {
  const query = {
    advisor: advisorId,
    $or: [
      { status: { $in: submittedStatuses } },
      { status: 'Private Draft' },
    ],
  };

  const plans = await GraduationPlan.find(query)
    .populate('student', 'fullName email studentId')
    .populate('advisor', 'fullName email')
    .sort({ submittedAt: -1 });

  return plans;
};