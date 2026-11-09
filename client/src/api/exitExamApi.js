import client from './axiosClient';
const base = '/exit-exams';
export const getExitExamContext = (studentId, signal) =>
  client.get(`${base}/students/${encodeURIComponent(studentId)}/context`, { signal }).then(res => res.data);
export const createExitExamRequest = body => client.post(base, body).then(res => res.data);
export const getExitExamRequests = (params = {}, signal) => client.get(base, { params, signal }).then(res => res.data);
export const decideExitExamRequest = (requestId, body) =>
  client.post(`${base}/${encodeURIComponent(requestId)}/decision`, body).then(res => res.data);
export const getMyExitExamRequests = (page = 1, signal) =>
  client.get(`${base}/mine`, { params: { page }, signal }).then(res => res.data);
