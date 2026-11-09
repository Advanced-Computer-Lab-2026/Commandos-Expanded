import { asyncHandler } from '../utils/asyncHandler.js';
import {
  getTermReplicationOptions,
  previewTermReplication,
  replicateTerm,
} from '../services/termReplicationService.js';

export const termReplicationOptionsController = asyncHandler(async (_req, res) => {
  res.status(200).json(await getTermReplicationOptions());
});

export const previewTermReplicationController = asyncHandler(async (req, res) => {
  res.status(200).json(await previewTermReplication(req.body));
});

export const replicateTermController = asyncHandler(async (req, res) => {
  res.status(200).json(await replicateTerm(req.body));
});
