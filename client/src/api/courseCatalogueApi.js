import { multiQuery } from '../utils/multiQuery.js';
import client from './axiosClient';
export const listCourses = (params, signal) => multiQuery(query => client.get('/course-catalogue', { params: query, signal }).then(response => response.data), params, { courseType: item => item.courseType, major: item => item.major, offeringSeason: item => item.offeringSeason, semester: item => String(item.recommendedSemester) });
export const getCourse = (id, signal) => client.get('/course-catalogue/' + id, { signal }).then(r => r.data);
export const createCourse = body => client.post('/course-catalogue', body).then(r => r.data);
export const updateCourse = (id, body) => client.patch('/course-catalogue/' + id, body).then(r => r.data);
export const deleteCourse = (id, updatedAt) => client.delete('/course-catalogue/' + id, { data: { updatedAt } });
const uploadCourses = (file, preview) => {
  const data = new FormData();
  data.append('file', file);
  return client.post('/course-catalogue/import' + (preview ? '/preview' : ''), data, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }).then(r => r.data);
};
export async function prerequisiteOptions(signal) {
  const first = await listCourses({ limit: 100 }, signal);
  const pages = await Promise.all(Array.from({ length: Math.ceil(first.total / 100) - 1 }, (_, i) => listCourses({ page: i + 2, limit: 100 }, signal)));
  return [...first.items, ...pages.flatMap(page => page.items)];
}

export const importCourses = file => uploadCourses(file, false);
export const previewCourses = file => uploadCourses(file, true);
