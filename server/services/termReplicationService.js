import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Instructor from '../models/Instructors.js';
import { ApiError } from '../utils/ApiError.js';
import { objectId } from '../utils/adminValidation.js';

const SEASONS = AcademicTerm.schema.path('season').enumValues;
const ACADEMIC_YEAR_PATTERN = /^(\d{4})\/(\d{4})$/;
const termOrder = term => Number(term.academicYear.slice(0, 4)) * 3 + SEASONS.indexOf(term.season);

function validAcademicYear(value) {
  const match = ACADEMIC_YEAR_PATTERN.exec(value ?? '');
  return Boolean(match && Number(match[2]) === Number(match[1]) + 1);
}

export function validateReplicationRequest(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ApiError(400, 'A JSON object is required.');
  }

  const { sourceAcademicYear, sourceSeason, targetTermId } = data;
  const academicYear = typeof sourceAcademicYear === 'string' ? sourceAcademicYear.trim() : '';
  if (!validAcademicYear(academicYear)) throw new ApiError(400, 'Invalid source academic year.');
  if (typeof sourceSeason !== 'string' || !SEASONS.includes(sourceSeason)) {
    throw new ApiError(400, 'Invalid source season.');
  }
  const targetId = objectId(targetTermId);

  return {
    sourceAcademicYear: academicYear,
    sourceSeason,
    targetTermId: targetId,
  };
}

export async function getTermReplicationOptions() {
  const records = await AcademicTerm.find({})
    .select('name academicYear season termStartDate')
    .sort({ termStartDate: -1, _id: 1 })
    .lean();

  return { terms: records.filter(term => validAcademicYear(term.academicYear) && SEASONS.includes(term.season)) };
}

async function resolveTerms({ sourceAcademicYear, sourceSeason, targetTermId }) {
  const sourceTerms = await AcademicTerm.find({
    academicYear: sourceAcademicYear,
    season: sourceSeason,
  }).lean();

  if (!sourceTerms.length) {
    throw new ApiError(404, 'No academic term found for the given source academic year and season.');
  }
  if (sourceTerms.length > 1) {
    throw new ApiError(409, 'Multiple source academic terms match that year and season.');
  }

  const sourceTerm = sourceTerms[0];
  const targetTerm = await AcademicTerm.findById(targetTermId).lean();
  if (!targetTerm) throw new ApiError(404, 'Target academic term not found.');
  if (!validAcademicYear(targetTerm.academicYear) || !SEASONS.includes(targetTerm.season)) {
    throw new ApiError(409, 'Target academic term has invalid academic year or season data.');
  }
  if (String(sourceTerm._id) === String(targetTerm._id)) {
    throw new ApiError(400, 'Source and target terms must be different.');
  }
  if (termOrder(sourceTerm) >= termOrder(targetTerm)) throw new ApiError(400, 'The source term must be earlier than the target term.');

  return { sourceTerm, targetTerm };
}

function slotOverlaps(left, right) {
  return left.day === right.day &&
    left.startTime < right.endTime &&
    right.startTime < left.endTime;
}

function normalized(value) {
  return String(value ?? '').trim().toLowerCase();
}

function getSlotConflicts(slot, comparedSlots) {
  const conflicts = new Set();
  for (const other of comparedSlots) {
    if (!slotOverlaps(slot, other)) continue;
    if (slot.room && normalized(slot.room) === normalized(other.room)) conflicts.add('room');
    if (slot.instructor && normalized(slot.instructor) === normalized(other.instructor)) conflicts.add('instructor');
  }
  return [...conflicts];
}

function toDraftSlot(slot) {
  return {
    componentType: slot.componentType,
    major: slot.major,
    groupNumber: slot.groupNumber,
    tutorialNumber: slot.tutorialNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
    maxCapacity: slot.maxCapacity,
    assignedStudentCount: 0,
    remainingCapacity: slot.maxCapacity,
    instructor: slot.instructor ?? '',
  };
}

function createReplicationPlan(sourceOfferings, targetOfferings, coursesById) {
  const existingCourses = new Set(targetOfferings.map(offering => String(offering.course)));
  const comparisonSlots = targetOfferings.flatMap(offering => offering.slots ?? []);
  const plan = [];

  for (const sourceOffering of sourceOfferings) {
    const courseId = sourceOffering.course;
    const courseKey = String(courseId);
    const course = coursesById.get(courseKey) ?? null;
    if (existingCourses.has(courseKey)) {
      plan.push({
        sourceOffering,
        course,
        courseId,
        action: 'skipped',
        conflicts: [],
        message: 'Offering already exists in target term.',
      });
      continue;
    }

    const slots = (sourceOffering.slots ?? []).map(toDraftSlot);
    const conflicts = new Set();
    const plannedSlots = [];
    for (const slot of slots) {
      for (const conflict of getSlotConflicts(slot, [...comparisonSlots, ...plannedSlots])) {
        conflicts.add(conflict);
      }
      plannedSlots.push(slot);
    }

    const conflictList = [...conflicts];
    plan.push({
      sourceOffering,
      course,
      courseId,
      slots,
      action: conflictList.length ? 'conflicted' : 'copied',
      conflicts: conflictList,
      message: conflictList.length
        ? `Conflicting ${conflictList.join(' and ')} assignment(s); saved as an unpublished draft for review.`
        : 'Offering is ready to copy as an unpublished draft.',
    });

    existingCourses.add(courseKey);
    comparisonSlots.push(...slots);
  }

  return plan;
}

function summarizePlan(plan) {
  return {
    total: plan.length,
    copied: plan.filter(item => item.action === 'copied').length,
    skipped: plan.filter(item => item.action === 'skipped').length,
    conflicted: plan.filter(item => item.action === 'conflicted').length,
    results: plan.map(item => ({
      sourceId: item.sourceOffering._id,
      courseCode: item.course?.code ?? '',
      courseName: item.course?.name ?? '',
      action: item.action,
      status: item.action,
      conflicts: item.conflicts,
      message: item.message,
      reason: item.message,
    })),
  };
}

async function prepareReplication(request) {
  const validated = validateReplicationRequest(request);
  const { sourceTerm, targetTerm } = await resolveTerms(validated);
  const sourceOfferings = await CourseOffering.find({ term: sourceTerm._id })
    .sort({ _id: 1 })
    .lean();
  const courseIds = [...new Set(sourceOfferings.map(offering => String(offering.course)))];
  const instructorIds = [...new Set(sourceOfferings.flatMap(offering => (offering.assignedInstructors ?? []).map(String)))];
  const [courses, instructors] = await Promise.all([
    Course.find({ _id: { $in: courseIds } }).select('code name').lean(),
    Instructor.find({ _id: { $in: instructorIds } }).select('_id').lean(),
  ]);
  const coursesById = new Map(courses.map(course => [String(course._id), course]));
  const foundInstructorIds = new Set(instructors.map(instructor => String(instructor._id)));
  for (const offering of sourceOfferings) {
    if (!coursesById.has(String(offering.course))) {
      throw new ApiError(409, 'A source offering references a course that no longer exists.');
    }
    if ((offering.assignedInstructors ?? []).some(id => !foundInstructorIds.has(String(id)))) {
      throw new ApiError(409, 'A source offering references an instructor that no longer exists.');
    }
  }
  const targetOfferings = await CourseOffering.find({ term: targetTerm._id })
    .select('course slots')
    .lean();

  return {
    sourceTerm,
    targetTerm,
    plan: createReplicationPlan(sourceOfferings, targetOfferings, coursesById),
  };
}

export async function previewTermReplication(request) {
  const { sourceTerm, targetTerm, plan } = await prepareReplication(request);
  return {
    ...summarizePlan(plan),
    message: plan.length ? 'Replication preview is ready.' : 'No course offerings found in the source term.',
    sourceTerm: {
      _id: sourceTerm._id,
      name: sourceTerm.name,
      academicYear: sourceTerm.academicYear,
      season: sourceTerm.season,
    },
    targetTerm: {
      _id: targetTerm._id,
      name: targetTerm.name,
      academicYear: targetTerm.academicYear,
      season: targetTerm.season,
    },
  };
}

function isDuplicateKey(error) {
  return error?.code === 11000;
}

function makeOfferingPayload(item, targetTerm) {
  const { sourceOffering } = item;
  return {
    course: item.courseId,
    term: targetTerm._id,
    academicYear: targetTerm.academicYear,
    season: targetTerm.season,
    assignedInstructors: sourceOffering.assignedInstructors ?? [],
    eligibleMajorGroups: (sourceOffering.eligibleMajorGroups ?? []).map(group => ({
      major: group.major,
      semester: group.semester,
    })),
    isPublished: false,
    slots: item.slots,
  };
}

async function writeReplication(plan, targetTerm, session, insertedIds) {
  const results = [];
  let copied = 0;
  let skipped = 0;
  let conflicted = 0;

  for (const item of plan) {
    if (item.action === 'skipped') {
      skipped++;
      results.push({
        sourceId: item.sourceOffering._id,
        targetId: null,
        courseCode: item.course?.code ?? '',
        courseName: item.course?.name ?? '',
        action: 'skipped',
        status: 'skipped',
        conflicts: [],
        message: item.message,
        reason: item.message,
      });
      continue;
    }

    try {
      const offering = new CourseOffering(makeOfferingPayload(item, targetTerm));
      await offering.save(session ? { session } : undefined);
      insertedIds.push(offering._id);
      if (item.action === 'conflicted') conflicted++;
      else copied++;
      results.push({
        sourceId: item.sourceOffering._id,
        targetId: offering._id,
        courseCode: item.course?.code ?? '',
        courseName: item.course?.name ?? '',
        action: item.action,
        status: item.action,
        conflicts: item.conflicts,
        message: item.message,
        reason: item.message,
      });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      skipped++;
      results.push({
        sourceId: item.sourceOffering._id,
        targetId: null,
        courseCode: item.course?.code ?? '',
        courseName: item.course?.name ?? '',
        action: 'skipped',
        status: 'skipped',
        conflicts: [],
        message: 'Offering already exists in target term.',
        reason: 'Offering already exists in target term.',
      });
    }
  }

  const total = plan.length;
  return {
    message: total === 0
      ? 'No course offerings found in the source term.'
      : `Term replication completed. ${copied} copied, ${skipped} skipped, ${conflicted} conflicted.`,
    copied,
    skipped,
    conflicted,
    total,
    results,
    sourceTerm: undefined,
    targetTerm: undefined,
  };
}

function transactionsUnsupported(error) {
  return error?.code === 20 ||
    error?.codeName === 'IllegalOperation' ||
    /Transaction numbers are only allowed|does not support transactions/i.test(error?.message ?? '');
}

async function replicateWithCompensation(plan, targetTerm) {
  const insertedIds = [];
  try {
    return await writeReplication(plan, targetTerm, null, insertedIds);
  } catch (error) {
    if (insertedIds.length) {
      await CourseOffering.deleteMany({ _id: { $in: insertedIds } });
    }
    throw error;
  }
}

export async function replicateTerm(request) {
  const { sourceTerm, targetTerm, plan } = await prepareReplication(request);
  const insertedIds = [];
  const resultContext = { sourceTerm, targetTerm };
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  const supportsTransactions = Boolean(hello.setName || hello.msg === 'isdbgrid');

  let result;
  if (!supportsTransactions) {
    result = await replicateWithCompensation(plan, targetTerm);
  } else {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        insertedIds.length = 0;
        result = await writeReplication(plan, targetTerm, session, insertedIds);
      });
    } catch (error) {
      if (!transactionsUnsupported(error)) throw error;
      result = await replicateWithCompensation(plan, targetTerm);
    } finally {
      await session.endSession();
    }
  }

  return {
    ...result,
    sourceTerm: {
      _id: resultContext.sourceTerm._id,
      name: resultContext.sourceTerm.name,
      academicYear: resultContext.sourceTerm.academicYear,
      season: resultContext.sourceTerm.season,
    },
    targetTerm: {
      _id: resultContext.targetTerm._id,
      name: resultContext.targetTerm.name,
      academicYear: resultContext.targetTerm.academicYear,
      season: resultContext.targetTerm.season,
    },
  };
}
