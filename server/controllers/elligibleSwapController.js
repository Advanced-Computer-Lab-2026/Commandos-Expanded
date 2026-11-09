import asyncHandler from '../utils/asyncHandler.js';
import { findEligibleSwapGroups } from '../services/findEligibleSwapGroupsService.js';
import * as requests from '../services/swapRequestService.js';

export const getEligibleSwapGroups = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await findEligibleSwapGroups(req.user._id, req.query));
});

export const createSwapRequest = asyncHandler(async (req, res) => {
  res.status(201).json(await requests.createSwapRequest(req.user._id, req.body));
});
export const listEligibleSwapRequests = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await requests.listEligibleSwapRequests(req.user._id));
});
export const listMySwapRequests = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await requests.listMySwapRequests(req.user._id));
});
export const completeSwapRequest = asyncHandler(async (req, res) => {
  res.json(await requests.completeSwapRequest(req.user._id, req.params.id));
});
export const withdrawSwapRequest = asyncHandler(async (req, res) => {
  res.json(await requests.withdrawSwapRequest(req.user._id, req.params.id));
});
