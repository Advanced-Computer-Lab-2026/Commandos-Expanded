import client from './axiosClient';

export const listStudents = (params = {}, signal) =>
  client.get('/students', { params, signal }).then(r => r.data);

export const getStudent = (id, signal) =>
  client.get(`/students/${id}`, { signal }).then(r => r.data);

export const list = listStudents;
export const get = getStudent;
