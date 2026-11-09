import * as service from '../services/scheduleLifecycleService.js';

export const markReadyForReview = async (req, res) =>
  res.json(await service.markReadyForReview(req.user, req.params.studentId, req.body));
