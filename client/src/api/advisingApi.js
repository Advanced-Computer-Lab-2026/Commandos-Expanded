import axiosClient from './axiosClient';

export const loadAdvisingResource = (path, signal) => axiosClient.get(path, { signal }).then(response => response.data);
export const saveMySchedulingPreferences = body => axiosClient.put('/advising/me/preferences', body).then(response => response.data);
export const getMyExtraHoursSettlements = signal => axiosClient.get('/financial/me/extra-hours', { signal, params: { includeDecisions: 'true' } }).then(response => response.data);
export const getMyFinancialHistory = signal => axiosClient.get('/financial/me/history', { signal }).then(response => response.data);
export const chooseExtraHoursSettlement = (id, choice) => axiosClient.post(`/financial/me/extra-hours/${encodeURIComponent(id)}/choice`, { choice }).then(response => response.data);
const paymentRequestConfig = { timeout: 60000 };
export const payExtraHoursRequest = (id, method) => axiosClient.post(`/financial/me/extra-hours/${encodeURIComponent(id)}/pay`, { method }, paymentRequestConfig).then(response => response.data);
export const retryExtraHoursPayment = (id, method = 'Stripe') => axiosClient.post(`/financial/me/extra-hours/${encodeURIComponent(id)}/retry`, { method }, paymentRequestConfig).then(response => response.data);
export const getStripeAttemptStatus = id => axiosClient.get(`/financial/me/stripe/attempts/${encodeURIComponent(id)}`, { timeout: 15000 }).then(response => response.data);
export const cancelStripeAttempt = id => axiosClient.post(`/financial/me/stripe/attempts/${encodeURIComponent(id)}/cancel`, undefined, paymentRequestConfig).then(response => response.data);

export async function downloadFinancialDocument(recordId) {
  try {
    const response = await axiosClient.get(`/financial/me/documents/${encodeURIComponent(recordId)}.pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = response.headers['content-disposition']?.match(/filename="([^"]+)"/)?.[1] || 'financial-document.pdf';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    if (error.response?.data instanceof Blob) {
      try { error.response.data = JSON.parse(await error.response.data.text()); } catch { /* Keep original error response. */ }
    }
    throw error;
  }
}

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
