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