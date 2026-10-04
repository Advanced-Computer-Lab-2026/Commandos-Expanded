import mongoose from 'mongoose';
import Schedule from '../models/Schedule.js';

// Helper to extract and sort course codes for exact matching
function getSortedCourseCodes(schedule) {
    if (!schedule.selectedCourses) return '';
    return schedule.selectedCourses
        .map(c => c.courseCode)
        .sort()
        .join(',');
}

export async function viewSchedule(userId, studentId, role) {
    const queryId = typeof studentId === 'string' ? new mongoose.Types.ObjectId(studentId) : studentId;
    const schedule = await Schedule.findOne({ student: queryId })
      .populate({
        path: 'assignedSlots.course',
        select: 'code'
      });

    if (!schedule) {
        throw new Error('SCHEDULE_NOT_FOUND');
    }

    const isProcessed = schedule.status === 'Processed';

    // Normal Students only see Processed schedules
    if (role === 'Normal Student' && !isProcessed) {
        throw new Error('NOT_AVAILABLE');
    }

    // If the user is a student, they can only see their own schedule
    if (['Normal Student', 'Advising Student'].includes(role)) {
        if (userId.toString() !== studentId.toString()) {
            throw new Error('FORBIDDEN');
        }
    }

    // Map populated course code back to the slot for the frontend
    const formattedSlots = schedule.assignedSlots.map(slot => ({
      ...slot._doc,
      courseCode: slot.course?.code || 'Unknown'
    }));

    return {
      ...schedule._doc,
      assignedSlots: formattedSlots
    };
}

export async function findEligibleSwapGroups(userId) {
    const queryId = typeof userId === 'string' ? new mongoose.Types.ObjectId(userId) : userId;
    const mySchedule = await Schedule.findOne({ student: queryId });
    
    if (!mySchedule) {
        throw new Error('NO_SCHEDULE_FOUND');
    }

    const myCourseSet = getSortedCourseCodes(mySchedule);
    const allSchedules = await Schedule.find({ term: mySchedule.term });

    const eligible = allSchedules.filter(otherSched => {
        // 1. Don't include the student's own schedule
        if (otherSched.student.toString() === userId.toString()) return false;

        // 2. Check if the course set is an exact match
        const otherCourseSet = getSortedCourseCodes(otherSched);
        return myCourseSet === otherCourseSet;
    });

    return eligible;
}
