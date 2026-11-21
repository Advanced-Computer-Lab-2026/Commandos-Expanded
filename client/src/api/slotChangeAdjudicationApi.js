import { queryWithMultiFilters, byNewest } from '../utils/multiFilterQuery';
import client from './axiosClient';

const basePath = '/slot-change-adjudication';

/* Req 43-45: list, search and filter the slot-change requests the signed-in staff member may review. */
export const listSlotChangeRequests = (params, signal) =>
  queryWithMultiFilters((query, requestSignal) => client.get(`${basePath}/requests`, { params: query, signal: requestSignal }).then(response => response.data), params, signal, byNewest('createdAt'));

export const getSlotChangeFilterOptions = signal =>
  client.get(`${basePath}/requests/filter-options`, { signal }).then(response => response.data);

/* Req 46: details of one selected request. */
export const getSlotChangeRequest = (requestId, signal) =>
  client.get(`${basePath}/requests/${requestId}`, { signal }).then(response => response.data);

/* Req 47: the student's current slot beside the available alternatives, seats and clashes. */
export const getSlotChangeComparison = (requestId, signal) =>
  client.get(`${basePath}/requests/${requestId}/comparison`, { signal }).then(response => response.data);

/* Req 48: approve (with replacementSlotId and expectedScheduleVersion) or reject a pending request. */
export const decideSlotChangeRequest = (requestId, body) =>
  client.post(`${basePath}/requests/${requestId}/decision`, body).then(response => response.data);

/* Req 42: the signed-in student withdraws their own pending request. */
export const withdrawSlotChangeRequest = requestId =>
  client.post(`${basePath}/requests/${requestId}/withdraw`).then(response => response.data);
