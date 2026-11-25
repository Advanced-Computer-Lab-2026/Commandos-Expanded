import axiosClient from './axiosClient';

export const getAdvisorStudents = (params = {}, signal) => {
  return axiosClient.get('/advisor-students', { params, signal, paramsSerializer: { indexes: null } });
};
