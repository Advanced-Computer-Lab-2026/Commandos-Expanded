import axiosClient from './axiosClient';

/**
 * API module for graduation plan governance (Req 110)
 *
 * - Fetches submitted graduation plans with role-based filtering
 * - Advisor sees only plans they submitted
 * - Coordinator sees all submitted plans
 * - API paths do not duplicate /api (axiosClient baseURL already includes /api)
 */

/**
 * Get all submitted graduation plans
 * - Coordinator: all submitted plans and reviewed statuses, never Private Draft
 * - Advisor: only plans they submitted with status 'Submitted'
 */
export const getSubmittedPlans = (filters = {}, signal) =>
  axiosClient.get('/grad-plan-governance/submitted', { params: filters, signal, paramsSerializer: { indexes: null } }).then((res) => res.data);

/**
 * Get advisor's own submitted graduation plans
 * - Advisor: their submitted plans (including reviewed statuses) and private drafts
 */
export const getMySubmittedPlans = (signal) =>
  axiosClient.get('/grad-plan-governance/my-submitted', { signal }).then((res) => res.data);

export const getGraduationPlanAdvisors = (signal) =>
  axiosClient.get('/grad-plan-governance/advisors', { signal }).then((res) => res.data);

export const decideGraduationPlan = (planId, decision, note) =>
  axiosClient.post(`/grad-plan-governance/${planId}/decision`, { decision, note }).then((res) => res.data);

export const resubmitGraduationPlan = (planId, termsPlan) =>
  axiosClient.post(`/grad-plan-governance/${planId}/resubmit`, { termsPlan }).then((res) => res.data);

export const getAdvisorResubmissionCourses = (signal) =>
  axiosClient.get('/grad-plan-governance/resubmission-courses', { signal }).then((res) => res.data);
