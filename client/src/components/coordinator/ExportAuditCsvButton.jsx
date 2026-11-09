import { useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { exportScheduleAudit } from '../../api/scheduleAuditApi';

async function errorMessage(error) {
  const data = error.response?.data;
  if (data instanceof Blob) {
    try {
      const body = JSON.parse(await data.text());
      if (body.message) return body.message;
    } catch {
      return 'Unable to export schedule audit history.';
    }
  }
  return data?.message || 'Unable to export schedule audit history.';
}

export default function ExportAuditCsvButton({ filters }) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null);

  async function handleExport() {
    if (loading) return;
    setLoading(true);
    setStatus(null);
    try {
      const csv = await exportScheduleAudit(filters);
      const url = URL.createObjectURL(csv);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'schedule-audit-history.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus({ type: 'success', message: 'Audit history exported.' });
    } catch (error) {
      setStatus({ type: 'error', message: await errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="audit-export">
      <button type="button" className="secondary audit-export-button" onClick={handleExport} disabled={loading}>
        {loading ? <LoaderCircle size={16} className="audit-export-spinner" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
        {loading ? 'Preparing CSV…' : 'Export CSV'}
      </button>
      {status && <span className={`audit-export-status ${status.type}`} role={status.type === 'error' ? 'alert' : 'status'}>{status.message}</span>}
    </div>
  );
}
