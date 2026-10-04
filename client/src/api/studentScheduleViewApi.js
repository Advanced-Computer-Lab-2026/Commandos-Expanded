import client from './axiosClient';

const basePath = '/student-schedule-view';

export const getMyRegisteredCourses = signal =>
  client.get(`${basePath}/registered-courses`, { signal }).then(response => response.data);

export const getMyRegisteredCourseSlots = (courseId, signal) =>
  client.get(`${basePath}/registered-courses/${encodeURIComponent(courseId)}/slots`, { signal }).then(response => response.data);

export async function downloadMyProcessedSchedule(signal) {
  try {
    const response = await client.get(`${basePath}/export/pdf`, { responseType: 'blob', signal });
    const filename = response.headers['content-disposition']?.match(/filename="([^"]+)"/)?.[1]
      || 'processed-schedule.pdf';
    return { blob: response.data, filename };
  } catch (error) {
    if (error.response?.data instanceof Blob) {
      const text = await error.response.data.text();
      try { error.response.data = JSON.parse(text); } catch { /* Keep the original HTTP error. */ }
    }
    throw error;
  }
}

export async function getMyProcessedSchedulePrintHtml(signal) {
  try {
    return await client.get(`${basePath}/export/print`, { responseType: 'text', signal }).then(response => response.data);
  } catch (error) {
    if (typeof error.response?.data === 'string') {
      try { error.response.data = JSON.parse(error.response.data); } catch { /* Keep the original HTTP error. */ }
    }
    throw error;
  }
}
