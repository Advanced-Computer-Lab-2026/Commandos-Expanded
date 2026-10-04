// --- SHARED HELPER ---
function getSortedCourseCodes(schedule) {
    return schedule.selectedCourses
        .map(c => c.courseCode)
        .sort()
        .join(','); // Convert to string for easy comparison
}

// --- REQUIREMENT 31 (View) ---
export async function viewSchedule(userId, studentId, role) {
    const schedule = await Schedule.findOne({ student: studentId });
    const isProcessed = schedule.status === 'Processed';
    
    // Normal Students only see Processed
    if (role === 'Normal Student' && !isProcessed) {
      throw new Error('NOT_AVAILABLE');
    }else{
         return schedule;
}

    }

   

// --- REQUIREMENT 34 (Swap) ---
export async function findEligibleSwapGroups(userId) {
    // 1. Use your "View" logic or a similar query to get the current student's schedule
    const mySchedule = await Schedule.findOne({ student: userId });
    if (!mySchedule) throw new Error('NO_SCHEDULE_FOUND');

    // 2. Get the "Key" (the sorted list of courses)
    const myCourseSet = getSortedCourseCodes(mySchedule);

    // 3. Find all other schedules in the same term
    const allSchedules = await Schedule.find({ term: mySchedule.term });

    // 4. Filter for the "Exact Match"
    const eligible = allSchedules.filter(otherSched => {
        // Don't include yourself in the swap list!
        if (otherSched.student.toString() === userId.toString()) return false;

        const otherCourseSet = getSortedCourseCodes(otherSched);
        return myCourseSet === otherCourseSet; // EXACT MATCH check
    });

    return eligible;
}
