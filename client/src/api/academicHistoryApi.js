import axiosClient from './axiosClient';

export const getStudentAcademicHistory = (studentId, signal) => {
  return axiosClient.get(`/academic-history/${studentId}`, { signal });
};

export const getStudentTranscriptByYear = (studentId, year) => {
  return axiosClient.get(`/academic-history/${studentId}/transcript`, { params: { year } });
};
