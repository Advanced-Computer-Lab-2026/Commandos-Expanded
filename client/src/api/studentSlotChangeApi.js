import client from './axiosClient';

const basePath = '/student-slot-changes';

export const getSlotChangeContext = signal =>
  client.get(`${basePath}/context`, { signal }).then(response => response.data);

export const createSlotChangeRequest = (body, signal) =>
  client.post(basePath, body, { signal }).then(response => response.data);

export const getMySlotChangeRequests = (page = 1, signal, status) =>
  client.get(basePath, { params: { page, limit: 20, ...(status ? { status } : {}) }, signal }).then(response => response.data);
