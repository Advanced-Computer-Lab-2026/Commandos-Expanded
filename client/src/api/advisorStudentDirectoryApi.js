import axiosClient from './axiosClient';

export const getAdvisorStudents = (params = {}) => {
  return axiosClient.get('/api/advisor-students', { params });
};
