import axiosClient from './axiosClient';

export const loadAdvisingResource = (path, signal) => axiosClient.get(path, { signal }).then(response => response.data);
export const saveMySchedulingPreferences = body => axiosClient.put('/advising/me/preferences', body).then(response => response.data);

export async function downloadTranscript(studentId, academicYear) {
  const base = studentId ? `/advising/students/${encodeURIComponent(studentId)}` : '/advising/me';
  try {
    const response = await axiosClient.get(`${base}/transcript.pdf`, { params: { year: academicYear }, responseType: 'blob' });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = response.headers['content-disposition']?.match(/filename="([^"]+)"/)?.[1] || 'transcript.pdf';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    if (error.response?.data instanceof Blob) {
      try { error.response.data = JSON.parse(await error.response.data.text()); } catch { /* retain original response */ }
    }
    throw error;
  }
}
