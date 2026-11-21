import { queryWithMultiFilters, byName } from '../utils/multiFilterQuery';
import client from './axiosClient';

export const listUserAccounts = (params, signal) => queryWithMultiFilters((query, requestSignal) => client.get('/users', { params: query, signal: requestSignal }).then(response => response.data), params, signal, byName);
export const setAccountStatus = (id, body, signal) => client.patch(`/users/${id}/status`, body, { signal }).then(response => response.data.user);
