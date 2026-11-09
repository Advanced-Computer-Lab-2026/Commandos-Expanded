import { exportScheduleAuditCsv, listScheduleAudit } from '../services/scheduleAuditService.js';

function auditFilters(query) {
  const { action, endDate, search, startDate, studentId, historyType } = query;
  return { action, endDate, search, startDate, studentId, historyType };
}

export async function getScheduleAudit(req, res) {
  res.set('Cache-Control', 'no-store');
  return res.json(await listScheduleAudit({ ...auditFilters(req.query), limit: req.query.limit, page: req.query.page }));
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
