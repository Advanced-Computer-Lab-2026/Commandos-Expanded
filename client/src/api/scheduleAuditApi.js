import axiosClient from './axiosClient';

export const getScheduleAudit = (filters = {}, signal) =>
  axiosClient.get('/schedule-audit', { params: filters, signal }).then(response => response.data);
