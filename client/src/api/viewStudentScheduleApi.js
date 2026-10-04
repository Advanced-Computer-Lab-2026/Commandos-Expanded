import client from './axiosClient';

const root = '/student-schedule-view';

export const viewStudentSchedule = (objectId) =>
  client.get(`${root}/view/${objectId}`).then(response => response.data);

export const getEligibleSwaps = (page = 1) =>
  client.get('/eligible-swaps/eligible-swaps', { params: { page, limit: 20 } }).then(response => response.data);