import client from './axiosClient';
const path = studentId => '/bachelor-project/students/' + encodeURIComponent(studentId);
export const getBachelorProjectContext = (studentId, signal) => client.get(path(studentId), { signal }).then(r => r.data);
export const saveBachelorProjectSeason = (studentId, season, expectedVersion) =>
  client.put(path(studentId) + '/season', { season, expectedVersion }).then(r => r.data);
export const createOpenDraft = studentId => client.post(path(studentId) + '/draft', {}).then(r => r.data);
export const addBachelorProjectToDraft = (studentId, expectedVersion) =>
  client.post(path(studentId) + '/draft/project', { expectedVersion }).then(r => r.data);

export const getDraftCourseSelection = (studentId, signal) => client.get(path(studentId) + '/draft/courses', { signal }).then(r => r.data);
export const addDraftCourses = (studentId, expectedVersion, phase, courseIds) =>
  client.post(path(studentId) + '/draft/courses', { expectedVersion, phase, courseIds }).then(r => r.data);

export const requestMandatoryRemoval = (studentId, body) => client.post(path(studentId) + '/draft/removal-requests', body).then(r => r.data);
export const getMandatoryRemovalRequests = signal => client.get('/bachelor-project/removal-requests', { signal }).then(r => r.data);
export const reviewMandatoryRemoval = (requestId, body) => client.post('/bachelor-project/removal-requests/' + encodeURIComponent(requestId) + '/review', body).then(r => r.data);
