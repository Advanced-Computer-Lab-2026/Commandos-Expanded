import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { role } from '../middleware/roles.js';
import asyncHandler from '../utils/asyncHandler.js';
import { listWorkflowDashboard } from '../services/workflowDashboardService.js';
const router = Router();
router.get('/', auth, role('Coordinator'), asyncHandler(async (req,res) => {
  res.set('Cache-Control','no-store'); res.json(await listWorkflowDashboard(req.query));
}));
export default router;
