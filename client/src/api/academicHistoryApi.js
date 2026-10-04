import axiosClient from './axiosClient';

export const getStudentAcademicHistory = (studentId) => {
  return axiosClient.get(`/api/academic-history/${studentId}`);
};

export const getStudentTranscriptByYear = (studentId, year) => {
  return axiosClient.get(`/api/academic-history/${studentId}/transcript`, { params: { year } });
};
