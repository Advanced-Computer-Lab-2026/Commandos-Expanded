import { hasTermEnded } from '../components/admin/termDates';
import { multiQuery } from '../utils/multiQuery.js';
import client from './axiosClient';
export const listTerms = (params, signal) => multiQuery(query => client.get('/academic-terms', { params: query, signal }).then(response => response.data), params, { season: item => item.season, academicYear: item => item.academicYear, status: (item, response) => item.isCurrent ? 'Current' : new Date(item.termStartDate) > new Date(response.serverNow) ? 'Upcoming' : hasTermEnded(item, new Date(response.serverNow)) ? 'Past' : 'Active' });
export const getTerm = (id, signal) => client.get('/academic-terms/' + id, { signal }).then(r => r.data);
export const createTerm = body => client.post('/academic-terms', body).then(r => r.data);
export const updateTerm = (id, body) => client.patch('/academic-terms/' + id, body).then(r => r.data);
export const deleteTerm = (id, updatedAt) => client.delete('/academic-terms/' + id, { data: { updatedAt } });
