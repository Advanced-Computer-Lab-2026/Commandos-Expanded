import axiosClient from './axiosClient';

/**
 * API module for graduation plan monitoring (Req 110)
 *
 * - Fetches submitted graduation plans with role-based filtering
 * - Advisor sees only plans they submitted
 * - Coordinator sees all submitted plans
 */

export const getSubmittedPlans = (signal) =>
  axiosClient.get('/grad-plan-governance/submitted', { signal }).then((res) => res.data);

export const getMySubmittedPlans = (signal) =>
  axiosClient.get('/grad-plan-governance/my-submitted', { signal }).then((res) => res.data);

const base = '/graduation-plans';
export const getGraduationPlanContext = (studentId, signal) =>
  axiosClient.get(`${base}/students/${encodeURIComponent(studentId)}/context`, { signal }).then(res => res.data);
export const listGraduationDrafts = signal =>
  axiosClient.get(`${base}/drafts`, { signal }).then(res => res.data);
export const getGraduationDraft = (planId, signal) =>
  axiosClient.get(`${base}/drafts/${encodeURIComponent(planId)}`, { signal }).then(res => res.data);
export const createGraduationDraft = body =>
  axiosClient.post(`${base}/drafts`, body).then(res => res.data);
export const updateGraduationDraft = (planId, body) =>
  axiosClient.put(`${base}/drafts/${encodeURIComponent(planId)}`, body).then(res => res.data);
export const deleteGraduationDraft = (planId, updatedAt) =>
  axiosClient.delete(`${base}/drafts/${encodeURIComponent(planId)}`, { data: { updatedAt } });
export const submitGraduationPlan = (planId, updatedAt) =>
  axiosClient.post(`${base}/drafts/${encodeURIComponent(planId)}/submit`, { updatedAt }).then(res => res.data);
export const getMyAcceptedGraduationPlans = (page = 1, signal) =>
  axiosClient.get(`${base}/me/accepted`, { params: { page }, signal }).then(res => res.data);
