import asyncHandler from '../utils/asyncHandler.js';
import * as exams from '../services/exitExamService.js';

export const context = asyncHandler(async (req, res) => {
  res.json(await exams.getRequestContext(req.user, req.params.studentId));
});
export const create = asyncHandler(async (req, res) => {
  res.status(201).json(await exams.createExitExamRequest(req.user, req.body));
});
export const list = asyncHandler(async (req, res) => {
  res.json(await exams.listExitExamRequests(req.user, req.query));
});
export const decide = asyncHandler(async (req, res) => {
  res.json(await exams.decideExitExamRequest(req.user, req.params.requestId, req.body));
});
export const mine = asyncHandler(async (req, res) => {
  res.json(await exams.listMyExitExamRequests(req.user, req.query));
});
