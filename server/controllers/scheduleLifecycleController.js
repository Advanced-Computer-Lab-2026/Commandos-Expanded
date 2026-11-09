import * as service from '../services/scheduleLifecycleService.js';

export const getDraftSchedule = async (req, res) =>
  res.json(await service.getDraftSchedule(req.user, req.params.studentId));

export const saveDraftSchedule = async (req, res) =>
  res.json(await service.saveDraftSchedule(req.user, req.params.studentId, req.body));

export const removeCourseFromDraft = async (req, res) =>
  res.json(await service.removeCourseFromDraft(req.user, req.params.studentId, req.params.courseId, req.body));
