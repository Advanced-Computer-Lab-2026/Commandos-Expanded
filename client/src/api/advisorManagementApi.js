import axiosClient from './axiosClient';

export const listAdvisors = () => axiosClient.get('/advisors').then((res) => res.data.advisors);

/* Req 11 — resolves the advisor's full name from a GUC email */
export const lookupAdvisor = (email) =>
  axiosClient.get('/advisors/lookup', { params: { email } }).then((res) => res.data.advisor);

/* Req 11, 13 */
export const addAdvisor = (email) => axiosClient.post('/advisors', { email }).then((res) => res.data);

/* Req 12, 13 */
export const removeAdvisor = (email) => axiosClient.delete('/advisors', { data: { email } }).then((res) => res.data);

/* Req 14 */
export const assignAdvisor = (studentId, advisorId) =>
  axiosClient.put(`/advisors/students/${studentId}/advisor`, { advisorId }).then((res) => res.data);

export const errorMessage = (err, fallback = 'Something went wrong') => err.response?.data?.message || fallback;
