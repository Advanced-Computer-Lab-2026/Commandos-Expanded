import client from './axiosClient';

const draftPath = studentId => '/schedule-lifecycle/students/' + encodeURIComponent(studentId) + '/draft';

export const getDraftSchedule = (studentId, signal) =>
  client.get(draftPath(studentId), { signal }).then(response => response.data);

export const saveDraftSchedule = (studentId, expectedVersion) =>
  client.put(draftPath(studentId), { expectedVersion }).then(response => response.data);

export const processDraftSchedule = (studentId, expectedVersion) =>
  client.put(draftPath(studentId), { action: 'process', expectedVersion }).then(response => response.data);

export const removeCourseFromDraft = (studentId, courseId, expectedVersion) =>
  client.delete(draftPath(studentId) + '/courses/' + encodeURIComponent(courseId),
    { data: { expectedVersion } }).then(response => response.data);
