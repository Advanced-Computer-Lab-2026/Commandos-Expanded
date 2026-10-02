import client from './axiosClient';
export const listCourses = (params, signal) => client.get('/course-catalogue', { params, signal }).then(r => r.data);
export const getCourse = (id, signal) => client.get('/course-catalogue/' + id, { signal }).then(r => r.data);
export const createCourse = body => client.post('/course-catalogue', body).then(r => r.data);
export const updateCourse = (id, body) => client.patch('/course-catalogue/' + id, body).then(r => r.data);
export const deleteCourse = (id, updatedAt) => client.delete('/course-catalogue/' + id, { data: { updatedAt } });
export async function prerequisiteOptions(signal) {
  const first = await listCourses({ limit: 100 }, signal);
  const pages = await Promise.all(Array.from({ length: Math.ceil(first.total / 100) - 1 }, (_, i) => listCourses({ page: i + 2, limit: 100 }, signal)));
  return [...first.items, ...pages.flatMap(page => page.items)];
}
