import client from './axiosClient';

const root = '/schedule'; 

export const viewStudentSchedule = (objectId) =>
  client.get(`${root}/view/${objectId}`).then(response => response.data);