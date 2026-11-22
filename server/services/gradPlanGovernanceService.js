import GraduationPlan from '../models/GraduationPlan.js';
import { notifyStudent } from './studentNotificationService.js';
import Course from '../models/Course.js';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import { ApiError } from '../utils/ApiError.js';
import { objectId } from '../utils/adminValidation.js';
import { submitGraduationPlan, validateGraduationPlan } from './graduationPlanService.js';

const submittedStatuses = ['Submitted', 'Accepted', 'Rejected'];
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const filterSelections = (value, label) => {
  if (value === undefined || value === '') return [];
  const values = Array.isArray(value) ? value : [value];
  if (values.length > 100 || values.some(item => typeof item !== 'string' || !item)) throw new ApiError(400, `Invalid ${label} filter.`);
  return [...new Set(values)];
};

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

  const statuses = filterSelections(filters.status, 'status');
  const advisorIds = filterSelections(filters.advisorId, 'advisor');
  if (statuses.some(value => !submittedStatuses.includes(value))) {
    throw new ApiError(400, 'Invalid status filter.');
  }
  if (filters.search !== undefined && (typeof filters.search !== 'string' || filters.search.length > 120)) {
    throw new ApiError(400, 'Invalid search query. Search must be 120 characters or fewer.');
  }
  for (const key of ['from', 'to', 'submittedDate']) {
    if (filters[key] !== undefined && (!(filters[key] instanceof Date) || Number.isNaN(filters[key].getTime()))) {
      throw new ApiError(400, `Invalid ${key} date filter.`);
    }
  }
  if (filters.from && filters.to && filters.from > filters.to) {
    throw new ApiError(400, 'The start date must be on or before the end date.');
  }

  const query = user.role === 'Coordinator'
    ? {}
    : { status: 'Submitted', advisor: user._id };

  if (user.role === 'Coordinator') {
    const visibleStatuses = statuses.length ? statuses : submittedStatuses;
    query.$and = [{ $or: [
      { status: { $in: visibleStatuses } },
      ...(visibleStatuses.includes('Rejected') ? [{ status: 'Private Draft', coordinatorDecision: 'Rejected', submittedAt: { $ne: null } }] : []),
    ] }];
    if (advisorIds.length) {
      advisorIds.forEach(value => objectId(value));
      const advisors = await User.find({ _id: { $in: advisorIds }, role: 'Advisor' }).select('_id');
      if (advisors.length !== advisorIds.length) throw new ApiError(400, 'A selected advisor does not exist.');
      query.advisor = { $in: advisors.map(advisor => advisor._id) };
    }

    if (filters.submittedDate) query.$expr = { $eq: [
      { $dateToString: { date: '$submittedAt', format: '%Y-%m-%d', timezone: 'Africa/Cairo' } },
      filters.submittedDate.toISOString().slice(0, 10),
    ] };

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

  if (user.role !== 'Coordinator') return plans;
  const visiblePlans = plans.map(plan => {
    const record = plan.toObject();
    if (record.status !== 'Private Draft') return record;
    const rejection = [...(record.decisionHistory || [])].reverse().find(item => item.decision === 'Rejected');
    // Show the rejected submission, never the advisor's subsequent private edits.
    return { ...record, status: 'Rejected', termsPlan: rejection?.termsPlan || [],
      submittedAt: rejection?.submittedAt || record.submittedAt,
      updatedAt: rejection?.reviewedAt || record.reviewedAt,
      returnedForCorrection: true, snapshotUnavailable: !rejection?.termsPlan };
  });
  // Resolve names only for the visible submission, including rejected snapshots.
  const courseIds = [...new Set(visiblePlans.flatMap(plan => (plan.termsPlan || []).flatMap(term =>
    (term.courses || []).map(item => item.course).filter(Boolean))).map(String))];
  const courses = courseIds.length ? await Course.find({ _id: { $in: courseIds } }).select('name').lean() : [];
  const names = new Map(courses.map(course => [String(course._id), course.name]));
  return visiblePlans.map(plan => {
    const record = typeof plan.toObject === 'function' ? plan.toObject() : plan;
    return { ...record, termsPlan: (record.termsPlan || []).map(term => ({ ...term,
      courses: (term.courses || []).map(item => ({ ...item, courseName: names.get(String(item.course)) || null })) })) };
  });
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
  return GraduationPlan.db.transaction(async session => {
    const submitted = await GraduationPlan.findById(validPlanId).session(session).lean();
    if (!submitted) throw new ApiError(404, 'Graduation plan not found.');
    if (submitted.status !== 'Submitted') throw new ApiError(409, 'Only a currently submitted graduation plan can be decided.');
    if (decision === 'Accepted') {
      // Serialize acceptance against transcript, offering, term and approval edits.
      // Every academic read below uses this same transaction snapshot.
      const student = await User.findById(submitted.student).select('faculty major').session(session).lean();
      if (!student) throw new ApiError(409, 'The student academic record is unavailable.');
      await User.updateOne({ _id: student._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
      const catalogueFilter = { faculty: student.faculty, major: { $in: [student.major, 'Both', 'None'] } };
      const courseIds = await Course.distinct('_id', catalogueFilter).session(session);
      await Course.updateMany({ _id: { $in: courseIds } }, { $inc: { __v: 1 } }, { session, timestamps: false });
      await CourseOffering.updateMany({ course: { $in: courseIds } }, { $inc: { __v: 1 } }, { session, timestamps: false });
      await AcademicTerm.updateMany({}, { $inc: { __v: 1 } }, { session, timestamps: false });
      for (const model of [Schedule, ExtraHoursRequest, ExitExamRequest]) await model.updateMany({ student: student._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
      const terms = submitted.termsPlan.map(term => ({ academicYear: term.academicYear, termSeason: term.termSeason,
        courses: term.courses.map(course => ({ course: String(course.course), isExitExam: course.isExitExam === true })) }));
      try {
        const checked = await validateGraduationPlan(coordinator, String(submitted.student), terms, true, false, { session });
        const snapshot = values => values.map(term => ({ academicYear: term.academicYear, termSeason: term.termSeason, totalCreditHours: term.totalCreditHours,
          courses: term.courses.map(course => ({ course: String(course.course), courseCode: course.courseCode, creditHours: course.creditHours, isExitExam: course.isExitExam === true })) }));
        if (JSON.stringify(snapshot(submitted.termsPlan)) !== JSON.stringify(snapshot(checked.termsPlan))) throw new ApiError(409, 'Course details or credit hours changed after submission.');
      }
      catch (error) {
        if (!(error instanceof ApiError)) throw error;
        throw new ApiError(409, `The submitted plan is no longer valid: ${error.message} Reject it for correction before accepting.`, error.details);
      }
    }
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
            submittedAt: submitted.submittedAt,
            termsPlan: submitted.termsPlan,
          },
        },
      },
      { returnDocument: 'after', runValidators: true, session },
    )
      .populate('student', 'fullName email studentId')
      .populate('advisor', 'fullName email')
      .populate('reviewedBy', 'fullName email');

    if (plan) {
      await notifyStudent({ studentId: plan.student._id, event: 'graduationPlan', sourceId: plan._id, revision: reviewedAt.toISOString(),
        message: `Your graduation plan was ${decision.toLowerCase()}. ${cleanNote}`, session });
      return plan;
    }

    const existing = await GraduationPlan.findById(validPlanId).select('status').session(session);
    if (!existing) throw new ApiError(404, 'Graduation plan not found.');
    throw new ApiError(409, 'Only a currently submitted graduation plan can be decided.');
  });
};

// Preserve the existing governance API, using the same complete-plan validator
// as Req 107 so correction/resubmission cannot bypass academic rules.
export const resubmitGraduationPlan = async ({ advisor, planId, termsPlan }) => {
  if (advisor?.role !== 'Advisor') throw new ApiError(403, 'Only the creating advisor can resubmit a graduation plan.');
  const validPlanId = objectId(planId);
  const draft = await GraduationPlan.findOne({ _id: validPlanId, advisor: advisor._id }).select('status updatedAt').lean();
  if (!draft) throw new ApiError(404, 'Graduation plan not found for this advisor.');
  if (draft.status !== 'Private Draft') throw new ApiError(409, 'Only a private draft can be resubmitted.');
  if (!Array.isArray(termsPlan)) throw new ApiError(400, 'Updated plan terms are required.');
  const normalized = termsPlan.map(term => ({ ...term, courses: Array.isArray(term?.courses)
    ? term.courses.map(course => ({ course: course?.course, isExitExam: course?.isExitExam === true })) : term?.courses }));
  const result = await submitGraduationPlan(advisor, String(validPlanId), {
    updatedAt: draft.updatedAt.toISOString(), termsPlan: normalized,
  });
  return result.plan;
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
    .populate('termsPlan.courses.course', 'code name creditHours')
    .sort({ submittedAt: -1 });

  return plans;
};
