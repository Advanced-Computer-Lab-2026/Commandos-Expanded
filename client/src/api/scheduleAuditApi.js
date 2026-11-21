import { queryWithMultiFilters, byNewest } from '../utils/multiFilterQuery';
import { mergeCsvExports } from '../utils/csvRecords';
import axiosClient from './axiosClient';

export const getScheduleAudit = (filters = {}, signal) =>
  queryWithMultiFilters((query, requestSignal) => axiosClient.get('/schedule-audit', { params: query, signal: requestSignal }).then(response => response.data), filters, signal, byNewest('actionDate'));

export const exportScheduleAudit = async filters => {
  const actions = Array.isArray(filters.action) ? filters.action : [filters.action];
  const values = actions.length ? [...new Set(actions)] : [undefined];
  const exports = [];
  for (const action of values) {
    exports.push(await axiosClient.get('/schedule-audit/export', { params: { ...filters, action }, responseType: 'blob' }).then(response => response.data));
  }
  if (exports.length === 1) return exports[0];
  return new Blob([mergeCsvExports(await Promise.all(exports.map(blob => blob.text())))], { type: 'text/csv;charset=utf-8' });
};
