import asyncHandler from '../utils/asyncHandler.js';
import * as service from '../services/extraHoursWorkflowService.js';
import { requireActor } from '../utils/advisingRules.js';
import User from '../models/User.js';
import CourseOffering from '../models/CourseOffering.js';
import Course from '../models/Course.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import Schedule from '../models/Schedule.js';
import { registeredCourseState } from '../utils/extraHoursQuote.js';
import mongoose from 'mongoose';
import { academicResults } from '../utils/academicRecords.js';
import { normalizeOfferingCode as normalizeCode } from '../utils/offeringValidation.js';
import { isProbation } from '../services/bachelorProjectService.js';

/* GET /available-courses — Fetches eligible courses for extra hours request */
export const getAvailableCourses = asyncHandler(async (req, res) => {
  requireActor(req.user, ['Advisor', 'Coordinator', 'Administrator']);
  const { studentId, termId } = req.query;
  if (!studentId || !termId) {
    return res.status(400).json({ message: 'studentId and termId are required query parameters.' });
  }

  if (!mongoose.Types.ObjectId.isValid(studentId) || !mongoose.Types.ObjectId.isValid(termId)) {
    return res.status(400).json({ message: 'Invalid student or term ID format.' });
  }

  // 1. Fetch student context
  const student = await User.findById(studentId);
  if (!student) return res.status(404).json({ message: 'Student not found.' });
  if (req.user.role === 'Advisor' && String(student.assignedAdvisor || '') !== String(req.user._id)) {
    return res.status(403).json({ message: 'You can only request extra hours for an assigned student.' });
  }
  if (isProbation(student)) return res.status(400).json({ message: 'Probation students cannot receive extra credit hours.' });

  // 2. Fetch published offerings for the term
  const offerings = await CourseOffering.find({
    term: termId,
    isPublished: true,
  }).populate('course');

  // 3. Academic history determines eligibility and repeat pricing.
  const catalogue = await Course.find({}).lean();
  const registered = registeredCourseState(await Schedule.findOne({ student:studentId, term:termId }).lean(), catalogue);
  const byId = new Map(catalogue.map(course => [String(course._id), course]));
  const results = academicResults(student, catalogue);
  const passed = new Set(results.filter(row => row.outcome === 'Passed').map(row => normalizeCode(row.courseCode)));
  const prior = new Set(results.map(row => normalizeCode(row.courseCode)));
  const priorIds = new Set([...(student.failedCourses || []), ...(student.unattendedCourses || [])].map(String));
  const requests = await ExtraHoursRequest.find({ student: studentId, term: termId,
    coordinatorDecision: { $in: ['Pending', 'Approved'] }, settlementStatus: { $nin: ['Cancelled', 'Refunded'] } }).lean();
  const reserved = new Set(requests.flatMap(request => request.requestedCourses.map(row => String(row.course))));

  // 4. Filter by eligibility and registration
  const available = offerings.filter(offering => {
    if (!offering.course) return false;
    if (offering.course.isDeleted || passed.has(normalizeCode(offering.course.code))) return false;
    if (reserved.has(String(offering.course._id))) return false;
    if (registered.ids.has(String(offering.course._id)) || registered.codes.has(normalizeCode(offering.course.code))) return false;
    if (offering.course.faculty !== student.faculty || ![student.major, 'Both', 'None'].includes(offering.course.major)) return false;
    const prerequisites = [...(offering.course.prerequisiteCodes || []).map(normalizeCode),
      ...(offering.course.prerequisites || []).map(ref => normalizeCode(byId.get(String(ref))?.code))];
    if (!prerequisites.every(code => code && passed.has(code))) return false;

    // Check eligibleMajorGroups
    return offering.eligibleMajorGroups.some(group =>
      (group.major === 'Both' || group.major === student.major) &&
      (group.semester <= student.currentSemester)
    );
  }).map(offering => ({
    courseCode: offering.course.code,
    courseTitle: offering.course.name,
    creditHours: offering.course.creditHours,
    courseId: offering.course._id,
    isRepeated: prior.has(normalizeCode(offering.course.code)) || priorIds.has(String(offering.course._id)),
  }));

  res.json(available);
});

/* POST /requests — Req 83 */
export const createRequest = asyncHandler(async (req, res) => {
  requireActor(req.user, ['Advisor']);
  const request = await service.createRequest(req.user, req.body);
  res.status(201).json(request);
});

export const previewRequest = asyncHandler(async (req, res) => {
  res.json(await service.previewRequest(req.user, req.body));
});

/* GET /requests — Req 84, 85, 86 */
export const listRequests = asyncHandler(async (req, res) => {
  requireActor(req.user, ['Advising Student', 'Advisor', 'Coordinator', 'Administrator']);
  const requests = await service.listRequests(req.user, req.query);
  res.json(requests);
});

export const filterOptions = asyncHandler(async (req, res) => {
  res.json(await service.requestFilterOptions(req.user));
});

/* PATCH /requests/:id/decide — Req 87 */
export const decideRequest = asyncHandler(async (req, res) => {
  requireActor(req.user, ['Coordinator', 'Administrator']);
  const request = await service.decideRequest(req.user, req.params.id, req.body);
  res.json(request);
});

/* PATCH /requests/:id/withdraw — Req 96 */
export const withdrawRequest = asyncHandler(async (req, res) => {
  requireActor(req.user, ['Advisor']);
  const request = await service.withdrawRequest(req.user, req.params.id);
  res.json(request);
});

/* POST /requests/:id/settle — Req 88, 95 */
export const settleRequest = asyncHandler(async (req, res) => {
  requireActor(req.user, ['Advising Student']);
  const request = await service.settlePayment(req.user, req.params.id, req.body);
  res.json(request);
});

/* GET /requests/:id — Req 95 */
export const getRequestDetails = asyncHandler(async (req, res) => {
  requireActor(req.user, ['Advising Student', 'Advisor', 'Coordinator', 'Administrator']);
  res.json(await service.getRequestDetails(req.user, req.params.id));
});
