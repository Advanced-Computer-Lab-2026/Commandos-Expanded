import asyncHandler from '../utils/asyncHandler.js';
import * as studentDetailService from '../services/studentDetailService.js';
export const listStudents = asyncHandler(async (req,res) => { res.json(await studentDetailService.listStudents(req.query)); });

/* GET /api/student-details/:id — Req 9 */
export const getStudentDetail = asyncHandler(async (req, res) => {
  const student = await studentDetailService.getStudentDetail(req.params.id);
  res.json({ student, permissions: { canAssignAdvisor: req.user.role === 'Coordinator' } });
});
