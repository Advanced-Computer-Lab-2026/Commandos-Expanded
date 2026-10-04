import client from './axiosClient';

export const listUserAccounts = (params, signal) => client.get('/users', { params, signal }).then(response => response.data);
export const setAccountStatus = (id, body, signal) => client.patch(`/users/${id}/status`, body, { signal }).then(response => response.data.user);
