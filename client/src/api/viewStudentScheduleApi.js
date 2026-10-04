import client from './axiosClient';

const root = '/student-schedule-view';

export const viewStudentSchedule = (objectId) =>
  client.get(`${root}/view/${objectId}`).then(response => response.data);

export const getEligibleSwaps = () =>
  client.get('/eligible-swaps/eligible-swaps').then(response => response.data);