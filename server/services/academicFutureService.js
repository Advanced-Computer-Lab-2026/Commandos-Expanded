import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import User from '../models/User.js';
import { academicResults, completedResults, validAcademicYear } from '../utils/academicRecords.js';
import { referenceId, requireActor } from '../utils/advisingRules.js';
import { ApiError } from '../utils/ApiError.js';
import { creditAllowance, isProbation } from '../utils/creditHourRules.js';
import { normalizeOfferingCode as courseKey } from '../utils/offeringValidation.js';
import { loadMySchedule } from './studentScheduleViewService.js';

const seasons = ['Winter', 'Spring', 'Summer'];
const planningTerms = 18;
const termKey = (academicYear, season) => `${academicYear}:${season}`;

function forecastTerms(current, configured, student, approvals) {
  const configuredByKey = new Map(configured.map(term => [termKey(term.academicYear, term.season), term]));
  configuredByKey.set(termKey(current.academicYear, current.season), current);
  const extraByTerm = new Map();
  for (const approval of approvals) {
    if (!Number.isFinite(approval.totalRequestedHours) || approval.totalRequestedHours <= 0) continue;
    const id = referenceId(approval.term);
    extraByTerm.set(id, (extraByTerm.get(id) || 0) + approval.totalRequestedHours);
  }

  const year = Number(current.academicYear.slice(0, 4));
  const start = seasons.indexOf(current.season);
  const recordedLimit = Number.isFinite(student.creditHourAllowance) && student.creditHourAllowance >= 0
    ? student.creditHourAllowance : 34;
  let semester = student.currentSemester || 1;
  return Array.from({ length: planningTerms }, (_, index) => {
    const offset = start + index;
    const termYear = year + Math.floor(offset / seasons.length);
    const season = seasons[offset % seasons.length];
    if (index > 0 && season !== 'Summer') semester++;
    const academicYear = `${termYear}/${termYear + 1}`;
    const key = termKey(academicYear, season);
    const configuredTerm = configuredByKey.get(key);
    const standard = creditAllowance({ ...student, currentSemester: semester });
    const base = index === 0 ? Math.min(standard, recordedLimit) : standard;
    const extra = extraByTerm.get(referenceId(configuredTerm)) || 0;
    return {
      key, season, academicYear, configuredId: referenceId(configuredTerm),
      endDate: configuredTerm?.termEndDate ?? null,
      creditLimit: Math.min(34, base + extra),
    };
  });
}

function matchesSeason(course, season) {
  return course.offeringSeason === season || course.offeringSeason === 'All'
    || (course.offeringSeason === 'Both' && season !== 'Summer');
}

function matchesMajor(offering, major) {
  const groups = offering.eligibleMajorGroups ?? [];
  if (!groups.length) return true;
  const majors = new Set(groups.map(group => group.major));
  return majors.has('Both') || (major ? majors.has(major) : majors.has('CS') && majors.has('DMET'));
}

export async function getAcademicFutureContext(actor) {
  requireActor(actor, ['Normal Student', 'Advising Student']);
  const [student, registration, configured] = await Promise.all([
    User.findById(actor._id)
      .select('faculty major currentSemester academicStanding gpa creditHourAllowance academicResults completedCourses')
      .populate('academicResults.course completedCourses.course', 'code').lean(),
    loadMySchedule(actor, false, true).catch(error => {
      if (error.status === 403) return null;
      throw error;
    }),
    AcademicTerm.find().select('isCurrent season academicYear termEndDate').sort({ termStartDate: -1, _id: -1 }).lean(),
  ]);
  if (!student) throw new ApiError(404, 'Student not found.');
  const current = configured.find(term => referenceId(term) === referenceId(registration?.term))
    ?? configured.find(term => term.isCurrent);
  if (!current || !validAcademicYear(current.academicYear) || !seasons.includes(current.season)) {
    throw new ApiError(409, 'The simulator needs a current academic term.');
  }

  const [catalogue, approvals] = await Promise.all([
    Course.find({ faculty: student.faculty ?? 'MET', isDeleted: { $ne: true },
      major: { $in: [student.major, 'Both', 'None'].filter(Boolean) } })
      .select('code name creditHours courseType recommendedSemester offeringSeason prerequisites prerequisiteCodes')
      .populate('prerequisites', 'code').sort({ code: 1 }).lean(),
    isProbation(student) ? [] : ExtraHoursRequest.find({ student: actor._id,
      coordinatorDecision: 'Approved', isHoursActivated: true,
      settlementStatus: { $in: ['Paid', 'Deferred to Next Installment'] } }).select('term totalRequestedHours').lean(),
  ]);
  const terms = forecastTerms(current, configured, student, approvals);
  const completed = completedResults(academicResults(student, catalogue));
  const passedKeys = new Set(completed.map(row => courseKey(row.courseCode)).filter(Boolean));
  const passedIds = new Set(completed.map(row => row.courseId).filter(Boolean));
  const offerings = await CourseOffering.find({ isPublished: true, course: { $in: catalogue.map(course => course._id) },
    term: { $in: terms.slice(1).map(term => term.configuredId).filter(Boolean) } })
    .select('course term eligibleMajorGroups').lean();
  const offeringsByTermAndCourse = new Map(offerings.map(offering => [
    `${referenceId(offering.term)}:${referenceId(offering.course)}`, offering,
  ]));

  const coursesByKey = new Map();
  for (const course of catalogue) {
    const key = courseKey(course.code);
    if (passedIds.has(referenceId(course))) passedKeys.add(key);
    if (passedKeys.has(key) || coursesByKey.has(key)) continue;
    coursesByKey.set(key, {
      key, code: course.code, name: course.name, creditHours: course.creditHours,
      required: course.courseType !== 'elective', recommendedSemester: course.recommendedSemester ?? null,
      prerequisiteKeys: [...new Set([...(course.prerequisiteCodes ?? []),
        ...(course.prerequisites ?? []).map(prerequisite => prerequisite?.code)].map(courseKey).filter(Boolean))],
      availableTerms: Object.fromEntries(terms.slice(1).flatMap(term => {
        const offering = offeringsByTermAndCourse.get(`${term.configuredId}:${referenceId(course)}`);
        if (offering) return matchesMajor(offering, student.major) ? [[term.key, 'Published']] : [];
        return matchesSeason(course, term.season) ? [[term.key, 'Projected']] : [];
      })),
      registered: false,
    });
  }

  for (const row of registration?.schedule?.selectedCourses ?? []) {
    const key = courseKey(row.courseCode || row.course?.code);
    if (!key || passedKeys.has(key) || passedIds.has(referenceId(row.course))) continue;
    const course = coursesByKey.get(key) ?? {
      key, code: row.courseCode || row.course.code, name: row.courseName || row.course?.name,
      required: false, recommendedSemester: null, prerequisiteKeys: [], availableTerms: {},
    };
    coursesByKey.set(key, { ...course, creditHours: course.creditHours ?? row.course?.creditHours ?? row.creditHours,
      registered: true, registeredCreditHours: row.creditHours ?? row.course?.creditHours ?? course.creditHours });
  }

  return {
    terms: terms.map(({ configuredId: _id, ...term }) => term),
    courses: [...coursesByKey.values()],
    passedKeys: [...passedKeys],
    graduationUnavailableReason: !student.major ? 'A declared major is needed to estimate graduation.'
      : !catalogue.some(course => course.courseType !== 'elective') ? 'No degree requirements were found in your course catalogue.' : null,
  };
}
