import axiosClient from './axiosClient';
import { multiQuery, mergeCsvExports } from '../utils/multiQuery.js';

export const getScheduleAudit = (filters = {}, signal) =>
  multiQuery(params => axiosClient.get('/schedule-audit', { params, signal }).then(response => response.data), filters, { action: item => item.action });

export const exportScheduleAudit = async filters => {
  const actions = Array.isArray(filters.action) ? filters.action : [filters.action];
  const files = [];
  for (const action of actions.length ? actions : [undefined]) {
    const params = { ...filters, action };
    const response = await axiosClient.get('/schedule-audit/export', { params, responseType: 'blob' });
    files.push(response.data);
  }
  return mergeCsvExports(files);
};
