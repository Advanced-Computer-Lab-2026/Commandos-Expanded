import { multiQuery } from '../utils/multiQuery.js';
import client from './axiosClient';

export const listUserAccounts = (params, signal) => multiQuery(query => client.get('/users', { params: query, signal }).then(response => response.data), params, { role: item => item.role, accountStatus: item => item.isActive ? 'Active' : 'Inactive' });
export const setAccountStatus = (id, body, signal) => client.patch(`/users/${id}/status`, body, { signal }).then(response => response.data.user);
