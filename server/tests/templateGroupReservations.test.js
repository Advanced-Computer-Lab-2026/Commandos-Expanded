import test from 'node:test';
import assert from 'node:assert/strict';
import {exclusiveGroupConflict} from '../utils/templateGroupReservations.js';
const slot=(componentType,groupNumber='1',courseOffering='course-a')=>({componentType,groupNumber,courseOffering,tutorialNumber:componentType==='lecture'?undefined:'1'});
test('exclusive group reservations apply per offering and component while lectures remain shareable',()=>{
  const reserved=[{slots:[slot('lecture'),slot('tutorial'),slot('lab')]}];
  assert.equal(exclusiveGroupConflict([slot('lecture')],reserved),null);
  for(const component of ['tutorial','lab']){
    assert.match(exclusiveGroupConflict([slot(component)],reserved),/already selected/);
    assert.equal(exclusiveGroupConflict([slot(component,'2')],reserved),null);
    assert.equal(exclusiveGroupConflict([slot(component,'1','other-course')],reserved),null);
  }
  assert.equal(exclusiveGroupConflict([slot('lab')],[{slots:[slot('tutorial')]}]),null);
  assert.match(exclusiveGroupConflict([slot('tutorial',' Label ')],[{slots:[slot('tutorial','LABEL')]}]),/already selected/);
});

test('different tutorial numbers in one parent group can be reserved separately',()=>{const reserved=[{slots:[slot('tutorial'),slot('lab')]}];for(const component of ['tutorial','lab']) assert.equal(exclusiveGroupConflict([{...slot(component),tutorialNumber:'10'}],reserved),null);});

test('joint slots reserve tutorial and lab tracks independently for each template major',()=>{
  for(const component of ['lecture','tutorial','lab']) {
    const joint={...slot(component),major:'Both'};
    assert.equal(exclusiveGroupConflict([joint],[{major:'CS',slots:[joint]}],'DMET'),null);
    assert.equal(exclusiveGroupConflict([joint],[{major:'DMET',slots:[joint]}],'CS'),null);
    const same=exclusiveGroupConflict([joint],[{major:'CS',slots:[joint]}],'CS');
    assert.equal(Boolean(same),component!=='lecture');
  }
});
