import { exportScheduleAuditCsv, listScheduleAudit } from '../services/scheduleAuditService.js';

function auditFilters(query) {
  const { action, endDate, historyView, search, startDate, student } = query;
  return { action, endDate, historyView, search, startDate, student };
}

export async function getScheduleAudit(req, res) {
  res.set('Cache-Control', 'no-store');
  const { action, endDate, historyView, limit, page, search, startDate, student } = req.query;
  return res.json(await listScheduleAudit({ action, endDate, historyView, limit, page, search, startDate, student }));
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
