import client from './axiosClient';
const path = studentId => '/bachelor-project/students/' + encodeURIComponent(studentId);
export const getBachelorProjectContext = (studentId, signal) => client.get(path(studentId), { signal }).then(r => r.data);
export const createOpenDraft = studentId => client.post(path(studentId) + '/draft', {}).then(r => r.data);
export const autoFillDraftSchedule = (studentId, expectedVersion) =>
  client.post(path(studentId) + '/draft/auto-fill', { expectedVersion }).then(r => r.data);
export const addBachelorProjectToDraft = (studentId, expectedVersion, season) =>
  client.post(path(studentId) + '/draft/project', { expectedVersion, season }).then(r => r.data);
export const removeBachelorProjectFromDraft = (studentId, expectedVersion) =>
  client.delete(path(studentId) + '/draft/project', { data: { expectedVersion } }).then(r => r.data);

export const getDraftCourseSelection = (studentId, signal) => client.get(path(studentId) + '/draft/courses', { signal }).then(r => r.data);
export const addDraftCourses = (studentId, expectedVersion, phase, courseIds) =>
  client.post(path(studentId) + '/draft/courses', { expectedVersion, phase, courseIds }).then(r => r.data);
export const removeDraftCourse = (studentId, courseId, expectedVersion) =>
  client.delete(path(studentId) + '/draft/courses/' + encodeURIComponent(courseId), { data: { expectedVersion } }).then(r => r.data);

export const getDraftCourseSlots = (studentId, courseId, signal) =>
  client.get(path(studentId) + '/draft/courses/' + encodeURIComponent(courseId) + '/slots', { signal }).then(r => r.data);
export const assignDraftSlots = (studentId, courseId, slotIds, expectedVersion) =>
  client.post(path(studentId) + '/draft/slots', { courseId, slotIds: Array.isArray(slotIds) ? slotIds : [slotIds], expectedVersion }).then(r => r.data);
export const changeDraftSlot = (studentId, slotId, newSlotId, expectedVersion) =>
  client.put(path(studentId) + '/draft/slots/' + encodeURIComponent(slotId), { newSlotId, expectedVersion }).then(r => r.data);
export const removeDraftSlot = (studentId, slotId, expectedVersion) =>
  client.delete(path(studentId) + '/draft/slots/' + encodeURIComponent(slotId), { data: { expectedVersion } }).then(r => r.data);

export const requestMandatoryRemoval = (studentId, body) => client.post(path(studentId) + '/draft/removal-requests', body).then(r => r.data);
export const getMandatoryRemovalRequests = signal => client.get('/bachelor-project/removal-requests', { signal }).then(r => r.data);
export const reviewMandatoryRemoval = (requestId, body) => client.post('/bachelor-project/removal-requests/' + encodeURIComponent(requestId) + '/review', body).then(r => r.data);
