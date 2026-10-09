import test from 'node:test';
import assert from 'node:assert/strict';
import {offeringSlotConflictError as serverConflict} from '../utils/offeringConflicts.js';
import {offeringSlotConflictError as clientConflict} from '../../client/src/utils/offeringConflicts.js';
const slot=(componentType,groupNumber,tutorialNumber,extra={})=>({componentType,groupNumber,tutorialNumber,day:'Monday',startTime:'08:00',endTime:'09:00',room:componentType+tutorialNumber,instructor:componentType+tutorialNumber,...extra});
for(const [name,conflict] of [['server',serverConflict],['client',clientConflict]]){
 test(name+': a lecture cannot overlap any tutorial/lab in its parent group',()=>{
  for(const type of ['tutorial','lab'])for(const number of ['1','10','arbitrary']){
   assert.match(conflict([slot('lecture','G1'),slot(type,'1',number)]),/lecture/);
   assert.equal(conflict([slot('lecture','1'),slot(type,'2',number)]),null);
   assert.equal(conflict([slot('lecture','1'),slot(type,'1',number,{startTime:'09:00',endTime:'10:00'})]),null);
  }
 });
 test(name+': alternative tutorials may run concurrently, but a student track cannot overlap itself',()=>{
  assert.equal(conflict([slot('tutorial','1','1'),slot('lab','G1','10')]),null);
  assert.match(conflict([slot('tutorial','1','10'),slot('lab','G1','10')]),/overlapping/);
  assert.match(conflict([slot('tutorial','1','1',{room:'Shared'}),slot('lab','1','10',{room:'Shared'})]),/room/);
  assert.match(conflict([slot('tutorial','1','1',{instructor:'Shared'}),slot('lab','1','10',{instructor:'Shared'})]),/instructor/);
 });
}
