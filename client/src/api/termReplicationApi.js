import axiosClient from './axiosClient';

/**
 * Term replication API client.
 * Source term is resolved by academicYear + season. Target term is selected by ID.
 */

/** @deprecated Use replicateTerm instead */
export const duplicateOfferings = async (data) => {
  const response = await axiosClient.post('/term-replication/replicate', data);
  return response.data;
};

/** Replicates course offerings from a source term to a target term. */
export const replicateTerm = async (data) => {
  const response = await axiosClient.post('/term-replication/replicate', data);
  return response.data;
};
