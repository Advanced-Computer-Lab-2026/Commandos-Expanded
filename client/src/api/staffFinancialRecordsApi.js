import client from './axiosClient';

const path = '/financial/records';
export const listFinancialRecords = (params, signal) =>
  client.get(path, { params, signal }).then(response => response.data);
export const getFinancialRecord = (id, signal) =>
  client.get(`${path}/${encodeURIComponent(id)}`, { signal }).then(response => response.data);
export const exportFinancialRecords = params =>
  client.get(`${path}/export`, { params, responseType: 'blob' }).then(response => response.data);
export const reverseFinancialRecord = (id, reason) =>
  client.post(`${path}/${encodeURIComponent(id)}/reverse`, { reason }).then(response => response.data);
