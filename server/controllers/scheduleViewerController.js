//uses the id to check exactly what a user is trying to view and then returns the appropriate data to the front end
export const getScheduleTemplateById = async (req, res) => {
  const { userId } = req.params;
  const { scheduleTemplateId } = req.params;
  try {
    const scheduleTemplate = await service.getScheduleTemplateById(userId, scheduleTemplateId);
    res.status(200).json(scheduleTemplate);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};