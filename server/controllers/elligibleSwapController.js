export const getEligibleSwapGroups = async (req, res) => {
  // 1. We need the current user's ID to know what courses they have
  const userId = req.user.id;

  try {
    // 2. Call the service to do the heavy lifting (filtering the groups)
    const eligibleGroups = await service.findEligibleSwapGroups(userId);

    // 3. Return the list of groups and their schedules
    res.status(200).json(eligibleGroups);
  } catch (error) {
    // 4. Handle errors (e.g., if the student doesn't even have a schedule yet)
    if (error.message === 'NO_SCHEDULE_FOUND') {
      return res.status(404).json({ message: 'You must have a schedule to perform a swap.' });
    }
    res.status(500).json({ error: error.message });
  }
};