import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSlotComponents } from '../controllers/courseOfferingController.js';
import { requiredOfferingComponentsError } from '../../client/src/utils/offeringComponents.js';

test('all catalogue component combinations require each applicable slot type', () => {
  const types = ['lecture', 'tutorial', 'lab'];
  for (let mask = 1; mask < 8; mask++) {
    const required = types.filter((type, index) => mask & (1 << index));
    const course = Object.fromEntries(types.map(type => [type + 'Hours', required.includes(type) ? 2 : 0]));
    const complete = required.map(componentType => ({ componentType }));
    assert.equal(requiredOfferingComponentsError(course, complete), '');
    assert.ok(requiredOfferingComponentsError(course, []));
    for (const missing of required) {
      const incomplete = complete.filter(slot => slot.componentType !== missing);
      assert.match(requiredOfferingComponentsError(course, incomplete), new RegExp(missing, 'i'));
      // Extra slots of another type cannot replace the missing component.
      if (incomplete.length) assert.ok(requiredOfferingComponentsError(course, [...incomplete, incomplete[0]]));
    }
  }
});

for (const component of ['lecture', 'tutorial', 'lab']) {
  test('rejects ' + component + ' slots when its course hours are zero', () => {
    const course = { lectureHours: 2, tutorialHours: 2, labHours: 2, [component + 'Hours']: 0 };
    assert.throws(() => validateSlotComponents(course, [{ componentType: component }]), error => error.status === 400);
    assert.doesNotThrow(() => validateSlotComponents({ ...course, [component + 'Hours']: 2 }, [{ componentType: component }]));
    assert.doesNotThrow(() => validateSlotComponents(course, []));
  });
}
