import GraduationPlan from '../models/GraduationPlan.js';
import Course from '../models/Course.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { objectId } from '../utils/adminValidation.js';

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

function validateDecisionInput({ coordinator, planId, decision, note }) {
  if (coordinator?.role !== 'Coordinator') {
    throw new ApiError(403, 'Only coordinators can decide graduation plans.');
  }
  const validPlanId = objectId(planId);
  if (decision !== 'Accepted' && decision !== 'Rejected') {
    throw new ApiError(400, 'Decision must be Accepted or Rejected.');
  }
  if (typeof note !== 'string' || !note.trim()) {
    throw new ApiError(400, 'A coordinator response note is required.');
  }
  if (note.trim().length > 2000) {
    throw new ApiError(400, 'Coordinator response note must be 2000 characters or fewer.');
  }
  return { validPlanId, cleanNote: note.trim() };
}

export const decideGraduationPlan = async ({ coordinator, planId, decision, note }) => {
  const { validPlanId, cleanNote } = validateDecisionInput({ coordinator, planId, decision, note });
  const reviewedAt = new Date();
  const status = decision === 'Accepted' ? 'Accepted' : 'Private Draft';
  const plan = await GraduationPlan.findOneAndUpdate(
    { _id: validPlanId, status: 'Submitted' },
    {
      $set: {
        status,
        coordinatorNote: cleanNote,
        coordinatorDecision: decision,
        reviewedBy: coordinator._id,
        reviewedAt,
      },
      $push: {
        decisionHistory: {
          decision,
          note: cleanNote,
          reviewedBy: coordinator._id,
          reviewedAt,
        },
      },
    },
    { returnDocument: 'after', runValidators: true },
  )
    .populate('student', 'fullName email studentId')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName email');

  if (plan) return plan;

  const existing = await GraduationPlan.findById(validPlanId).select('status');
  if (!existing) throw new ApiError(404, 'Graduation plan not found.');
  throw new ApiError(409, 'Only a currently submitted graduation plan can be decided.');
};

function validateResubmission(termsPlan) {
  if (!Array.isArray(termsPlan)) {
    throw new ApiError(400, 'Updated plan terms are required.');
  }
  if (termsPlan.length === 0) {
    throw new ApiError(400, 'Add at least one planned term before resubmitting.');
  }

  return termsPlan.map((term, termIndex) => {
    if (!term || typeof term !== 'object' || Array.isArray(term)) {
      throw new ApiError(400, `Invalid plan term at position ${termIndex + 1}.`);
    }
    if (!['Winter', 'Spring', 'Summer'].includes(term.termSeason)) {
      throw new ApiError(400, `Invalid season in plan term ${termIndex + 1}.`);
    }
    if (typeof term.academicYear !== 'string' || !/^\d{4}\/\d{4}$/.test(term.academicYear)) {
      throw new ApiError(400, `Invalid academic year in plan term ${termIndex + 1}.`);
    }
    const [startYear, endYear] = term.academicYear.split('/').map(Number);
    if (endYear !== startYear + 1) {
      throw new ApiError(400, `Invalid academic year in plan term ${termIndex + 1}.`);
    }
    if (!Array.isArray(term.courses) || term.courses.length === 0 || typeof term.totalCreditHours !== 'number' ||
        !Number.isFinite(term.totalCreditHours) || term.totalCreditHours < 0) {
      throw new ApiError(400, `Add at least one course and a valid credit total in plan term ${termIndex + 1}.`);
    }

    return {
      termSeason: term.termSeason,
      academicYear: term.academicYear,
      courses: term.courses.map((course, courseIndex) => {
        if (!course || typeof course !== 'object' || Array.isArray(course)) {
          throw new ApiError(400, `Invalid course in plan term ${termIndex + 1}.`);
        }
        if (course.course != null) objectId(String(course.course));
        if (course.creditHours != null &&
            (typeof course.creditHours !== 'number' || !Number.isFinite(course.creditHours) || course.creditHours < 0)) {
          throw new ApiError(400, `Invalid course credits in plan term ${termIndex + 1}.`);
        }
        return {
          ...(course.course != null ? { course: course.course } : {}),
          ...(typeof course.courseCode === 'string' ? { courseCode: course.courseCode.trim() } : {}),
          ...(typeof course.creditHours === 'number' ? { creditHours: course.creditHours } : {}),
          isExitExam: course.isExitExam === true,
        };
      }),
      totalCreditHours: term.totalCreditHours,
    };
  });
}

export const resubmitGraduationPlan = async ({ advisor, planId, termsPlan }) => {
  if (advisor?.role !== 'Advisor') {
    throw new ApiError(403, 'Only the creating advisor can resubmit a graduation plan.');
  }
  const validPlanId = objectId(planId);
  const originalDraft = await GraduationPlan.findOne({
    _id: validPlanId,
    advisor: advisor._id,
    status: 'Private Draft',
  }).select('termsPlan');
  if (!originalDraft) {
    const existing = await GraduationPlan.findOne({ _id: validPlanId, advisor: advisor._id }).select('status');
    if (!existing) throw new ApiError(404, 'Graduation plan not found for this advisor.');
    throw new ApiError(409, 'Only your private draft plans can be resubmitted.');
  }

  const approvedExitExamCourses = new Set(
    originalDraft.termsPlan.flatMap(term => term.courses
      .filter(course => course.isExitExam && course.course)
      .map(course => String(course.course))),
  );
  const updatedTerms = validateResubmission(termsPlan);
  const requestedCourseIds = [...new Set(updatedTerms.flatMap(term => term.courses.map(course => String(course.course))))];
  const courses = await Course.find({ _id: { $in: requestedCourseIds }, isDeleted: { $ne: true } })
    .select('_id code creditHours')
    .lean();
  const coursesById = new Map(courses.map(course => [String(course._id), course]));
  for (const term of updatedTerms) {
    const seenCourses = new Set();
    for (const plannedCourse of term.courses) {
      const courseId = String(plannedCourse.course);
      const course = coursesById.get(courseId);
      if (!course) throw new ApiError(400, 'A selected course is no longer available.');
      if (seenCourses.has(courseId)) {
        throw new ApiError(400, 'A course cannot be listed more than once in the same term.');
      }
      seenCourses.add(courseId);
      plannedCourse.courseCode = course.code;
      plannedCourse.creditHours = course.creditHours;
      plannedCourse.isExitExam = approvedExitExamCourses.has(courseId);
    }
    term.totalCreditHours = term.courses.reduce((total, course) => total + course.creditHours, 0);
  }
  const plan = await GraduationPlan.findOneAndUpdate(
    { _id: validPlanId, advisor: advisor._id, status: 'Private Draft' },
    { $set: { termsPlan: updatedTerms, status: 'Submitted', submittedAt: new Date() } },
    { returnDocument: 'after', runValidators: true },
  )
    .populate('student', 'fullName email studentId')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName email');

  if (!plan) throw new ApiError(409, 'This draft changed before it could be resubmitted. Reload the plan and try again.');
  return plan;
};

export const getAdvisorResubmissionCourses = async () => Course.find({ isDeleted: { $ne: true } })
  .select('_id code name creditHours')
  .sort({ code: 1 })
  .lean();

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
    .populate('reviewedBy', 'fullName email')
    .sort({ submittedAt: -1 });

  return plans;
};