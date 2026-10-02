import asyncHandler from '../utils/asyncHandler.js';
import * as studentDetailService from '../services/studentDetailService.js';

/* GET /api/student-details/:id — Req 9 */
export const getStudentDetail = asyncHandler(async (req, res) => {
  const student = await studentDetailService.getStudentDetail(req.params.id);
  res.json({ student, permissions: { canAssignAdvisor: req.user.role === 'Coordinator' } });
});
