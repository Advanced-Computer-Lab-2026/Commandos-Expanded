import client from './axiosClient';

/**
 * Fetches a list of students with optional filters and search.
 * @param {Object} params - Filter and search parameters.
 * @returns {Promise<{items: Array, total: number}>} Paginated list of student objects.
 */
export const list = (params, signal) =>
  client.get('/students', { params, signal }).then(r => r.data);

/**
 * Fetches detailed information for a specific student.
 * @param {string} id - The student's MongoDB ID.
 * @returns {Promise<Object>} Student detail object.
 */
export const get = (id, signal) =>
  client.get(`/students/${id}`, { signal }).then(r => r.data);
