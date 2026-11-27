import User from '../models/User.js';
import { normalizeSlotMajor, defaultSlotMajor, slotAllowsMajor } from '../utils/slotMajor.js';
import { meetingsOverlap, tracksAttendTogether, sameTutorial, sameOfferingGroup } from '../utils/offeringTracks.js';
import { exclusiveGroupConflict } from '../utils/templateGroupReservations.js';
import { offeringResourceKey, offeringSlotConflictError } from '../utils/offeringConflicts.js';
// Register the model used by offering instructor references for standalone route loading.
import Instructor from '../models/Instructors.js';
import { offeringSlotDetailsError, defaultOfferingGroups } from '../utils/offeringValidation.js';
import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { requiredOfferingComponentsError } from '../../client/src/utils/offeringComponents.js';
export function validateSlotComponents(course, slots = []) {
  for (const slot of slots) {
    if (!['lecture', 'tutorial', 'lab'].includes(slot.componentType) || !(course?.[slot.componentType + 'Hours'] > 0)) {
      const error = new Error(`Cannot add ${slot.componentType} slots: this course has zero hours for that component.`);
      error.status = 400;
      throw error;
    }
  }
}

import Schedule from '../models/Schedule.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import { validateOfferingSetup } from '../services/courseOfferingService.js';

// Assignment counts are owned by scheduling; new slots always start at zero.
export function capacitySlots(slots, existing = [], legacyMajor) {
  const fail = message => { const error = new Error(message); error.status = 400; throw error; };
  if (!Array.isArray(slots)) fail('Slots must be an array.');
  const seen = new Set();
  const result = slots.map(slot => {
    if (!Number.isInteger(slot.maxCapacity) || slot.maxCapacity < 1) fail('Maximum capacity must be a positive integer.');
    const old = slot._id ? existing.find(item => String(item._id) === String(slot._id)) : null;
    if (slot._id && !old) fail('Unknown slot ID.');
    if (old && seen.has(String(old._id))) fail('Duplicate slot ID.');
    if (old) seen.add(String(old._id));
    if (!old && slot.assignedStudentCount !== undefined && slot.assignedStudentCount !== 0) fail('New slots must have zero assigned students. Counts are managed automatically by schedule assignments.');
    const count = old ? old.assignedStudentCount ?? 0 : 0;
    if (!Number.isInteger(count) || count < 0) fail('Assigned student count must be a non-negative integer.');
    if (slot.maxCapacity < count) fail('Maximum capacity cannot be below assigned students.');
    const { major, ...details } = slot;
    return { ...details, major: normalizeSlotMajor(major ?? old?.major ?? (old ? legacyMajor : undefined)), tutorialNumber: slot.componentType === 'lecture' ? undefined : slot.tutorialNumber?.trim(), assignedStudentCount: count, remainingCapacity: slot.maxCapacity - count };
  });
  const removedAssignedSlot = existing.find(slot => slot.assignedStudentCount > 0 && !seen.has(String(slot._id)));
  if (removedAssignedSlot) fail(`Cannot remove ${removedAssignedSlot.componentType || 'slot'} group ${removedAssignedSlot.groupNumber || '?'} (${removedAssignedSlot._id}): ${removedAssignedSlot.assignedStudentCount} students are assigned. Move those assignments first.`);
  return result;
}

// Req 22: create a course offering and its lecture, tutorial and lab slots
export const createCourseOffering = async (req, res) => {
  try {
    const { course, term, academicYear, season, assignedInstructors, eligibleMajorGroups, selectedSemesters, selectedMajors, isPublished, slots } = req.body;
    
    const setup = await validateOfferingSetup({ courseId: course, termId: term, groups: eligibleMajorGroups, selectedSemesters, selectedMajors, season, academicYear });
    const courseRecord = setup.course;
    const effectiveMajorGroups = setup.eligibleMajorGroups;
    validateSlotComponents(courseRecord, slots || []);
    const componentError = requiredOfferingComponentsError(courseRecord, slots);
    if (componentError) return res.status(400).json({ message: componentError });
    if (await CourseOffering.exists({ course, term })) {
      return res.status(409).json({ message: 'Course offering already exists for this term.' });
    }

    for (const slot of capacitySlots(slots || [])) {
      const message = offeringSlotDetailsError(slot, courseRecord, effectiveMajorGroups);
      if (message) return res.status(400).json({ message });
    }

    // Validate Slot Collisions
    if (slots && slots.length > 0) {
      const conflict = await validateSlots(term, slots, null, effectiveMajorGroups);
      if (conflict) {
        return res.status(400).json({ message: conflict });
      }
    }

    const newOffering = new CourseOffering({
      course,
      term,
      academicYear: setup.term.academicYear,
      season: setup.term.season,
      assignedInstructors,
      eligibleMajorGroups: effectiveMajorGroups,
      isPublished,
      slots: capacitySlots(slots || [])
    });

    await mongoose.connection.transaction(async session => {
      // Serialize competing room/instructor reservations across offerings in this term.
      const lock = await AcademicTerm.updateOne({ _id: term }, { $inc: { __v: 1 } }, { session });
      if (!lock.matchedCount) { const error = new Error('Academic term not found.'); error.status = 404; throw error; }
      const conflict = await validateSlots(term, newOffering.slots.toObject(), null, effectiveMajorGroups, session);
      if (conflict) { const error = new Error(conflict); error.status = 400; throw error; }
      await newOffering.save({ session });
    });
    res.status(201).json(newOffering);
  } catch (error) {
    res.status(error.code === 11000 ? 409 : error.name === 'ValidationError' || error.name === 'CastError' ? 400 : error.status || 500).json({ message: error.status || ['ValidationError', 'CastError'].includes(error.name) ? error.message : 'Error creating course offering', ...(error.fields ? { fields: error.fields } : {}) });
  }
};

// Req 23: view course offerings for an academic term and select an offering to view all of its details and slots
export const getCourseOfferingsByTerm = async (req, res) => {
  try {
    const { termId } = req.params;
    const offerings = await CourseOffering.find({ term: termId })
      .populate('course')
      .populate('term')
      .populate('assignedInstructors');
    res.status(200).json(offerings);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching course offerings', error: error.message });
  }
};

export const getAllCourseOfferings = async (req, res) => {
  try {
    const offerings = await CourseOffering.find().select('course term');
    res.status(200).json(offerings);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching all course offerings', error: error.message });
  }
};

export const getCourseOfferingById = async (req, res) => {
  try {
    const offering = await CourseOffering.findById(req.params.id)
      .populate('course')
      .populate('term')
      .populate('assignedInstructors');
    if (!offering) return res.status(404).json({ message: 'Offering not found' });
    res.status(200).json(offering);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching course offering', error: error.message });
  }
};

// Helper function to validate slot collisions
async function validateSlots(termId, slots, excludeOfferingId = null, eligibleMajorGroups = [], session = null) {
  const query = { term: termId };
  if (excludeOfferingId) {
    query._id = { $ne: excludeOfferingId };
  }
  const [otherOfferings, instructors] = await Promise.all([
    CourseOffering.find(query).populate('course').session(session),
    Instructor.find().select('fullName name email').session(session).lean(),
  ]);
  const aliases = new Map();
  for (const person of instructors) {
    for (const value of [person.fullName, person.name, person.email, String(person._id)]) {
      if (value) aliases.set(offeringResourceKey(value), String(person._id));
    }
  }
  const identity = slot => ({ ...slot, instructorKey: aliases.get(offeringResourceKey(slot.instructor)) || offeringResourceKey(slot.instructor) });
  
  const otherSlots = [];
  otherOfferings.forEach(off => {
    if (off.slots) {
      off.slots.forEach(slot => otherSlots.push({ ...slot.toObject(), courseCode: off.course?.code,
        eligibleMajorGroups: off.eligibleMajorGroups?.length ? off.eligibleMajorGroups : defaultOfferingGroups(off.course) }));
    }
  });

  return offeringSlotConflictError(slots.map(identity), otherSlots.map(identity), eligibleMajorGroups);
}

// Req 25: update a course offering or one of its lecture, tutorial or lab slots
export const updateCourseOffering = async (req, res) => {
  try {
    const { id } = req.params;
    const { assignedInstructors, eligibleMajorGroups, selectedSemesters, selectedMajors, isPublished, slots } = req.body;
    
    const offering = await CourseOffering.findById(id);
    if (!offering) return res.status(404).json({ message: 'Offering not found' });
    // Compare the exact stored snapshot, including fields from older slot schemas.
    const storedOffering = await CourseOffering.collection.findOne({ _id: offering._id }, { projection: { slots: 1 } });
    if (!storedOffering) return res.status(409).json({ message: 'Offering changed during editing. Reload and try again.' });
    const originalSlots = storedOffering.slots;
    if (req.body.course !== undefined && String(req.body.course) !== String(offering.course)) return res.status(400).json({ message: 'The course cannot be changed on an existing offering.' });

    if (req.body.updatedAt && new Date(req.body.updatedAt).getTime() !== offering.updatedAt.getTime()) return res.status(409).json({ message: 'Offering changed. Reload before editing.' });
    const targetTermId = req.body.term ?? offering.term;
    const targetTerm = await AcademicTerm.findById(targetTermId);
    if (!targetTerm) return res.status(404).json({ message: 'Academic term not found.' });
    const changingTerm = String(targetTerm._id) !== String(offering.term);
    if (changingTerm) {
      const hasAssignedStudents = offering.slots.some(slot => slot.assignedStudentCount > 0);
      const hasScheduleReferences = await Schedule.exists({ 'assignedSlots.courseOffering': id });
      const hasTemplateReferences = await ScheduleTemplate.exists({ 'slots.courseOffering': id });
      if (hasAssignedStudents || hasScheduleReferences || hasTemplateReferences) {
        return res.status(409).json({ message: 'Cannot change the academic term while students, schedules or schedule templates reference this offering.' });
      }
      const duplicate = await CourseOffering.exists({ _id: { $ne: id }, course: offering.course, term: targetTerm._id });
      if (duplicate) return res.status(409).json({ message: 'This course already has an offering in the selected academic term.' });
    }
    const setup = await validateOfferingSetup({ courseId: offering.course, termId: targetTermId,
      groups: eligibleMajorGroups !== undefined ? eligibleMajorGroups : selectedSemesters !== undefined || selectedMajors !== undefined ? undefined : offering.eligibleMajorGroups,
      selectedSemesters, selectedMajors,
      season: req.body.season, academicYear: req.body.academicYear, allowDeletedCourse: true });
    const effectiveMajorGroups = setup.eligibleMajorGroups;
    // Narrowing eligibility must not invalidate existing assignments or saved schedules.
    const covered = (groups, major, semester) => groups.some(group => Number(group.semester) === Number(semester) && (group.major === 'Both' || group.major === major));
    const removesCohort = offering.eligibleMajorGroups.some(group =>
      (group.major === 'Both' ? ['CS', 'DMET'] : [group.major]).some(major => !covered(effectiveMajorGroups, major, group.semester)));
    if (removesCohort) {
      const [scheduleReference, templateReference] = await Promise.all([
        Schedule.exists({ 'assignedSlots.courseOffering': id }),
        ScheduleTemplate.exists({ 'slots.courseOffering': id }),
      ]);
      if (offering.slots.some(slot => slot.assignedStudentCount > 0) || scheduleReference || templateReference) {
        return res.status(409).json({ message: 'Cannot remove eligible major/semester groups while students, schedules or schedule templates reference this offering. Move or remove those references first.' });
      }
    }
    // Eligibility-only changes can introduce a group conflict without changing slot times.
    const collisionSlots = slots === undefined ? originalSlots : capacitySlots(slots, offering.slots, defaultSlotMajor(offering.eligibleMajorGroups));
    const groupConflict = await validateSlots(targetTerm._id, collisionSlots, id, effectiveMajorGroups);
    if (groupConflict) return res.status(400).json({ message: groupConflict });
    // Term-only updates retain their slots and must validate them in the destination.
    if (slots !== undefined || changingTerm) {
      const effectiveSlots = slots === undefined ? capacitySlots(originalSlots, originalSlots, defaultSlotMajor(offering.eligibleMajorGroups)) : capacitySlots(slots, offering.slots, defaultSlotMajor(offering.eligibleMajorGroups));
      validateSlotComponents(setup.course, effectiveSlots);
        for (const slot of effectiveSlots) {
        const message = offeringSlotDetailsError(slot, setup.course, effectiveMajorGroups, true);
        if (message) return res.status(400).json({ message });
      }
      const snapshotFields = ['major', 'componentType', 'groupNumber', 'tutorialNumber', 'day', 'startTime', 'endTime', 'room'];
      for (const old of originalSlots) {
        const next = effectiveSlots.find(slot => String(slot._id) === String(old._id));
        if (next && next.major === old.major && snapshotFields.every(field => (next[field] ?? '') === (old[field] ?? ''))) continue;
        const [scheduleReference, templateReference] = await Promise.all([
          Schedule.exists({ assignedSlots: { $elemMatch: { courseOffering: id, slotId: old._id } } }),
          ScheduleTemplate.exists({ slots: { $elemMatch: { courseOffering: id, slotId: old._id } } }),
        ]);
        if (!next && (old.assignedStudentCount > 0 || scheduleReference || templateReference)) {
          return res.status(409).json({ message: `Cannot remove ${old.componentType} group ${old.groupNumber} (${old._id}): this slot is referenced by ${scheduleReference ? 'a student schedule' : 'a schedule template'}. Remove or replace those references first; a zero assigned count does not mean the slot is unused.` });
        }
      }
      offering.slots = effectiveSlots;
    }

    if (assignedInstructors) offering.assignedInstructors = assignedInstructors;
    offering.eligibleMajorGroups = effectiveMajorGroups;
    if (changingTerm) {
      offering.term = targetTerm._id;
      offering.academicYear = targetTerm.academicYear;
      offering.season = targetTerm.season;
    }
    
    // Req 27: Unpublishing is blocked when it would invalidate an active or processed schedule
    if (isPublished !== undefined) {
      if (isPublished === false && offering.isPublished === true) {
        const activeSchedule = await Schedule.findOne({
          'assignedSlots.courseOffering': id,
          status: { $in: ['Draft', 'Ready for Student Review', 'Processed'] }
        });
        if (activeSchedule) {
          return res.status(400).json({ message: 'Cannot unpublish: This offering is currently part of an active or processed student schedule.' });
        }
      }
      offering.isPublished = isPublished;
    }

    // Assignment writes update timestamps too: reject any change since this read.
    // Submitted slots were validated before Mongoose generated IDs for new subdocuments.
    // Revalidating those IDs against the old snapshot would reject every newly added slot.
    // Metadata-only edits still validate the existing capacity counters here.
    if (slots === undefined) offering.slots = capacitySlots(offering.slots.toObject(), originalSlots, defaultSlotMajor(offering.eligibleMajorGroups));
    for (const slot of offering.slots) {
      const message = offeringSlotDetailsError(slot, setup.course, effectiveMajorGroups);
      if (message) return res.status(400).json({ message });
    }
    await offering.validate();
    const session = await mongoose.startSession();
    let updated;
    try {
      await session.withTransaction(async () => {
        const lock = await AcademicTerm.updateOne({ _id: targetTerm._id }, { $inc: { __v: 1 } }, { session });
        if (!lock.matchedCount) { const error = new Error('Academic term not found.'); error.status = 404; throw error; }
        const conflict = await validateSlots(targetTerm._id, offering.slots.toObject(), id, effectiveMajorGroups, session);
        if (conflict) { const error = new Error(conflict); error.status = 400; throw error; }
        // Read and write dependent snapshots in the same transaction as the offering.
        const replacements = new Map(offering.slots.map(slot => [String(slot._id), slot]));
        const fields = ['major', 'componentType', 'groupNumber', 'tutorialNumber', 'day', 'startTime', 'endTime', 'room'];
        for (const [Model, path] of [[Schedule, 'assignedSlots'], [ScheduleTemplate, 'slots']]) {
          const documents = await Model.find({ [`${path}.courseOffering`]: id }).session(session);
          for (const document of documents) {
            const before = document[path].toObject();
            const referencedMajor = Model === ScheduleTemplate ? document.major : (await User.findById(document.student).select('major').session(session))?.major;
            const after = before.map(slot => {
              if (String(slot.courseOffering) !== id) return slot;
              const replacement = replacements.get(String(slot.slotId));
              if (replacement && normalizeSlotMajor(replacement.major) !== (normalizeSlotMajor(slot.major) || 'Both') && (!referencedMajor || !slotAllowsMajor(replacement, referencedMajor))) {
                const error = new Error('Cannot change slot major while it is referenced by an ineligible schedule or template. Move those references first.'); error.status = 409; throw error;
              }
              if (!replacement) { const error = new Error('Cannot remove a referenced slot.'); error.status = 409; throw error; }
              if ((Model === ScheduleTemplate || document.scheduleType === 'Standard') && document.studyGroup && !sameOfferingGroup(replacement.groupNumber, document.studyGroup)) {
                const error = new Error('Slot group must still match its referenced template or student schedule. Move references first.'); error.status = 409; throw error;
              }
              if (Model === Schedule && document.scheduleType === 'Standard' && document.tutorialNumber && replacement.componentType !== 'lecture' && !sameTutorial(replacement.tutorialNumber, document.tutorialNumber)) {
                const error = new Error('Cannot change tutorial number while this slot is assigned to a student in another tutorial. Move assignments first.'); error.status = 409; throw error;
              }
              return { ...slot, ...Object.fromEntries(fields.map(field => [field, replacement[field]])) };
            });
            const changed = after.map((slot, index) => fields.some(field => slot[field] !== before[index][field]));
            for (let i = 0; i < after.length; i++) {
              for (let j = i + 1; j < after.length; j++) {
                if (!(changed[i] || changed[j])) continue;
                const left = after[i], right = after[j];
                if (meetingsOverlap(left, right) && (Model === Schedule || tracksAttendTogether(left, right))) {
                  const error = new Error('Slot update would create a timetable conflict in an affected student schedule or schedule template.');
                  error.status = 400;
                  throw error;
                }
              }
            }
            if (changed.some(Boolean)) {
              // Avoid schedule lifecycle hooks: this edits meeting details, not workflow status.
              await Model.updateOne({ _id: document._id }, { $set: { [path]: after }, $inc: { __v: 1 } }, { session, runValidators: true });
            }
          }
        }
        if (originalSlots.some(old => {
          const next = replacements.get(String(old._id));
          return next && (next.groupNumber !== old.groupNumber || next.tutorialNumber !== old.tutorialNumber || next.componentType !== old.componentType || next.major !== old.major);
        })) {
          const templates = await ScheduleTemplate.find({ 'slots.courseOffering': offering._id }).select('slots major').session(session).lean();
          for (const template of templates) {
            const conflict = exclusiveGroupConflict(template.slots.filter(slot => String(slot.courseOffering) === id), templates.filter(other => String(other._id) !== String(template._id)), template.major);
            if (conflict) { const error = new Error(conflict); error.status = 409; throw error; }
          }
        }
        const storedUpdate = await CourseOffering.collection.findOneAndUpdate(
          { _id: offering._id, updatedAt: offering.updatedAt, $expr: { $eq: ['$slots', { $literal: originalSlots }] } },
          { $set: { slots: offering.slots.toObject(), assignedInstructors: offering.assignedInstructors,
            eligibleMajorGroups: offering.eligibleMajorGroups, isPublished: offering.isPublished,
            term: offering.term, academicYear: offering.academicYear, season: offering.season, updatedAt: new Date() } },
          { returnDocument: 'after', session }
        );
        if (!storedUpdate) { const error = new Error('Offering changed during editing. Reload and try again.'); error.status = 409; throw error; }
        updated = CourseOffering.hydrate(storedUpdate);
      });
    } finally { await session.endSession(); }
    res.status(200).json(updated);
  } catch (error) {
    res.status(error.code === 11000 ? 409 : error.name === 'ValidationError' || error.name === 'CastError' ? 400 : error.status || 500).json({ message: error.status || ['ValidationError', 'CastError'].includes(error.name) ? error.message : 'Error updating course offering', ...(error.fields ? { fields: error.fields } : {}) });
  }
};

// Req 26: delete a course offering or one of its lecture, tutorial or lab slots
export const deleteCourseOffering = async (req, res) => {
  try {
    const offering = await CourseOffering.findById(req.params.id);
    if (!offering) return res.status(404).json({ message: 'Offering not found' });

    // An offering with assigned students cannot be deleted
    // Check slot level assignedStudentCount
    const hasAssignedStudentsInSlots = offering.slots.some(slot => slot.assignedStudentCount > 0);
    
    if (hasAssignedStudentsInSlots) {
      return res.status(400).json({ message: 'Cannot delete offering because students are assigned to it or its slots.' });
    }

    const [scheduleReference, templateReference] = await Promise.all([
      Schedule.exists({ 'assignedSlots.courseOffering': offering._id }),
      ScheduleTemplate.exists({ 'slots.courseOffering': offering._id }),
    ]);
    if (scheduleReference || templateReference) return res.status(409).json({ message: 'Cannot delete offering: student schedules or schedule templates still reference it. Remove or replace those references first.' });
    const stored = await CourseOffering.collection.findOne({ _id: offering._id }, { projection: { slots: 1 } });
    const deleted = stored && await CourseOffering.collection.findOneAndDelete({ _id: offering._id, updatedAt: offering.updatedAt, $expr: { $eq: ['$slots', { $literal: stored.slots }] } });
    if (!deleted) return res.status(409).json({ message: 'Offering changed during deletion. Reload and try again.' });
    res.status(200).json({ message: 'Offering deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting course offering', error: error.message });
  }
};
