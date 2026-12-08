import client from './axiosClient';
export const meetingGet = (path = '', signal) => client.get(`/meetings${path}`, { signal }).then(response => response.data);
export const meetingPost = (path, body) => client.post(`/meetings${path}`, body).then(response => response.data);
export const meetingPatch = (path, body) => client.patch(`/meetings${path}`, body).then(response => response.data);
export const meetingDelete = path => client.delete(`/meetings${path}`).then(response => response.data);
