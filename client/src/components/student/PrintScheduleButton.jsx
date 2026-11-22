import { useEffect, useRef, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { downloadMyProcessedSchedule } from '../../api/studentScheduleViewApi';

export default function PrintScheduleButton({ canExport = false, onFeedback, showInlineError = true, showUnavailableReason = true, unavailableReasonTone = 'muted', unavailableReason = 'Download and print are available after your schedule is processed.' }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const resources = useRef({ controller: null, frame: null, url: null, timer: null });
  useEffect(() => { onFeedback?.(error); }, [error, onFeedback]);

  useEffect(() => {
    const owned = resources.current;
    return () => {
      owned.controller?.abort();
      owned.frame?.remove();
      if (owned.url) URL.revokeObjectURL(owned.url);
      clearTimeout(owned.timer);
    };
  }, []);

  async function exportSchedule(action) {
    if (!canExport || resources.current.controller) return;
    const owned = resources.current;
    const controller = new AbortController();
    owned.controller = controller;
    owned.frame?.remove();
    if (owned.url) URL.revokeObjectURL(owned.url);
    clearTimeout(owned.timer);
    setBusy(action);
    setError('');
    try {
      if (action === 'download') {
        const { blob, filename } = await downloadMyProcessedSchedule(controller.signal);
        if (controller.signal.aborted) return;
        owned.url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = owned.url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        owned.timer = setTimeout(() => { URL.revokeObjectURL(owned.url); owned.url = null; }, 60000);
      } else {
        const { blob } = await downloadMyProcessedSchedule(controller.signal);
        if (controller.signal.aborted) return;
        const frame = document.createElement('iframe');
        owned.frame = frame;
        frame.title = 'Processed schedule print document';
        frame.setAttribute('aria-hidden', 'true');
        frame.tabIndex = -1;
        Object.assign(frame.style, { position: 'fixed', left: '-10000px', width: '1px', height: '1px', border: '0' });
        owned.url = URL.createObjectURL(blob);
        await new Promise((resolve, reject) => {
          controller.signal.addEventListener('abort', resolve, { once: true });
          frame.onload = () => {
            if (controller.signal.aborted) { resolve(); return; }
            try {
              frame.contentWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
              frame.contentWindow.focus();
              frame.contentWindow.print();
              // Retain the document while browsers display an asynchronous print dialog.
              owned.timer = setTimeout(() => frame.remove(), 600000);
              resolve();
            } catch (printError) { frame.remove(); reject(printError); }
          };
          frame.src = owned.url;
          document.body.appendChild(frame);
        });
      }
    } catch (requestError) {
      if (!controller.signal.aborted) setError(requestError.response?.data?.message || 'Could not export your processed schedule. Please try again.');
    } finally {
      owned.controller = null;
      if (!controller.signal.aborted) setBusy('');
    }
  }

  return <div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <button type="button" className="secondary" disabled={!canExport || Boolean(busy)} onClick={() => exportSchedule('download')}><Download size={16} aria-hidden="true" />{busy === 'download' ? 'Downloading...' : 'Download PDF'}</button>
      <button type="button" className="secondary" disabled={!canExport || Boolean(busy)} onClick={() => exportSchedule('print')}><Printer size={16} aria-hidden="true" />{busy === 'print' ? 'Preparing print...' : 'Print schedule'}</button>
    </div>
    {!canExport && showUnavailableReason && <p className={unavailableReasonTone === 'error' ? 'schedule-export-unavailable' : 'help'} style={{ marginTop: 8 }}>{unavailableReason}</p>}
    {error && showInlineError && <p className="form-error" role="alert" style={{ marginTop: 8 }}>{error}</p>}
  </div>;
}
