import test from 'node:test';
import assert from 'node:assert/strict';
import {offeringSlotConflictError as serverConflict} from '../utils/offeringConflicts.js';
import {offeringSlotConflictError as clientConflict} from '../../client/src/utils/offeringConflicts.js';
const slot=(componentType,groupNumber,tutorialNumber,extra={})=>({componentType,groupNumber,tutorialNumber,day:'Monday',startTime:'08:00',endTime:'09:00',room:componentType+tutorialNumber,instructor:componentType+tutorialNumber,...extra});
for(const [name,conflict] of [['server',serverConflict],['client',clientConflict]]){
 test(name+': tutorial numbers cannot belong to different parent groups, regardless of type or timing',()=>{
  for(const firstType of ['tutorial','lab']) for(const secondType of ['tutorial','lab']) {
   const first=slot(firstType,'1','2');
   const second=slot(secondType,'2','2',{day:'Tuesday',room:'Separate',instructor:'Separate'});
   assert.match(conflict([first,second]),/already belongs to group 1/);
   assert.equal(conflict([first,{...second,groupNumber:'G01'}]),null,'one track can have multiple meetings in its own group');
   assert.equal(conflict([first,{...second,tutorialNumber:'3'}]),null);
   assert.equal(conflict([first],[second]),null,'numbers are scoped to a single offering');
  }
  assert.match(conflict([slot('tutorial','1',' Label '),slot('lab','2','label',{day:'Friday'})]),/already belongs/);
 });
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
