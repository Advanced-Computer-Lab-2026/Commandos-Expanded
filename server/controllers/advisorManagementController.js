import asyncHandler from '../utils/asyncHandler.js';
import * as advisorService from '../services/advisorManagementService.js';

/* GET /api/advisors */
export const listAdvisors = asyncHandler(async (req, res) => {
  res.json({ advisors: await advisorService.listAdvisors() });
});

/* GET /api/advisors/lookup?email= — Req 11 (name preview) */
export const lookupAdvisor = asyncHandler(async (req, res) => {
  res.json({ advisor: await advisorService.lookupAdvisor(req.query.email) });
});

/* POST /api/advisors — Req 11, 13 */
export const addAdvisor = asyncHandler(async (req, res) => {
  res.status(201).json(await advisorService.addAdvisor(req.body.email));
});

/* DELETE /api/advisors — Req 12, 13 */
export const removeAdvisor = asyncHandler(async (req, res) => {
  res.json(await advisorService.removeAdvisor(req.body.email, req.user));
});

/* PUT /api/advisors/students/:studentId/advisor — Req 14 */
export const assignAdvisor = asyncHandler(async (req, res) => {
  res.json(await advisorService.assignAdvisor(req.params.studentId, req.body.advisorId, req.user));
});
