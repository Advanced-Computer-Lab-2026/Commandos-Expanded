import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSlotMajors, slotMatchesMajor } from '../utils/slotMajor.js';

test('new slots require an explicit valid major and must match offering eligibility', () => {
  for (const major of [undefined, '', 'Other']) assert.throws(() => validateSlotMajors([{ major }]), { status: 400 });
  for (const major of ['CS', 'MET', 'CSEN', 'DMET', 'Both']) assert.doesNotThrow(() => validateSlotMajors([{ major }], [], [{ major: 'Both' }]));
  assert.throws(() => validateSlotMajors([{ major: 'DMET' }], [], [{ major: 'CS' }]), { status: 400 });
  assert.throws(() => validateSlotMajors([{ major: 'Both' }], [], [{ major: 'CS' }]), { status: 400 });
});
test('legacy slots retain offering eligibility; configured slot majors restrict template selection', () => {
  assert.doesNotThrow(() => validateSlotMajors([{ _id: 'old' }], [{ _id: 'old' }], [{ major: 'CS' }]));
  assert.throws(() => validateSlotMajors([{ _id: 'new' }], [{ _id: 'old' }]), { status: 400 });
  assert.throws(() => validateSlotMajors([{ _id: 'old' }], [{ _id: 'old', major: 'CS' }]), { status: 400 });
  assert.equal(slotMatchesMajor({ major: 'CS' }, 'DMET'), false);
  assert.equal(slotMatchesMajor({ major: 'DMET' }, 'CS'), false);
  assert.equal(slotMatchesMajor({ major: 'CS' }, 'CS'), true);
  assert.equal(slotMatchesMajor({ major: 'Both' }, 'DMET'), true);
  assert.equal(slotMatchesMajor({}, 'CS'), true);
});
