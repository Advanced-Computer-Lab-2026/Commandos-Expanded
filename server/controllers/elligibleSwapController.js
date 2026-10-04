import asyncHandler from '../utils/asyncHandler.js';
import { findEligibleSwapGroups } from '../services/findEligibleSwapGroupsService.js';

export const getEligibleSwapGroups = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await findEligibleSwapGroups(req.user._id, req.query));
});
