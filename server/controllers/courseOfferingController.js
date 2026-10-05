import CourseOffering from '../models/CourseOffering.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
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


// Req 22: create a course offering and its lecture, tutorial and lab slots
export const createCourseOffering = async (req, res) => {
  try {
    const { course, term, academicYear, season, assignedInstructors, eligibleMajorGroups, isPublished, slots } = req.body;
    
    await validateOfferingSemester(term, course, eligibleMajorGroups, season);
    // Check if it already exists globally for any term
    const existingGlobal = await CourseOffering.findOne({ course });
    if (existingGlobal) {
      if (existingGlobal.term.toString() !== term) {
        return res.status(400).json({ message: 'This course is already assigned to a different academic term and cannot be offered again.' });
      }
      return res.status(400).json({ message: 'Course offering already exists for this term.' });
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
      eligibleMajorGroups,
      isPublished,
      slots: (slots || []).map(slot => {
        // Fallback assignedStudentCount if not provided by frontend (e.g., from CreateOfferingWizard)
        const count = slot.assignedStudentCount || 0;
        return {
          ...slot,
          assignedStudentCount: count,
          remainingCapacity: Math.max(0, slot.maxCapacity - count),
        };
      })
    });

    await newOffering.save();
    res.status(201).json(newOffering);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.status ? error.message : 'Error creating course offering' });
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
    const offerings = await CourseOffering.find().select('course');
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
      if (internal.day === newSlot.day && internal.startTime === newSlot.startTime) {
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
      if (other.day === newSlot.day && other.startTime === newSlot.startTime) {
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

    await validateOfferingSemester(offering.term, offering.course, eligibleMajorGroups ?? offering.eligibleMajorGroups);
    // Validate slots
    if (slots) {
      const conflict = await validateSlots(offering.term, slots, id);
      if (conflict) {
        return res.status(400).json({ message: conflict });
      }

      for (const updatedSlot of slots) {
        if (updatedSlot._id) {
          const existingSlot = offering.slots.id(updatedSlot._id);
          if (existingSlot) {
            // Cannot reduce max capacity below assigned student count
            const currentCount = updatedSlot.assignedStudentCount ?? existingSlot.assignedStudentCount;
            if (updatedSlot.maxCapacity < currentCount) {
              return res.status(400).json({ message: `Cannot reduce max capacity of slot ${existingSlot.groupNumber} below its assigned student count.` });
            }
            updatedSlot.remainingCapacity = updatedSlot.maxCapacity - currentCount;
          }
        } else {
           const count = updatedSlot.assignedStudentCount || 0;
           updatedSlot.remainingCapacity = updatedSlot.maxCapacity - count;
        }
      }
      offering.slots = slots;
    }

    if (assignedInstructors) offering.assignedInstructors = assignedInstructors;
    if (eligibleMajorGroups) offering.eligibleMajorGroups = eligibleMajorGroups;
    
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

    await offering.save();
    res.status(200).json(offering);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.status ? error.message : 'Error updating course offering' });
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

    await CourseOffering.findByIdAndDelete(req.params.id);
    res.status(200).json({ message: 'Offering deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting course offering', error: error.message });
  }
};
