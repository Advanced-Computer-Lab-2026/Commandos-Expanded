import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { multiQuery, mergeCsvExports } from '../src/utils/multiQuery.js';
import { WEEK_DAYS, weeklyTimeline } from '../src/utils/timetableLayout.js';

test('multi-filter OR unions include every server page, intersect fields and retain server order', async () => {
  const records = [
    { id: 'a', status: 'Approved', advisor: 'one' }, { id: 'b', status: 'Pending', advisor: 'two' },
    { id: 'c', status: 'Rejected', advisor: 'one' }, { id: 'd', status: 'Pending', advisor: 'one' },
    { id: 'e', status: 'Approved', advisor: 'three' },
  ];
  const calls = [];
  const load = async params => {
    calls.push(params);
    const filtered = records.filter(item => !params.advisor || item.advisor === params.advisor);
    return { items: filtered.slice((params.page - 1) * 2, params.page * 2), total: filtered.length, limit: 2, page: params.page, actions: ['Approved', 'Pending', 'Rejected'] };
  };
  const result = await multiQuery(load, { status: ['Pending', 'Approved'], advisor: ['one'], page: 1, limit: 2, search: 'Ada', startDate: '2026-11-01' }, { status: item => item.status, advisor: item => item.advisor });
  assert.deepEqual(result.items.map(item => item.id), ['a', 'd']);
  assert.equal(result.total, 2);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => !('status' in call) && call.advisor === 'one' && call.search === 'Ada' && call.startDate === '2026-11-01'));
  assert.deepEqual(result.actions, ['Approved', 'Pending', 'Rejected']);
});

test('multi-filter pagination counts the full union and clamps stale page numbers', async () => {
  const records = Array.from({ length: 5 }, (_, index) => ({ id: String(index), state: index % 2 ? 'B' : 'A' }));
  const result = await multiQuery(async query => ({ items: records.slice((query.page - 1) * 2, query.page * 2), total: 5, limit: 2 }), { page: 8, limit: 2, state: ['A', 'B'] }, { state: item => item.state });
  assert.equal(result.total, 5); assert.equal(result.page, 3);
  assert.deepEqual(result.items.map(item => item.id), ['4']);
});

test('single/empty selections keep scalar endpoint contracts without downloading all pages', async () => {
  let actual;
  const expected = { items: [{ id: 'one' }], total: 40, page: 3, limit: 10 };
  const result = await multiQuery(async query => { actual = query; return expected; }, { state: ['Pending'], advisor: [], page: 3, limit: 10 }, { state: item => item.state, advisor: item => item.advisor });
  assert.deepEqual(actual, { state: 'Pending', page: 3, limit: 10 });
  assert.equal(result, expected);
});

test('a failed later page never returns a misleading partial multi-filter result', async () => {
  const failure = new Error('request canceled');
  await assert.rejects(multiQuery(async query => {
    if (query.page === 2) throw failure;
    return { items: [{ id: '1', state: 'A' }], total: 2, limit: 1 };
  }, { state: ['A', 'B'], limit: 1 }, { state: item => item.state }), error => error === failure);
});

test('request-type OR selections match array values and update grouped totals', async () => {
  const source = { items: [{ id: 'a', requests: ['Slot Change'], groupKeys: ['Advising'] }, { id: 'b', requests: ['Extra Hours'], groupKeys: ['Advising'] }, { id: 'c', requests: ['Group Swap'], groupKeys: ['Normal'] }], total: 3, limit: 20, groups: [{ key: 'Advising', count: 2 }, { key: 'Normal', count: 1 }] };
  const result = await multiQuery(async () => source, { requestType: ['Slot Change', 'Extra Hours'] }, { requestType: item => item.requests });
  assert.deepEqual(result.items.map(item => item.id), ['a', 'b']);
  assert.deepEqual(result.groups, [{ key: 'Advising', count: 2 }]);
});

test('CSV multi-selection export retains one header, quoted multiline records and server escaping', async () => {
  const original = new Blob(['Action,Note\r\nApproved,"line one\nline two"\r\n']);
  assert.equal(await mergeCsvExports([original]), original);
  const joined = await mergeCsvExports([original, new Blob(['\uFEFFAction,Note\r\nRejected,"\'=SUM(1,2)"\r\n'])]);
  assert.equal(await joined.text(), 'Action,Note\r\nApproved,"line one\nline two"\r\nRejected,"\'=SUM(1,2)"\r\n');
});

test('weekly timeline includes all days off and ignores malformed or backwards sessions', () => {
  const result = weeklyTimeline([
    { day: 'Sunday', startTime: '09:00', endTime: '10:00' },
    { day: 'Sunday', startTime: '11:00', endTime: '10:00' },
    { day: 'Someday', startTime: '09:00', endTime: '10:00' },
    { day: 'Monday', startTime: null, endTime: '12:00' },
  ]);
  assert.deepEqual(result.days.map(day => day.day), WEEK_DAYS);
  assert.equal(result.valid.length, 1);
  assert.equal(result.days.filter(day => !day.meetings.length).length, 6);
});

test('overlapping sessions occupy separate lanes, adjacent sessions reuse a lane, source is immutable', () => {
  const slots = [
    { slotId: 'a', day: 'Monday', startTime: '09:00', endTime: '10:30' },
    { slotId: 'b', day: 'Monday', startTime: '09:30', endTime: '11:00' },
    { slotId: 'c', day: 'Monday', startTime: '10:30', endTime: '12:00' },
  ];
  const before = structuredClone(slots);
  const monday = weeklyTimeline(slots).days.find(day => day.day === 'Monday');
  assert.equal(monday.lanes, 2);
  assert.deepEqual(monday.meetings.map(meeting => meeting.lane), [0, 1, 0]);
  assert.deepEqual(slots, before);
});

test('timeline preserves exact non-hour times and expands for early/late sessions', () => {
  const result = weeklyTimeline([{ day: 'Saturday', startTime: '06:15', endTime: '20:45' }]);
  assert.equal(result.start, 360); assert.equal(result.end, 1260);
  assert.equal(result.days[0].meetings[0].left, 15 / 900 * 100);
  assert.equal(result.days[0].meetings[0].width, 870 / 900 * 100);
});

test('existing router, JWT/session, callbacks and download/upload contracts are retained', async () => {
  const fixture = JSON.parse(await readFile(new URL('./preserved-contracts.json', import.meta.url), 'utf8'));
  for (const [path, expected] of Object.entries(fixture.files)) {
    const data = (await readFile(new URL(`../${path}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
    assert.equal(createHash('sha256').update(data).digest('hex'), expected, path);
  }
  const catalogue = await readFile(new URL('../src/api/courseCatalogueApi.js', import.meta.url), 'utf8');
  const upload = catalogue.slice(catalogue.indexOf('const uploadCourses'), catalogue.indexOf('export async function prerequisiteOptions'));
  assert.equal(createHash('sha256').update(upload.replace(/\r\n/g, '\n')).digest('hex'), fixture.courseUpload, 'CSV upload, preview and multipart payload');
});
