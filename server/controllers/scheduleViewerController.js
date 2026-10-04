export const getScheduleTemplateById = async (req, res) => {
  const { objectId } = req.params;
  const userId = req.user.id;
  const role = req.user.role;

  try {
    const schedule = await service.viewScheduleService(objectId, userId, role);
    return res.status(200).json(schedule); 
  } catch (error) {
    if (error.message === 'SCHEDULE_NOT_FOUND') {
      return res.status(404).json({ message: 'Schedule not found' }); 
    } else if (error.message === 'FORBIDDEN') {
      return res.status(403).json({ message: 'You do not have permission to view this schedule' }); 
    } else if (error.message === 'NOT_AVAILABLE') {
      return res.status(403).json({ message: 'This schedule is not available for review yet' }); 
    }

    // Always have a final fallback for unexpected errors
    return res.status(500).json({ error: 'Internal Server Error' });
  }
};