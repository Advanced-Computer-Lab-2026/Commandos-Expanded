import * as service from '../services/scheduleValidationService.js';

export const getDraftValidation = async (req, res) =>
  res.json(await service.getDraftValidation(req.user, req.params.studentId));
export const validateDraftSchedule = async (req, res) =>
  res.json(await service.validateDraftSchedule(req.user, req.params.studentId, req.body));
