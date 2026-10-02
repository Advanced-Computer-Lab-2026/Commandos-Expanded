import client from './axiosClient';
export const login = body => client.post('/auth/login', body).then(r => r.data);
export const currentUser = signal => client.get('/auth/me', { signal }).then(r => r.data.user);
