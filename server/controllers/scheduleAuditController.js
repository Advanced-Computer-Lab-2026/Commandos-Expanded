import { listScheduleAudit } from '../services/scheduleAuditService.js';

export async function getScheduleAudit(req, res) {
  res.set('Cache-Control', 'no-store');
  return res.json(await listScheduleAudit(req.query));
}
