import client from './axiosClient';
export const listTerms = (params, signal) => client.get('/academic-terms', { params, signal }).then(r => r.data);
export const getTerm = (id, signal) => client.get('/academic-terms/' + id, { signal }).then(r => r.data);
export const createTerm = body => client.post('/academic-terms', body).then(r => r.data);
export const updateTerm = (id, body) => client.patch('/academic-terms/' + id, body).then(r => r.data);
export const deleteTerm = (id, updatedAt) => client.delete('/academic-terms/' + id, { data: { updatedAt } });
