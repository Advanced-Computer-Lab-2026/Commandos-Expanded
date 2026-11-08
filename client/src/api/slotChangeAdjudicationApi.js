import client from './axiosClient';

const basePath = '/slot-change-adjudication';

/* Req 43-45: list, search and filter the slot-change requests the signed-in staff member may review. */
export const listSlotChangeRequests = (params, signal) =>
  client.get(`${basePath}/requests`, { params, signal }).then(response => response.data);

export const getSlotChangeFilterOptions = signal =>
  client.get(`${basePath}/requests/filter-options`, { signal }).then(response => response.data);

/* Req 46: details of one selected request. */
export const getSlotChangeRequest = (requestId, signal) =>
  client.get(`${basePath}/requests/${requestId}`, { signal }).then(response => response.data);

/* Req 47: the student's current slot beside the available alternatives, seats and clashes. */
export const getSlotChangeComparison = (requestId, signal) =>
  client.get(`${basePath}/requests/${requestId}/comparison`, { signal }).then(response => response.data);
