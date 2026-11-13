import axiosClient from './axiosClient';

const API_BASE_URL = '/extra-hours';

export const fetchAvailableCoursesForExtraHours = async (studentId, termId) => {
  const response = await axiosClient.get(`${API_BASE_URL}/available-courses`, {
    params: { studentId, termId }
  });
  return response.data;
};

export const createExtraHoursRequest = async (data) => {
  const response = await axiosClient.post(`${API_BASE_URL}/requests`, data);
  return response.data;
};

export const previewExtraHoursRequest = async (data, signal) => {
  const response = await axiosClient.post(`${API_BASE_URL}/requests/preview`, data, { signal });
  return response.data;
};

export const fetchExtraHoursRequests = async (filters) => {
  const response = await axiosClient.get(`${API_BASE_URL}/requests`, { params: filters, paramsSerializer: { indexes: null } });
  return response.data;
};
export const fetchExtraHoursFilterOptions = async () => {
  const response = await axiosClient.get(`${API_BASE_URL}/requests/filter-options`);
  return response.data;
};

export const decideExtraHoursRequest = async (id, decisionData) => {
  const response = await axiosClient.patch(`${API_BASE_URL}/requests/${id}/decide`, decisionData);
  return response.data;
};

export const withdrawExtraHoursRequest = async (id) => {
  const response = await axiosClient.patch(`${API_BASE_URL}/requests/${id}/withdraw`);
  return response.data;
};

export const settleExtraHoursRequest = async (id, settlementData) => {
  const response = await axiosClient.post(`${API_BASE_URL}/requests/${id}/settle`, settlementData);
  return response.data;
};

export const fetchRequestDetails = async (id) => {
  const response = await axiosClient.get(`${API_BASE_URL}/requests/${id}`);
  return response.data;
};
