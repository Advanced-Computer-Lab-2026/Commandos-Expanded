import assert from 'node:assert/strict';
import test from 'node:test';
import { queryWithMultiFilters } from '../src/utils/multiFilterQuery.js';
import { csvRecords, mergeCsvExports } from '../src/utils/csvRecords.js';

const records = [
  { id: '1', major: 'CS', status: 'Pending', groupKeys: ['CS'] },
  { id: '2', major: 'CS', status: 'Approved', groupKeys: ['CS'] },
  { id: '3', major: 'DMET', status: 'Pending', groupKeys: ['DMET'] },
  { id: '4', major: 'DMET', status: 'Rejected', groupKeys: ['DMET'] },
  { id: '5', major: 'Other', status: 'Pending', groupKeys: ['Other'] },
];
function api() {
  const calls = [];
  const load = async params => {
    calls.push(params);
    assert.ok(Object.values(params).every(value => !Array.isArray(value)), 'The existing API only receives scalar parameters');
    const matching = records.filter(item => (!params.major || item.major === params.major) && (!params.status || item.status === params.status));
    const page = params.page || 1, limit = 1;
    return { items: matching.slice((page - 1) * limit, page * limit), total: matching.length, page, limit,
      groups: [...new Set(matching.map(item => item.major))].map(key => ({ key, label: key, count: matching.filter(item => item.major === key).length })),
      serverNow: '2026-11-21',
    };
  };
  return { load, calls };
}

test('single and empty selections preserve one normal scalar API request', async () => {
  const { load, calls } = api();
  await queryWithMultiFilters(load, { major: ['CS'], status: [], search: 'Ada', page: 1 });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { major: 'CS', search: 'Ada', page: 1 });
});

test('multiple values are ORed while different filter types are ANDed across every page', async () => {
  const { load } = api();
  const result = await queryWithMultiFilters(load, { major: ['CS', 'DMET'], status: ['Pending', 'Approved'], page: 2 }, undefined, (a, b) => a.id.localeCompare(b.id));
  assert.equal(result.total, 3);
  assert.deepEqual(result.items.map(item => item.id), ['2']);
  assert.equal(result.page, 2);
  assert.equal(result.serverNow, '2026-11-21');
  assert.deepEqual(result.groups.map(({ key, count }) => [key, count]), [['CS', 2], ['DMET', 1]]);
});

test('a scalar constraint stays active while another field uses multiple values', async () => {
  const { load } = api();
  const result = await queryWithMultiFilters(load, { major: ['CS', 'DMET'], status: 'Pending' });
  assert.equal(result.total, 2);
  assert.ok(result.items.every(item => item.status === 'Pending'));
});

test('duplicate selections do not duplicate records or queries', async () => {
  const { load, calls } = api();
  const result = await queryWithMultiFilters(load, { major: ['CS', 'CS', 'DMET'] });
  assert.equal(result.total, 4);
  assert.equal(calls.length, 4);
});

test('an empty intersection returns a valid empty paginated response', async () => {
  const { load } = api();
  const result = await queryWithMultiFilters(load, { major: ['CS', 'Other'], status: ['Rejected', 'Unknown'] });
  assert.equal(result.total, 0);
  assert.deepEqual(result.items, []);
});

test('cancellation stops a multi-filter query before another request is sent', async () => {
  const { load, calls } = api();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(queryWithMultiFilters(load, { major: ['CS', 'DMET'] }, controller.signal), { name: 'AbortError' });
  assert.equal(calls.length, 0);
});

test('combined CSV downloads retain quoted multiline fields, duplicate legitimate records, and one header', () => {
  const first = '\uFEFF"Action","Description"\r\n"Processed","Line 1\nLine 2"\r\n';
  const second = '"Action","Description"\r\n"Reopened","Said ""yes"""\r\n"Reopened","Said ""yes"""\r\n';
  const merged = mergeCsvExports([first, second]);
  assert.equal(csvRecords(merged).length, 4);
  assert.equal((merged.match(/"Action","Description"/g) || []).length, 1);
  assert.ok(merged.includes('Line 1\nLine 2'));
});

test('combined audit exports keep newest records first across selected action types', () => {
  const header = '"Action","Action Date (UTC)"\r\n';
  const result = csvRecords(mergeCsvExports([
    header + '"Processed","2026-11-19T12:00:00Z"\r\n',
    header + '"Reopened","2026-11-21T12:00:00Z"\r\n',
  ]));
  assert.ok(result[1].startsWith('"Reopened"'));
  assert.ok(result[2].startsWith('"Processed"'));
});
