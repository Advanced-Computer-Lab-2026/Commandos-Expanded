import asyncHandler from '../utils/asyncHandler.js';
import * as service from '../services/bachelorProjectService.js';
import { autoFillDraftSchedule } from '../services/autoFillScheduleService.js';

export const autoFill = asyncHandler(async (req, res) => {
  res.json(await autoFillDraftSchedule(req.user, req.params.studentId, req.body));
});

export const context = asyncHandler(async (req, res) => {
  res.json(await service.getBachelorProjectContext(req.user, req.params.studentId));
});
export const saveSeason = asyncHandler(async (req, res) => {
  res.json(await service.saveBachelorProjectSeason(req.user, req.params.studentId, req.body));
});
export const createDraft = asyncHandler(async (req, res) => {
  const result = await service.createOpenDraft(req.user, req.params.studentId, req.body);
  res.status(result.created ? 201 : 200).json(result);
});
export const addProject = asyncHandler(async (req, res) => {
  res.json(await service.addBachelorProjectToDraft(req.user, req.params.studentId, req.body));
});
export const removeProject = asyncHandler(async (req, res) => {
  res.json(await service.removeBachelorProjectFromDraft(req.user, req.params.studentId, req.body));
});

export const courseSelection = asyncHandler(async (req, res) => {
  res.json(await service.getDraftCourseSelection(req.user, req.params.studentId));
});
export const addCourses = asyncHandler(async (req, res) => {
  res.json(await service.addDraftCourses(req.user, req.params.studentId, req.body));
});
export const removeCourse = asyncHandler(async (req, res) => {
  res.json(await service.removeDraftCourse(req.user, req.params.studentId, req.params.courseId, req.body));
});

export const courseSlots = asyncHandler(async (req, res) => {
  res.json(await service.getDraftCourseSlots(req.user, req.params.studentId, req.params.courseId));
});
export const assignSlots = asyncHandler(async (req, res) => {
  res.json(await service.assignDraftSlots(req.user, req.params.studentId, req.body));
});
export const changeSlot = asyncHandler(async (req, res) => {
  res.json(await service.changeDraftSlot(req.user, req.params.studentId, req.params.slotId, req.body));
});
export const removeSlot = asyncHandler(async (req, res) => {
  res.json(await service.removeDraftSlot(req.user, req.params.studentId, req.params.slotId, req.body));
});

export const removalRequests = asyncHandler(async (req, res) => {
  res.json(await service.listMandatoryRemovalRequests(req.user));
});
export const requestRemoval = asyncHandler(async (req, res) => {
  res.status(201).json(await service.requestMandatoryRemoval(req.user, req.params.studentId, req.body));
});
export const reviewRemoval = asyncHandler(async (req, res) => {
  res.json(await service.reviewMandatoryRemoval(req.user, req.params.requestId, req.body));
});
