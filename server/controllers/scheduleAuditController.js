import { exportScheduleAuditCsv, listScheduleAudit } from '../services/scheduleAuditService.js';

function auditFilters(query) {
  const { action, endDate, search, startDate } = query;
  return { action, endDate, search, startDate };
}

export async function getScheduleAudit(req, res) {
  res.set('Cache-Control', 'no-store');
  const { action, endDate, limit, page, search, startDate } = req.query;
  return res.json(await listScheduleAudit({ action, endDate, limit, page, search, startDate }));
}

export async function exportScheduleAudit(req, res) {
  const csv = await exportScheduleAuditCsv(auditFilters(req.query));
  res.set({
    'Cache-Control': 'no-store',
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="schedule-audit-history.csv"',
  });
  return res.send(csv);
}
