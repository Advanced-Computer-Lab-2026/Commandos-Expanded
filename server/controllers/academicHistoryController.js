import asyncHandler from '../utils/asyncHandler.js';
import * as historyService from '../services/academicHistoryService.js';

export const getStudentHistory = asyncHandler(async (req, res) => {
  const results = await historyService.getAcademicHistory(req.params.studentId);
  res.json(results);
});

export const getTranscriptByYear = asyncHandler(async (req, res) => {
  const { studentId } = req.params;
  const { year } = req.query;
  if (!year) throw new Error('Academic year is required');

  const results = await historyService.getAnnualTranscript(studentId, year);
  res.json(results);
});
