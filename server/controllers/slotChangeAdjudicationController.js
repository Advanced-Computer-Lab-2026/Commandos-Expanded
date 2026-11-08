import asyncHandler from '../utils/asyncHandler.js';
import * as adjudication from '../services/slotChangeAdjudicationService.js';
import { getSlotComparison } from '../services/slotComparisonService.js';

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

/* POST /requests/:id/decision — Req 48 */
export const decideRequest = asyncHandler(async (req, res) => {
  fresh(res);
  res.json(await adjudication.decideRequest(req.user, req.params.id, req.body));
});

/* POST /requests/:id/withdraw — Req 42 (the student's own request) */
export const withdrawRequest = asyncHandler(async (req, res) => {
  fresh(res);
  res.json(await adjudication.withdrawRequest(req.user, req.params.id));
});

/* GET /requests/:id/comparison — Req 47 */
export const getComparison = asyncHandler(async (req, res) => {
  fresh(res);
  const { request, student } = await adjudication.loadScopedRequest(req.user, req.params.id);
  res.json(await getSlotComparison(request, student));
});
