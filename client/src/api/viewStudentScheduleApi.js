import client from './axiosClient';

const root = '/student-schedule-view';

export const viewStudentSchedule = (objectId) =>
  client.get(`${root}/view/${objectId}`).then(response => response.data);

export const getEligibleSwaps = (page = 1, limit = 20) =>
  client.get('/eligible-swaps/eligible-swaps', { params: { page, limit } }).then(response => response.data);

const swapRequests = '/eligible-swaps/requests';
export const getEligibleSwapRequests = () => client.get(`${swapRequests}/eligible`).then(response => response.data);
export const getMySwapRequests = () => client.get(`${swapRequests}/mine`).then(response => response.data);
export const submitSwapRequest = desiredGroups => client.post(swapRequests, { desiredGroups }).then(response => response.data);
export const completeSwapRequest = id => client.post(`${swapRequests}/${id}/complete`).then(response => response.data);
export const withdrawSwapRequest = id => client.post(`${swapRequests}/${id}/withdraw`).then(response => response.data);
