import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedOfferings, proposedMove, offeringUpdateBody, settleOfferingUpdates } from '../../client/src/utils/offeringWorkspace.js';
const slot = { day:'Saturday', startTime:'08:00', endTime:'09:30', room:'H1', maxCapacity:50, assignedStudentCount:2 };
test('move proposal preserves exact times on a day-only move and never mutates source', () => {
  const proposed = proposedMove(slot, 'Sunday', 0);
  assert.equal(proposed.startTime, '08:00'); assert.equal(proposed.endTime, '09:30');
  assert.equal(slot.day,'Saturday'); assert.equal(proposed.day,'Sunday');
  const snapped = proposedMove(slot, 'Monday',1);
  assert.equal(snapped.startTime,'10:00'); assert.equal(slot.startTime,'08:00');
  assert.equal(proposedMove(slot,'Invalid',1),null);
});
test('dirty detection and DTOs use exact offering IDs, even for one shared course', () => {
  const original = [{_id:'a',course:{_id:'same'},slots:[slot]}, {_id:'b',course:{_id:'same'},slots:[{...slot}]}];
  const drafts = structuredClone(original); drafts[1].slots[0].room='H2';
  assert.deepEqual(changedOfferings(drafts,original).map(item=>item._id),['b']);
  assert.deepEqual(changedOfferings(original,original),[]);
  assert.equal(offeringUpdateBody(drafts[1]).course,'same');
});
test('partial batches report individual errors and failed-only retry does not repeat successes', async () => {
  const items=[{_id:'a'},{_id:'b'}], calls=[];
  const results=await settleOfferingUpdates(items,async item=>{calls.push(item._id);if(item._id==='b')throw new Error('Conflict');});
  assert.equal(results[0].success,true); assert.equal(results[1].error,'Conflict');
  await settleOfferingUpdates(items.filter(item=>results.some(result=>!result.success&&result.id===item._id)),async item=>calls.push(item._id));
  assert.deepEqual(calls,['a','b','b']);
});
