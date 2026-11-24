import asyncHandler from '../utils/asyncHandler.js';
import * as advisingOverviewService from '../services/advisingOverviewService.js';
import { requireActor } from '../utils/advisingRules.js';

export const getAdvisorOverview = asyncHandler(async (req, res) => {
  requireActor(req.user, ['Advisor']);
  res.json(await advisingOverviewService.getAdvisorOverview(req.user._id));
});

/* GET /student/:id/overview — Req 59 */
export const getStudentOverview = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const actor = req.user;

  // Access Control: Student can see their own, Advisor/Coordinator can see any student
  if (actor.role === 'Advising Student' && actor._id.toString() !== id) {
    return res.status(403).json({ message: 'You can only view your own advising overview.' });
  }
  requireActor(actor, ['Advising Student', 'Advisor', 'Coordinator', 'Administrator']);

  const overview = await advisingOverviewService.getStudentOverview(id);
  res.json(overview);
});
