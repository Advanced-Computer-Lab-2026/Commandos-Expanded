import asyncHandler from '../utils/asyncHandler.js';
import * as adjudication from '../services/slotChangeAdjudicationService.js';

// Request data changes as students and staff act, so it is never cached.
const fresh = res => res.set('Cache-Control', 'no-store');

/* GET /requests — Req 43, 44, 45 */
export const listRequests = asyncHandler(async (req, res) => {
  fresh(res);
  res.json(await adjudication.listRequests(req.user, req.query));
});

/* GET /requests/filter-options — choices for the Req 45 filter panel */
export const getFilterOptions = asyncHandler(async (req, res) => {
  fresh(res);
  res.json(await adjudication.getFilterOptions(req.user));
});

/* GET /requests/:id — Req 46 */
export const getRequestDetails = asyncHandler(async (req, res) => {
  fresh(res);
  res.json(await adjudication.getRequestDetails(req.user, req.params.id));
});
