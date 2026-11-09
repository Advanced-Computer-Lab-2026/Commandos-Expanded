import * as service from '../services/scheduleLifecycleService.js';

export const getDraftSchedule = async (req, res) =>
  res.json(await service.getDraftSchedule(req.user, req.params.studentId));

// Reuse the mounted PUT /students/:studentId/draft endpoint so lifecycle
// actions remain reachable without changing the route or API modules.
export const saveDraftSchedule = async (req, res) => {
  const { action, ...input } = req.body || {};
  if (action === 'process') return res.json(await service.processSchedule(req.user, req.params.studentId, input));
  if (action === 'reopen') return res.json(await service.reopenSchedule(req.user, req.params.studentId, input));
  return res.json(await service.saveDraftSchedule(req.user, req.params.studentId, req.body));
};

export const processSchedule = async (req, res) =>
  res.json(await service.processSchedule(req.user, req.params.studentId, req.body));

export const reopenSchedule = async (req, res) =>
  res.json(await service.reopenSchedule(req.user, req.params.studentId, req.body));

export const markReadyForReview = async (req, res) =>
  res.json(await service.markReadyForReview(req.user, req.params.studentId, req.body));

export const removeCourseFromDraft = async (req, res) =>
  res.json(await service.removeCourseFromDraft(req.user, req.params.studentId, req.params.courseId, req.body));
