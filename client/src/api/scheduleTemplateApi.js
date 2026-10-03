import client from './axiosClient';

const root = '/schedule-templates';
export const getTemplateOptions = (_, signal) => client.get(root + '/options', { signal }).then(response => response.data);
export const listScheduleTemplates = (params, signal) => client.get(root, { params, signal }).then(response => response.data);
export const getScheduleTemplate = (id, signal) => client.get(root + '/' + id, { signal }).then(response => response.data);
export const listTemplateOfferings = (params, signal) => client.get(root + '/offerings', { params, signal }).then(response => response.data);
export const createScheduleTemplate = body => client.post(root, body).then(response => response.data);
export const updateScheduleTemplate = (id, body) => client.patch(root + '/' + id, body).then(response => response.data);
export const listGroupStudents = (params, signal) => client.get(root + '/students', { params, signal }).then(response => response.data);
export const assignStudentGroup = (templateId, studentId, body) => client.put(root + '/' + templateId + '/students/' + studentId, body).then(response => response.data);
