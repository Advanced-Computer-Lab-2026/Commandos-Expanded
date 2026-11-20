import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

let vite, Row, Tabs, Timeline, Filters;
before(async () => {
  vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  [Row, Tabs, Timeline, Filters] = await Promise.all([
    'components/layout/ClickableRow.jsx', 'components/layout/DetailTabs.jsx',
    'components/schedule/TimetableGrid.jsx', 'components/layout/SearchAndFilterBar.jsx',
  ].map(async path => (await vite.ssrLoadModule(`/src/${path}`)).default));
});
after(async () => { await vite?.close(); });

test('a clickable student row retains table semantics and a real accessible route link', () => {
  const html = renderToString(h(MemoryRouter, null, h('table', null, h('tbody', null,
    h(Row, { to: '/advisor/advising-students/example', label: 'Open student Ada' }, h('td', null, 'Ada'), h('td', null, 'Draft'))))));
  assert.match(html, /<tr/); assert.match(html, /<td/);
  assert.match(html, /href="\/advisor\/advising-students\/example"/);
  assert.match(html, />Open student Ada<\/a>/);
  assert.doesNotMatch(html, /<tr[^>]*role="button"/);
});

test('a queue row exposes its real action to assistive technology', () => {
  const html = renderToString(h(MemoryRouter, null, h('table', null, h('tbody', null,
    h(Row, { onOpen() {}, label: 'Review slot-change request' }, h('td', null, 'Request'))))));
  assert.match(html, /<button[^>]*type="button"[^>]*>Review slot-change request<\/button>/);
});

test('detail tabs have linked accessible panels and do not fetch unvisited sections', () => {
  let hiddenRenders = 0;
  function Hidden() { hiddenRenders++; return h('p', null, 'Expensive hidden data'); }
  const html = renderToString(h(Tabs, { tabs: [{ id: 'overview', label: 'Overview', content: h('p', null, 'Student summary') }, { id: 'history', label: 'History', content: h(Hidden) }] }));
  assert.equal(hiddenRenders, 0);
  assert.match(html, /role="tablist"/); assert.match(html, /role="tabpanel"/);
  assert.match(html, /aria-selected="true"/); assert.match(html, /hidden=""/);
});

test('all weekly schedule consumers receive days as rows and times as columns', () => {
  const html = renderToString(h(Timeline, { slots: [{ _id: 'slot', day: 'Sunday', startTime: '09:15', endTime: '10:45', courseCode: 'CS101', componentType: 'lecture' }], showDaysOff: true }));
  assert.equal((html.match(/role="rowheader"/g) || []).length, 7);
  assert.match(html.replace(/<!-- -->/g, ''), /role="columnheader">08:00/);
  assert.match(html, /Sunday, 09:15 to 10:45, CS101/);
  assert.equal((html.match(/class="weekly-day-off"/g) || []).length, 6);
});

test('list toolbar displays up to three compact filters beside its search', () => {
  const filters = ['Status', 'Major', 'Semester', 'Advisor'].map(label => ({ key: label, label, value: [], options: [{ value: 'A', label: 'Option A' }] }));
  const html = renderToString(h(Filters, { search: h('input', { 'aria-label': 'Search students' }), filters, onFilterChange() {} }));
  assert.equal((html.match(/class="multi-filter-select"/g) || []).length, 3);
  assert.match(html, /More filters/); assert.match(html, /search-and-filter-search/);
});

test('catalogue multi-semester selection matches the existing recommendedSemester contract', async () => {
  const { default: client } = await vite.ssrLoadModule('/src/api/axiosClient.js');
  const { listCourses } = await vite.ssrLoadModule('/src/api/courseCatalogueApi.js');
  const original = client.get;
  const calls = [];
  client.get = async (url, config) => {
    calls.push({ url, params: config.params });
    return { data: { items: [{ _id: 'a', recommendedSemester: 2 }, { _id: 'b', recommendedSemester: 4 }, { _id: 'c', recommendedSemester: 6 }], total: 3, limit: 20 } };
  };
  try {
    const result = await listCourses({ semester: ['2', '6'], page: 1, limit: 20 });
    assert.deepEqual(result.items.map(item => item._id), ['a', 'c']);
    assert.equal(calls[0].url, '/course-catalogue');
    assert.ok(!('semester' in calls[0].params));
  } finally { client.get = original; }
});
