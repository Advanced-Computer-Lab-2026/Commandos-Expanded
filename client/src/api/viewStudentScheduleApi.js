import client from './axiosClient';

const root = '/schedule';

export const viewStudentSchedule = (objectId) =>
  client.get(`${root}/view/${objectId}`).then(response => response.data);

export const getEligibleSwaps = () =>
  client.get(`${root}/eligible-swaps`).then(response => response.data);