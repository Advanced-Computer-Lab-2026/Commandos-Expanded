import { withStudentWorkflows } from './studentWorkflow.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { getCurrentHourPlan } from './studentHourPlanService.js';

export const getUserProfileService = async (userId) => {
  const user = await User.findById(userId)
    .select('-password -resetPasswordOTP -resetPasswordExpires')
    .populate('assignedAdvisor', 'fullName email');

  if (!user) {
    throw new ApiError(404, 'User profile not found.');
  }

  // Base profile visible to all roles
  const profile = {
    _id: user._id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
  };

  // Additional fields applicable only to student profiles
  const isStudent = user.role === 'Normal Student' || user.role === 'Advising Student';
  if (isStudent) {
    profile.studentId = user.studentId || 'N/A';
    profile.studentType = user.studentType || user.role;
    profile.major = user.major || 'Undeclared';
    profile.faculty = user.faculty || 'MET';
    profile.currentSemester = user.currentSemester ?? 'N/A';
    profile.academicStanding = user.academicStanding || 'Good Academic Standing';
    const [workflow] = await withStudentWorkflows([user.toObject()]);
    profile.scheduleStatus = workflow.workflowStatus;
    profile.assignedAdvisor = user.assignedAdvisor
      ? {
          _id: user.assignedAdvisor._id,
          fullName: user.assignedAdvisor.fullName,
          email: user.assignedAdvisor.email,
        }
      : null;
  }
  if (user.role === 'Advising Student') {
    Object.assign(profile, await getCurrentHourPlan(user));
  }

  return profile;
};
