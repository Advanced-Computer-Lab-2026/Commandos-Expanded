import client from './axiosClient';
export const login = body => client.post('/api/auth/login', body).then(r => r.data);
export const currentUser = signal => client.get('/api/auth/me', { signal }).then(r => r.data.user);
export const requestPasswordReset = (body, signal) => client.post('/api/auth/password-reset/request', body, { signal }).then(r => r.data);
export const confirmPasswordReset = (body, signal) => client.post('/api/auth/password-reset/confirm', body, { signal }).then(r => r.data);
