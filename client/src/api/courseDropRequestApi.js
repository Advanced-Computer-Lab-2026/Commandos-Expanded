import client from './axiosClient';

const root = '/advising';

export const getMyCourseDropRequests = () =>
  client.get(`${root}/drop-requests/mine`).then(response => response.data);

export const submitCourseDropRequest = payload =>
  client.post(`${root}/request-drop`, payload).then(response => response.data);

export const getCourseDropRequests = () =>
  client.get(`${root}/drop-requests`).then(response => response.data);

export const reviewCourseDropRequest = (id, status) =>
  client.patch(`${root}/drop-requests/${encodeURIComponent(id)}`, { status }).then(response => response.data);
