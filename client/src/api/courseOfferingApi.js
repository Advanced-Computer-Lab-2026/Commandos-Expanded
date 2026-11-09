import { normalizeSlotMajor, defaultSlotMajor } from '../utils/slotMajor';
import { normalizeOfferingMajor } from '../utils/offeringValidation';
import axiosClient from './axiosClient';

// Preserve partial PUT semantics while using the scheduling model's canonical major.
const offeringPayload = data => ({ ...data, ...(Array.isArray(data.slots) ? { slots: data.slots.map(({ major, ...slot }) => { return { ...slot, major: normalizeSlotMajor(major ?? defaultSlotMajor(data.eligibleMajorGroups)), tutorialNumber: slot.componentType === 'lecture' ? undefined : slot.tutorialNumber?.trim() }; }) } : {}), ...(Array.isArray(data.selectedMajors) ? { selectedMajors: data.selectedMajors.map(normalizeOfferingMajor) } : {}), ...(Array.isArray(data.eligibleMajorGroups) ? {
  eligibleMajorGroups: data.eligibleMajorGroups.map(group => group && ({ ...group, major: normalizeOfferingMajor(group.major) })),
} : {}) });

export const createCourseOffering = async (data) => {
  const response = await axiosClient.post('/course-offerings', offeringPayload(data));
  return response.data;
};
export const getCourseOfferingById = async (id) => {
  const response = await axiosClient.get(`/course-offerings/${id}`);
  return response.data;
};

export const getCourseOfferingsByTerm = async (termId) => {
  const response = await axiosClient.get(`/course-offerings/term/${termId}`);
  return response.data;
};

export const updateCourseOffering = async (id, data) => {
  const response = await axiosClient.put(`/course-offerings/${id}`, offeringPayload(data));
  return response.data;
};

export const deleteCourseOffering = async (id) => {
  const response = await axiosClient.delete(`/course-offerings/${id}`);
  return response.data;
};
