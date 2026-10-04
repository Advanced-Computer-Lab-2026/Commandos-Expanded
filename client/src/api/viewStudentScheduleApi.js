import client from './axiosClient';

const root = '/api/student-schedule-view';

export const viewStudentSchedule = (objectId) =>
  client.get(`${root}/view/${objectId}`).then(response => response.data);

export const getEligibleSwaps = () =>
  client.get('/api/eligible-swaps/eligible-swaps').then(response => response.data);