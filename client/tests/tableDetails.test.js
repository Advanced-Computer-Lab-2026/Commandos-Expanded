import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { isRecordRow, findRowDetailAction, readRowDetails } from '../src/utils/tableRowDetails.js';

let server, Row, TableHead, TableRow, TableCell;
before(async () => {
  server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  Row = (await server.ssrLoadModule('/src/components/layout/TableDetailRow.jsx')).default;
  ({ TableHead, TableRow, TableCell } = await server.ssrLoadModule('/src/components/common/Table.jsx'));
});
after(async () => { await server?.close(); });

test('record rows retain native table semantics and a real accessible details button', () => {
  const html = renderToString(h('table', null, h('tbody', null, h(Row, null, h('td', null, 'Ada'), h('td', null, 'Student')))));
  assert.match(html, /<tr[^>]*class="table-detail-row"[^>]*tabindex="0"/);
  assert.match(html, />View details for Ada<\/button>/);
  assert.doesNotMatch(html, /<tr[^>]*role="button"/);
  assert.doesNotMatch(html, /<dialog/);
});

test('nested links, checkboxes and mutation buttons remain independent native controls', () => {
  const html = renderToString(h('table', null, h('tbody', null, h(Row, null,
    h('td', null, h('a', { href: '/students/example', 'data-row-detail-action': true }, 'Ada')),
    h('td', null, h('input', { type: 'checkbox', defaultChecked: true }), h('button', { type: 'button' }, 'Approve'))))));
  assert.match(html, /href="\/students\/example"/);
  assert.match(html, /type="checkbox"/);
  assert.match(html, />Approve<\/button>/);
});

test('shared table headers are not clickable while body rows are', () => {
  const html = renderToString(h('table', null,
    h(TableHead, null, h(TableRow, null, h(TableCell, null, 'Name'))),
    h('tbody', null, h(TableRow, null, h(TableCell, null, 'Ada')))));
  assert.doesNotMatch(html.split('</thead>')[0], /table-detail-row|table-row-detail-trigger/);
  assert.match(html.split('</thead>')[1], /table-detail-row/);
});

test('header/footer rows cannot be activated by the detail handler', () => {
  assert.equal(isRecordRow({ closest: () => ({}), cells: [{ tagName: 'TD', colSpan: 1 }] }), false);
  assert.equal(isRecordRow({ closest: () => null, cells: [{ tagName: 'TH', colSpan: 5 }] }), false);
  assert.equal(isRecordRow({ closest: () => null, cells: [{ tagName: 'TD', colSpan: 1 }] }), true);
});

test('only explicitly marked same-row details actions are chosen, not edit/delete controls', () => {
  const row = {};
  const nested = { closest: selector => selector === 'tr' ? {} : null };
  const hidden = { closest: selector => selector === 'tr' ? row : {} };
  const details = { closest: selector => selector === 'tr' ? row : null };
  row.querySelectorAll = selector => { assert.equal(selector, '[data-row-detail-action]'); return [nested, hidden, details]; };
  assert.equal(findRowDetailAction(row), details);
});

test('read-only details include visible values and current form values, omitting action columns', () => {
  const makeCell = (label, text, controls = []) => ({
    dataset: { label },
    cloneNode: () => ({ textContent: text, querySelectorAll: () => [] }),
    querySelectorAll: () => controls,
  });
  const row = { closest: () => null, cells: [makeCell('Student', 'Ada\n  CS'), makeCell('Credits', '', [{ tagName: 'INPUT', value: '12' }]), makeCell('Action', 'Delete account')] };
  assert.deepEqual(readRowDetails(row), [{ label: 'Student', value: 'Ada\nCS' }, { label: 'Credits', value: '12' }]);
});
