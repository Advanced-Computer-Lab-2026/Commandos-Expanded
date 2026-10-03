import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { getUserProfileService } from '../services/profileService.js';

/**
 * @desc    Get current user profile (Req 4)
 * @route   GET /api/profile/me
 * @access  Private (All authenticated roles)
 */
export const getMyProfile = asyncHandler(async (req, res) => {
  const userId = req.user?._id || req.user?.id;

  if (!userId) {
    throw new ApiError(401, 'Unauthorized: User session not found.');
  }

  const profile = await getUserProfileService(userId);

  res.status(200).json({
    success: true,
    data: profile,
  });
});