import axiosClient from './axiosClient';

export const createCourseOffering = async (data) => {
  const response = await axiosClient.post('/course-offerings', data);
  return response.data;
};
export const getCourseOfferingById = async (id) => {
  const response = await axiosClient.get(`/course-offerings/${id}`);
  return response.data;
};

export const getCourseOfferingsByTerm = async (termId) => {
  const response = await axiosClient.get(`/course-offerings/term/${termId}`);
  return response.data;
};

export const updateCourseOffering = async (id, data) => {
  const response = await axiosClient.put(`/course-offerings/${id}`, data);
  return response.data;
};

export const deleteCourseOffering = async (id) => {
  const response = await axiosClient.delete(`/course-offerings/${id}`);
  return response.data;
};
