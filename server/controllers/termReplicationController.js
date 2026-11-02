import { asyncHandler } from '../utils/asyncHandler.js';
import { replicateTerm } from '../services/termReplicationService.js';

/**
 * POST /api/term-replication/replicate
 * Replicates all course offerings from a source term into a target term.
 * Source term is resolved by academicYear + season. Target term is selected by ID.
 */
export const replicateTermController = asyncHandler(async (req, res) => {
  const { sourceAcademicYear, sourceSeason, targetTermId } = req.body;

  if (!sourceAcademicYear || typeof sourceAcademicYear !== 'string') {
    const error = new Error('Source academic year is required.');
    error.status = 400;
    throw error;
  }

  if (!sourceSeason || typeof sourceSeason !== 'string') {
    const error = new Error('Source season is required.');
    error.status = 400;
    throw error;
  }

  if (!targetTermId || typeof targetTermId !== 'string') {
    const error = new Error('Target academic term is required.');
    error.status = 400;
    throw error;
  }

  const result = await replicateTerm({ sourceAcademicYear, sourceSeason, targetTermId });

  res.status(200).json({
    message: result.message || 'Term replication completed.',
    copied: result.copied,
    skipped: result.skipped,
    conflicted: result.conflicted,
    total: result.total,
    results: result.results,
    sourceTerm: result.sourceTerm,
    targetTerm: result.targetTerm,
  });
});
