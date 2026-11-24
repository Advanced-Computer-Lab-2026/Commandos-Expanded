import axiosClient from './axiosClient';

const API_BASE_URL = '/advising-overview';

export const fetchAdvisorOverview = () => axiosClient.get(`${API_BASE_URL}/advisor`).then(response => response.data);

export const fetchStudentOverview = async (studentId) => {
  const response = await axiosClient.get(`${API_BASE_URL}/student/${studentId}/overview`);
  return response.data;
};
