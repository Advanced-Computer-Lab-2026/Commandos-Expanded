const Schedule = require('../models/Schedule');

export async function viewSchedule(userId, studentId, role) {
  try {
    // 1. Fetch the schedule using the correct field name 'student'
    const schedule = await Schedule.findOne({ student: studentId });

    if (!schedule) {
      throw new Error('SCHEDULE_NOT_FOUND');
    }

    // 2. SECURITY CHECK: Who is allowed to see this?

    // Staff (Admins, Advisors, Coordinators) get a "Fast Pass"
    const isStaff = ['Administrator', 'Advisor', 'Coordinator'].includes(role);

    if (!isStaff) {
      // If they aren't staff, they MUST be the owner of the schedule
      // Use .toString() to avoid the "malfunctioning" objectId comparison
      if (userId.toString() !== studentId.toString()) {
        throw new Error('FORBIDDEN');
      }
    }

    // 3. PERMISSION LOGIC: Which VERSION can they see?
    const isProcessed = schedule.status === 'Processed';
    const isReadyForStudentReview = schedule.status === 'Ready for Student Review';
    const hasNoValidationIssues = !schedule.validationIssues || schedule.validationIssues.length === 0;

    // Normal Students only see Processed
    if (role === 'Normal Student' && !isProcessed) {
      throw new Error('NOT_AVAILABLE');
    }

    // Advising Students see Processed OR (Review-Ready + Validated)
    if (role === 'Advising Student') {
      const canSee = isProcessed || (isReadyForStudentReview && hasNoValidationIssues);
      if (!canSee) {
        throw new Error('NOT_AVAILABLE');
      }
    }

    // 4. SUCCESS: Return the object itself
    return schedule;

  } catch (error) {
    // Re-throw the error so the Controller can catch it and send the right status code
    throw error;
  }
}
