import asyncHandler from '../utils/asyncHandler.js';
import { getSlotChangeContext, createSlotChangeRequest, listMySlotChangeRequests } from '../services/studentSlotChangeService.js';

export const getRequestContext = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await getSlotChangeContext(req.user));
});

export const submitRequest = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.status(201).json(await createSlotChangeRequest(req.user, req.body));
});

export const getMyRequests = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await listMySlotChangeRequests(req.user, req.query));
});
