import client from './axiosClient';

export const getMyStudentPortal = (signal) =>
  client.get('/student-portal/me', { signal }).then(response => response.data);

export const getMyAcademicFuture = (_query, signal) =>
  client.get('/student-portal/me/future-simulator', { signal }).then(response => response.data);
