import asyncHandler from '../utils/asyncHandler.js';
import * as service from '../services/bachelorProjectService.js';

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

export const courseSelection = asyncHandler(async (req, res) => {
  res.json(await service.getDraftCourseSelection(req.user, req.params.studentId));
});
export const addCourses = asyncHandler(async (req, res) => {
  res.json(await service.addDraftCourses(req.user, req.params.studentId, req.body));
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
