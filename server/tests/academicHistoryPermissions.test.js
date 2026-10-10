import test from 'node:test';
import assert from 'node:assert/strict';
import { getAcademicHistory } from '../services/academicHistoryService.js';

test('Req 54 rejects administrators at the service boundary, independently of page and route guards', async () => {
  await assert.rejects(getAcademicHistory('64b000000000000000000002', {
    _id: '64b000000000000000000001', role: 'Administrator',
  }), { status: 403 });
});
