import { validateSlotMajors } from '../utils/slotMajor.js';
import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
export function validateSlotComponents(course, slots = []) {
  for (const slot of slots) {
    if (!['lecture', 'tutorial', 'lab'].includes(slot.componentType) || !(course?.[slot.componentType + 'Hours'] > 0)) {
      const error = new Error(`Cannot add ${slot.componentType} slots: this course has zero hours for that component.`);
      error.status = 400;
      throw error;
    }
  }
}

function resolvedEligibilityGroups(groups, course) {
  if (Array.isArray(groups) && groups.length) return groups;
  return [{
    major: ['CS', 'DMET'].includes(course?.major) ? course.major : 'Both',
    semester: course?.recommendedSemester || 1,
  }];
}
import Schedule from '../models/Schedule.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import { validateSemesterSeason } from '../utils/semesterSeason.js';

async function validateOfferingSemester(termId, courseId, groups = [], requestedSeason) {
  const term = await AcademicTerm.findById(termId);
  if (!term) { const error = new Error('Academic term not found.'); error.status = 404; throw error; }
  if (requestedSeason && requestedSeason !== term.season) { const error = new Error('Offering season must match the selected term.'); error.status = 400; throw error; }
  for (const group of groups) validateSemesterSeason(Number(group.semester), term.season);
  if (!groups.length) {
    const course = await Course.findById(courseId);
    if (course && ['Winter', 'Spring'].includes(course.offeringSeason)) validateSemesterSeason(course.recommendedSemester, term.season);
  }
}



// New slots accept an initial assigned count; edits preserve counts already owned by scheduling.
export function capacitySlots(slots, existing = []) {
  const fail = message => { const error = new Error(message); error.status = 400; throw error; };
  if (!Array.isArray(slots)) fail('Slots must be an array.');
  const seen = new Set();
  const result = slots.map(slot => {
    if (!Number.isInteger(slot.maxCapacity) || slot.maxCapacity < 1) fail('Maximum capacity must be a positive integer.');
    const old = slot._id ? existing.find(item => String(item._id) === String(slot._id)) : null;
    if (slot._id && !old) fail('Unknown slot ID.');
    if (old && seen.has(String(old._id))) fail('Duplicate slot ID.');
    if (old) seen.add(String(old._id));
    const count = old ? old.assignedStudentCount ?? 0 : slot.assignedStudentCount ?? 0;
    if (!Number.isInteger(count) || count < 0) fail('Assigned student count must be a non-negative integer.');
    if (slot.maxCapacity < count) fail('Maximum capacity cannot be below assigned students.');
    return { ...slot, assignedStudentCount: count, remainingCapacity: slot.maxCapacity - count };
  });
  const removedAssignedSlot = existing.find(slot => slot.assignedStudentCount > 0 && !seen.has(String(slot._id)));
  if (removedAssignedSlot) fail(`Cannot remove ${removedAssignedSlot.componentType || 'slot'} group ${removedAssignedSlot.groupNumber || '?'} (${removedAssignedSlot._id}): ${removedAssignedSlot.assignedStudentCount} students are assigned. Move those assignments first.`);
  return result;
}

// Req 22: create a course offering and its lecture, tutorial and lab slots
export const createCourseOffering = async (req, res) => {
  try {
    const { course, term, academicYear, season, assignedInstructors, eligibleMajorGroups, isPublished, slots } = req.body;
    
    const courseRecord = await Course.findById(course);
    const effectiveMajorGroups = resolvedEligibilityGroups(eligibleMajorGroups, courseRecord);
    await validateOfferingSemester(term, course, effectiveMajorGroups, season);
    validateSlotComponents(courseRecord, slots || []);
    validateSlotMajors(slots || [], [], effectiveMajorGroups);
    if (await CourseOffering.exists({ course, term })) {
      return res.status(409).json({ message: 'Course offering already exists for this term.' });
    }

    // Validate Slot Collisions
    if (slots && slots.length > 0) {
      const conflict = await validateSlots(term, slots);
      if (conflict) {
        return res.status(400).json({ message: conflict });
      }
    }

    const newOffering = new CourseOffering({
      course,
      term,
      academicYear,
      season,
      assignedInstructors,
      eligibleMajorGroups: effectiveMajorGroups,
      isPublished,
      slots: capacitySlots(slots || [])
    });

    await newOffering.save();
    res.status(201).json(newOffering);
  } catch (error) {
    res.status(error.code === 11000 ? 409 : error.name === 'ValidationError' || error.name === 'CastError' ? 400 : error.status || 500).json({ message: error.status ? error.message : 'Error creating course offering' });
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
async function validateSlots(termId, slots, excludeOfferingId = null) {
  const query = { term: termId };
  if (excludeOfferingId) {
    query._id = { $ne: excludeOfferingId };
  }
  const otherOfferings = await CourseOffering.find(query);
  
  const otherSlots = [];
  otherOfferings.forEach(off => {
    if (off.slots) {
      off.slots.forEach(slot => otherSlots.push(slot));
    }
  });

  for (let i = 0; i < slots.length; i++) {
    const newSlot = slots[i];
    
    // Internal Collision Check
    for (let j = i + 1; j < slots.length; j++) {
      const internal = slots[j];
      const overlaps = internal.day === newSlot.day && internal.startTime < newSlot.endTime && newSlot.startTime < internal.endTime;
      if (overlaps) {
        if (internal.room === newSlot.room) {
          return `Internal Conflict: Room ${newSlot.room} is assigned multiple times on ${newSlot.day} at ${newSlot.startTime}.`;
        }
        if (internal.instructor && newSlot.instructor && internal.instructor === newSlot.instructor) {
          return `Internal Conflict: Instructor ${newSlot.instructor} is assigned multiple times on ${newSlot.day} at ${newSlot.startTime}.`;
        }
        
        // Check: Same tutorial number can't have tut and lab at the same time
        if (internal.tutorialNumber && newSlot.tutorialNumber && internal.tutorialNumber === newSlot.tutorialNumber) {
          return `Internal Conflict: Tutorial ${newSlot.tutorialNumber} is scheduled for both a tutorial and a lab on ${newSlot.day} at ${newSlot.startTime}.`;
        }
        
        // Check: Tut/lab cannot overlap with a lecture of the SAME group
        if (internal.groupNumber === newSlot.groupNumber) {
          if ((internal.componentType === 'lecture' && newSlot.componentType !== 'lecture') || 
              (internal.componentType !== 'lecture' && newSlot.componentType === 'lecture')) {
            return `Internal Conflict: A tutorial/lab for Group ${newSlot.groupNumber} overlaps with its own lecture on ${newSlot.day} at ${newSlot.startTime}.`;
          }
        }
      }
    }

    // External DB Collision Check
    for (const other of otherSlots) {
      const overlaps = other.day === newSlot.day && other.startTime < newSlot.endTime && newSlot.startTime < other.endTime;
      if (overlaps) {
        if (other.room === newSlot.room) {
          return `Conflict: Room ${newSlot.room} is already occupied on ${newSlot.day} at ${newSlot.startTime} by another course.`;
        }
        if (other.instructor && newSlot.instructor && other.instructor === newSlot.instructor) {
          return `Conflict: Instructor ${newSlot.instructor} is already scheduled on ${newSlot.day} at ${newSlot.startTime} in another course.`;
        }
      }
    }
  }
  
  return null;
}

// Req 25: update a course offering or one of its lecture, tutorial or lab slots
export const updateCourseOffering = async (req, res) => {
  try {
    const { id } = req.params;
    const { assignedInstructors, eligibleMajorGroups, isPublished, slots } = req.body;
    
    const offering = await CourseOffering.findById(id);
    if (!offering) return res.status(404).json({ message: 'Offering not found' });
    const originalSlots = offering.slots.toObject();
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
    const effectiveMajorGroups = resolvedEligibilityGroups(eligibleMajorGroups ?? offering.eligibleMajorGroups, await Course.findById(offering.course));
    await validateOfferingSemester(targetTerm._id, offering.course, effectiveMajorGroups, targetTerm.season);
    if (slots === undefined) validateSlotMajors(originalSlots, originalSlots, effectiveMajorGroups);
    // Term-only updates retain their slots and must validate them in the destination.
    if (slots !== undefined || changingTerm) {
      const effectiveSlots = slots === undefined ? originalSlots : capacitySlots(slots, offering.slots);
      validateSlotComponents(await Course.findById(offering.course), effectiveSlots);
      validateSlotMajors(effectiveSlots, originalSlots, effectiveMajorGroups);
      const conflict = await validateSlots(targetTerm._id, effectiveSlots, id);
      if (conflict) {
        return res.status(400).json({ message: conflict });
      }

      const snapshotFields = ['componentType', 'groupNumber', 'tutorialNumber', 'day', 'startTime', 'endTime', 'room'];
      for (const old of originalSlots) {
        const next = effectiveSlots.find(slot => String(slot._id) === String(old._id));
        if (next && next.major === old.major && snapshotFields.every(field => (next[field] ?? '') === (old[field] ?? ''))) continue;
        const [scheduleReference, templateReference] = await Promise.all([
          Schedule.exists({ assignedSlots: { $elemMatch: { courseOffering: id, slotId: old._id } } }),
          ScheduleTemplate.exists({ slots: { $elemMatch: { courseOffering: id, slotId: old._id } } }),
        ]);
        if (next && next.major !== old.major && (old.assignedStudentCount > 0 || scheduleReference || templateReference)) {
          return res.status(409).json({ message: 'Cannot change the major of a slot used by students or schedule templates. Move those references first.' });
        }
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
    await offering.validate();
    const session = await mongoose.startSession();
    let updated;
    try {
      await session.withTransaction(async () => {
        // Read and write dependent snapshots in the same transaction as the offering.
        const replacements = new Map(offering.slots.map(slot => [String(slot._id), slot]));
        const fields = ['componentType', 'groupNumber', 'day', 'startTime', 'endTime', 'room'];
        for (const [Model, path] of [[Schedule, 'assignedSlots'], [ScheduleTemplate, 'slots']]) {
          const documents = await Model.find({ [`${path}.courseOffering`]: id }).session(session);
          for (const document of documents) {
            const before = document[path].toObject();
            const after = before.map(slot => {
              if (String(slot.courseOffering) !== id) return slot;
              const replacement = replacements.get(String(slot.slotId));
              if (!replacement) { const error = new Error('Cannot remove a referenced slot.'); error.status = 409; throw error; }
              return { ...slot, ...Object.fromEntries(fields.map(field => [field, replacement[field]])) };
            });
            const changed = after.map((slot, index) => fields.some(field => slot[field] !== before[index][field]));
            for (let i = 0; i < after.length; i++) {
              for (let j = i + 1; j < after.length; j++) {
                if (!(changed[i] || changed[j])) continue;
                const left = after[i], right = after[j];
                if (left.day === right.day && left.startTime < right.endTime && right.startTime < left.endTime) {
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
        updated = await CourseOffering.findOneAndUpdate(
          { _id: id, updatedAt: offering.updatedAt, slots: originalSlots },
          { $set: { slots: offering.slots.toObject(), assignedInstructors: offering.assignedInstructors,
            eligibleMajorGroups: offering.eligibleMajorGroups, isPublished: offering.isPublished,
            term: offering.term, academicYear: offering.academicYear, season: offering.season } },
          { returnDocument: 'after', runValidators: true, session }
        );
        if (!updated) { const error = new Error('Offering changed during editing. Reload and try again.'); error.status = 409; throw error; }
      });
    } finally { await session.endSession(); }
    res.status(200).json(updated);
  } catch (error) {
    res.status(error.code === 11000 ? 409 : error.name === 'ValidationError' || error.name === 'CastError' ? 400 : error.status || 500).json({ message: error.status || ['ValidationError', 'CastError'].includes(error.name) ? error.message : 'Error updating course offering' });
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
    const deleted = await CourseOffering.findOneAndDelete({ _id: offering._id, updatedAt: offering.updatedAt, slots: offering.slots.toObject() });
    if (!deleted) return res.status(409).json({ message: 'Offering changed during deletion. Reload and try again.' });
    res.status(200).json({ message: 'Offering deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting course offering', error: error.message });
  }
};
