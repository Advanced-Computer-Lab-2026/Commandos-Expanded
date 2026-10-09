import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSlotComponents } from '../controllers/courseOfferingController.js';

for (const component of ['lecture', 'tutorial', 'lab']) {
  test('rejects ' + component + ' slots when its course hours are zero', () => {
    const course = { lectureHours: 2, tutorialHours: 2, labHours: 2, [component + 'Hours']: 0 };
    assert.throws(() => validateSlotComponents(course, [{ componentType: component }]), error => error.status === 400);
    assert.doesNotThrow(() => validateSlotComponents({ ...course, [component + 'Hours']: 2 }, [{ componentType: component }]));
    assert.doesNotThrow(() => validateSlotComponents(course, []));
  });
}
