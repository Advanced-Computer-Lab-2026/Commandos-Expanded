import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';

let server, Modal, ConfirmDialog, PlanTermDetails, UnsavedChangesDialog;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' });
  Modal = (await server.ssrLoadModule('/src/components/admin/Modal.jsx')).default;
  ConfirmDialog = (await server.ssrLoadModule('/src/components/layout/ConfirmDialog.jsx')).default;
  PlanTermDetails = (await server.ssrLoadModule('/src/components/coordinator/PlanTermDetails.jsx')).default;
  UnsavedChangesDialog = (await server.ssrLoadModule('/src/components/layout/UnsavedChangesDialog.jsx')).default;
});
after(async () => { await server?.close(); });

test('unsaved changes use a centered confirmation with all existing actions protected while busy', () => {
  const guard = { open: true, stay() {}, discard() {} };
  const html = renderToString(h(UnsavedChangesDialog, { guard, busy: true, onReview() {} }));
  assert.match(html, /data-window="dialog"[^>]*role="alertdialog"/);
  assert.equal((html.match(/disabled=""/g) || []).length, 4);
  for (const label of ['Keep editing', 'Discard changes', 'Review &amp; save']) assert.ok(html.includes(label));
  assert.equal(renderToString(h(UnsavedChangesDialog, { guard: { ...guard, open: false } })), '');
});

test('each window type preserves native dialog semantics and a labelled title', () => {
  for (const variant of ['dialog', 'sheet', 'workspace']) {
    const html = renderToString(h(Modal, { title: 'Review record', subtitle: 'Recorded values', variant, onClose() {} }, 'Content'));
    assert.match(html, new RegExp(`data-window="${variant}"`));
    assert.match(html, /<dialog[^>]*role="dialog"[^>]*aria-modal="true"/);
    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)[1];
    const describedBy = html.match(/aria-describedby="([^"]+)"/)[1];
    assert.ok(html.includes(`id="${labelledBy}"`));
    assert.ok(html.includes(`id="${describedBy}"`));
  }
});
test('critical confirmations remain centered even if a caller requests a sheet', () => {
  const html = renderToString(h(Modal, { title: 'Confirm deletion', role: 'alertdialog', variant: 'sheet', onClose() {} }));
  assert.match(html, /data-window="dialog"/);
  assert.match(html, /role="alertdialog"/);
});
test('in-flight confirmations disable closing and both actions', () => {
  const html = renderToString(h(ConfirmDialog, { title: 'Confirm', description: 'Review this action', confirmLabel: 'Apply', busy: true, onClose() {}, onConfirm() {} }));
  assert.match(html, /aria-busy="true"/);
  assert.equal((html.match(/disabled=""/g) || []).length, 3);
  assert.match(html, /window-footer/);
  assert.match(html, /Applying/);
});
test('the footer remains outside the scrollable content without changing form associations', () => {
  const html = renderToString(h(Modal, { title: 'Editor', onClose() {}, footer: h('button', { type: 'submit', form: 'existing-form' }, 'Save') }, h('form', { id: 'existing-form' }, 'Fields')));
  assert.match(html, /<form id="existing-form">Fields<\/form><\/div><footer/);
  assert.match(html, /form="existing-form"/);
});
test('unavailable submitted snapshots never render current private course data', () => {
  const html = renderToString(h(PlanTermDetails, { plan: { snapshotUnavailable: true, termsPlan: [{ courses: [{ courseCode: 'PRIVATE-COURSE', creditHours: 4 }] }] } }));
  assert.match(html, /Earlier snapshot unavailable/);
  assert.doesNotMatch(html, /PRIVATE-COURSE/);
});
test('term details separate approved exit exams from taught-credit totals', () => {
  const html = renderToString(h(PlanTermDetails, { plan: { termsPlan: [{ termSeason: 'Spring', academicYear: '2026/2027', courses: [{ courseCode: 'CSEN 101', creditHours: 4 }, { courseCode: 'CSEN 102', creditHours: 6, isExitExam: true }] }] } })).replace(/<!--.*?-->/g, '');
  assert.match(html, /4 taught credits/);
  assert.match(html, /Approved exit exams \(1\)/);
  assert.match(html, /CSEN 102/);
  assert.doesNotMatch(html, /10 taught credits/);
  assert.doesNotMatch(html, /Not recorded/);
});
