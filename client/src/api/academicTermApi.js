import { queryWithMultiFilters } from '../utils/multiFilterQuery';
import client from './axiosClient';
export const listTerms = (params, signal) => queryWithMultiFilters((query, requestSignal) => client.get('/academic-terms', { params: query, signal: requestSignal }).then(response => response.data), params, signal, (a, b) => Number(b.isCurrent) - Number(a.isCurrent) || new Date(b.termStartDate) - new Date(a.termStartDate));
export const getTerm = (id, signal) => client.get('/academic-terms/' + id, { signal }).then(r => r.data);
export const createTerm = body => client.post('/academic-terms', body).then(r => r.data);
export const updateTerm = (id, body) => client.patch('/academic-terms/' + id, body).then(r => r.data);
export const deleteTerm = (id, updatedAt) => client.delete('/academic-terms/' + id, { data: { updatedAt } });
