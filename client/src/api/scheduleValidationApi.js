import client from './axiosClient';

const path = studentId => '/schedule-validation/students/' + encodeURIComponent(studentId) + '/draft';
export const getDraftValidation = (studentId, signal) =>
  client.get(path(studentId), { signal }).then(response => response.data);
export const validateDraftSchedule = (studentId, expectedVersion, signal) =>
  client.post(path(studentId) + '/validate', { expectedVersion }, { signal }).then(response => response.data);
export const markReadyForReview = (studentId, expectedVersion) =>
  client.post(path(studentId) + '/ready-for-review', { expectedVersion }).then(response => response.data);
