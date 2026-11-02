import axiosClient from './axiosClient';

/**
 * API module for graduation plan monitoring (Req 110)
 *
 * - Fetches submitted graduation plans with role-based filtering
 * - Advisor sees only plans they submitted
 * - Coordinator sees all submitted plans
 */

export const getSubmittedPlans = () =>
  axiosClient.get('/graduation-plans/submitted').then((res) => res.data);

export const getMySubmittedPlans = () =>
  axiosClient.get('/graduation-plans/my-submitted').then((res) => res.data);