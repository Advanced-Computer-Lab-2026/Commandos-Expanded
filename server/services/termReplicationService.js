import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Replicate term course offerings from a source term to a target term.
 * Source term is resolved by academicYear + season. Target term is selected by ID.
 * Copies all slot data (days, times, rooms, max capacities) while:
 * - Skipping offerings that already exist in the target term
 * - Detecting room/instructor/timetable conflicts
 * - Excluding students and historical data (assignedStudentCount: 0)
 * - Creating unpublished drafts for Administrator review/publishing
 * @param {Object} data - Replication data
 * @param {string} data.sourceAcademicYear - Source academic year (e.g., '2026/2027')
 * @param {string} data.sourceSeason - Source season (e.g., 'Winter')
 * @param {string} data.targetTermId - Target term ID
 * @returns {Promise<Object>} Replication result
 */
export async function replicateTerm({ sourceAcademicYear, sourceSeason, targetTermId }) {
  // Find source term
  const sourceTerm = await AcademicTerm.findOne({
    academicYear: sourceAcademicYear,
    season: sourceSeason,
  }).lean();

  if (!sourceTerm) {
    throw new ApiError(404, 'No academic term found for the given source academic year and season.');
  }

  // Find target term
  const targetTerm = await AcademicTerm.findById(targetTermId);
  if (!targetTerm) {
    throw new ApiError(404, 'Target academic term not found.');
  }

  // Ensure source and target are different
  if (sourceTerm._id.toString() === targetTerm._id.toString()) {
    const error = new Error('Source and target terms must be different.');
    error.status = 400;
    throw error;
  }

  // Find all course offerings from the source term
  const sourceOfferings = await CourseOffering.find({
    academicYear: sourceAcademicYear,
    season: sourceSeason,
    term: sourceTerm._id,
  }).lean();

  const results = [];
  let copied = 0;
  let skipped = 0;
  let conflicted = 0;

  for (const sourceOffering of sourceOfferings) {
    // Check if an offering already exists in the target term for this course
    const existingOffering = await CourseOffering.findOne({
      course: sourceOffering.course,
      term: targetTerm._id,
    }).lean();

    if (existingOffering) {
      // Offering already exists in target term - skip it
      skipped++;
      results.push({
        sourceId: sourceOffering._id,
        targetId: existingOffering._id,
        action: 'skipped',
        message: 'Offering already exists in target term.',
      });
      continue;
    }

    // Build new slots from source offering data
    const newSlots = sourceOffering.slots.map((slot) => ({
      componentType: slot.componentType,
      major: slot.major,
      groupNumber: slot.groupNumber,
      tutorialNumber: slot.tutorialNumber,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room,
      maxCapacity: slot.maxCapacity,
      assignedStudentCount: 0, // NOT copied per requirements - students excluded
      remainingCapacity: slot.maxCapacity, // Recalculate from max capacity
      instructor: slot.instructor,
    }));

    // Check for instructor conflicts within the new offering's slots
    let instructorConflict = false;
    const instructorCounts = {};
    for (const slot of newSlots) {
      if (slot.instructor) {
        instructorCounts[slot.instructor] = (instructorCounts[slot.instructor] || 0) + 1;
        if (instructorCounts[slot.instructor] > 1) {
          instructorConflict = true;
        }
      }
    }
    // Also check against existing offerings in the target term
    if (!instructorConflict) {
      for (const slot of newSlots) {
        if (slot.instructor) {
          const instructorConflictOffering = await CourseOffering.findOne({
            term: targetTerm._id,
            'slots.instructor': slot.instructor,
          }).lean();
          if (instructorConflictOffering) {
            instructorConflict = true;
            break;
          }
        }
      }
    }

    // Check for room conflicts within the new offering's slots
    let roomConflict = false;
    const roomCounts = {};
    for (const slot of newSlots) {
      if (slot.room) {
        roomCounts[slot.room] = (roomCounts[slot.room] || 0) + 1;
        if (roomCounts[slot.room] > 1) {
          roomConflict = true;
        }
      }
    }
    // Also check against existing offerings in the target term
    if (!roomConflict) {
      for (const slot of newSlots) {
        if (slot.room) {
          const roomConflictOffering = await CourseOffering.findOne({
            term: targetTerm._id,
            'slots.room': slot.room,
          }).lean();
          if (roomConflictOffering) {
            roomConflict = true;
            break;
          }
        }
      }
    }

    // Check for timetable conflicts within the new offering's slots
    let timetableConflict = false;
    for (let i = 0; i < newSlots.length; i++) {
      for (let j = i + 1; j < newSlots.length; j++) {
        const a = newSlots[i];
        const b = newSlots[j];
        // Same day and overlapping times
        if (a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime) {
          // Same component type and same offering group = conflict
          if (a.componentType === b.componentType && a.groupNumber === b.groupNumber) {
            timetableConflict = true;
            break;
          }
          // Lecture overlapping with tutorial/lab for same group
          if (
            a.componentType === 'lecture' && b.componentType !== 'lecture' &&
            a.groupNumber === b.groupNumber
          ) {
            timetableConflict = true;
            break;
          }
          if (
            b.componentType === 'lecture' && a.componentType !== 'lecture' &&
            a.groupNumber === b.groupNumber
          ) {
            timetableConflict = true;
            break;
          }
        }
        // Same instructor double-booked
        if (a.instructor && a.instructor === b.instructor) {
          timetableConflict = true;
          break;
        }
        // Same room double-booked
        if (a.room && a.room === b.room) {
          timetableConflict = true;
          break;
        }
      }
      if (timetableConflict) break;
    }

    // Create new offering in target term as unpublished draft
    const newOffering = new CourseOffering({
      course: sourceOffering.course,
      term: targetTerm._id,
      academicYear: targetTerm.academicYear,
      season: targetTerm.season,
      isPublished: false, // Unpublished draft for Administrator review
      slots: newSlots,
      eligibleMajorGroups: sourceOffering.eligibleMajorGroups,
    });

    await newOffering.save();

    copied++;
    let action = 'copied';
    let message = 'Offering copied successfully.';

    if (instructorConflict || roomConflict || timetableConflict) {
      action = 'conflicted';
      message = 'Room, instructor, or timetable conflict detected. Offering saved as draft for review.';
    }

    results.push({
      sourceId: sourceOffering._id,
      targetId: newOffering._id,
      action,
      message,
    });

    if (instructorConflict || roomConflict || timetableConflict) {
      conflicted++;
    }
  }

  const total = sourceOfferings.length;
  const message = total === 0
    ? 'No offerings to replicate.'
    : 'Term replication completed. ' + copied + ', ' + skipped + ', ' + conflicted + '.';

  return {
    message,
    copied,
    skipped,
    conflicted,
    total,
    results,
    sourceTerm: {
      _id: sourceTerm._id,
      name: sourceTerm.name,
      academicYear: sourceTerm.academicYear,
      season: sourceTerm.season,
    },
    targetTerm: {
      _id: targetTerm._id,
      name: targetTerm.name,
      academicYear: targetTerm.academicYear,
      season: targetTerm.season,
    },
  };
}
