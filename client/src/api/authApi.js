import client from './axiosClient';
export const login = body => client.post('/auth/login', body).then(r => r.data);
export const currentUser = signal => client.get('/auth/me', { signal }).then(r => r.data.user);
export const requestPasswordReset = (body, signal) => client.post('/auth/password-reset/request', body, { signal }).then(r => r.data);
export const confirmPasswordReset = (body, signal) => client.post('/auth/password-reset/confirm', body, { signal }).then(r => r.data);
