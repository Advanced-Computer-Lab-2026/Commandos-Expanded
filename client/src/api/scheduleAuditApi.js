import axiosClient from './axiosClient';

export const getScheduleAudit = (filters = {}, signal) =>
  axiosClient.get('/schedule-audit', { params: filters, signal }).then(response => response.data);

export const exportScheduleAudit = filters =>
  axiosClient.get('/schedule-audit/export', { params: filters, responseType: 'blob' }).then(response => response.data);
