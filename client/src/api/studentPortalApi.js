import client from './axiosClient';

export const getMyStudentPortal = (signal) =>
  client.get('/student-portal/me', { signal }).then(response => response.data);
