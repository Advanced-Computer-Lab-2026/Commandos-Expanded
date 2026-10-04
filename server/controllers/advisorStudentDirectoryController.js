import asyncHandler from '../utils/asyncHandler.js';
import * as directoryService from '../services/advisorStudentDirectoryService.js';

export const getMyStudents = asyncHandler(async (req, res) => {
  // req.user is populated by auth middleware
  const results = await directoryService.listStudents(req.user._id, req.query);
  res.json(results);
});
