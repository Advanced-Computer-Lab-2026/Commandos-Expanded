import axiosClient from './axiosClient';

export const getAdvisorStudents = (params = {}) => {
  return axiosClient.get('/advisor-students', { params, paramsSerializer: { indexes: null } });
};
