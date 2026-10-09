import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slotMatchesStudyGroup } from '../utils/studyGroup.js';
import { slotMatchesStudyGroup as clientMatch } from '../../client/src/utils/studyGroup.js';

test('client and server match group labels consistently across every component', () => {
  for (const componentType of ['lecture','tutorial','lab']) for (const match of [slotMatchesStudyGroup,clientMatch]) {
    assert.equal(match({componentType,groupNumber:'01',tutorialNumber:'2'},' G1 '),true);
    assert.equal(match({componentType,groupNumber:'2',tutorialNumber:'1'},'1'),false);
    assert.equal(match({componentType,groupNumber:'1'},''),false);
    assert.equal(match({componentType,groupNumber:'GROUP-A'},'group-a'),true);
  }
});
