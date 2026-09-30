import axiosClient from './axiosClient';

/* Req 9 */
export const getStudentDetail = (id) => axiosClient.get(`/student-details/${id}`).then((res) => res.data);
