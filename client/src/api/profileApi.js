import axiosClient from './axiosClient.js';

export const getMyProfile = async () => {
  const response = await axiosClient.get('/profile/me');
  return response.data;
};