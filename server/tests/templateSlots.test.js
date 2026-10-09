import { test } from 'node:test';
import assert from 'node:assert/strict';
import {groupTemplateSlots, selectedTemplateReferences, templateMeetingError} from '../../client/src/utils/templateSlots.js';

test('edit form preserves all lecture and tutorial selections and omits removed courses', () => {
  const slots = ['lecture','lecture','tutorial','tutorial','lab'].map((componentType,index)=>({course:{_id:'course'},componentType,courseOffering:'offering',slotId:String(index)}));
  const selections = groupTemplateSlots(slots);
  assert.equal(selections['course:lecture'].length,2);
  assert.equal(selections['course:tutorial'].length,2);
  assert.equal(selectedTemplateReferences(selections,['course']).length,5);
  assert.deepEqual(selectedTemplateReferences(selections,[]),[]);
});
test('frontend rejects duplicate slots and partial overlaps but permits adjacent meetings', () => {
  const a = {courseOffering:'offering',slotId:'1',day:'Monday',startTime:'08:00',endTime:'09:00'};
  const b = {...a,slotId:'2',startTime:'09:00',endTime:'10:00'};
  assert.equal(templateMeetingError([a,b]),null);
  assert.match(templateMeetingError([a,a]),/same slot/);
  assert.match(templateMeetingError([a,{...b,startTime:'08:30'}]),/overlap/);
  assert.equal(templateMeetingError([a,{...b,day:'Tuesday',startTime:'08:30'}]),null);
});

test('frontend permits alternative tutorial tracks but blocks a lecture overlapping any track',()=>{
 const a={courseOffering:'offering',slotId:'1',componentType:'tutorial',tutorialNumber:'1',day:'Monday',startTime:'08:00',endTime:'09:00'};
 const b={...a,slotId:'2',componentType:'lab',tutorialNumber:'10'};
 assert.equal(templateMeetingError([a,b]),null);
 assert.match(templateMeetingError([a,{...b,tutorialNumber:'1'}]),/overlap/);
 assert.match(templateMeetingError([a,{...b,componentType:'lecture',tutorialNumber:undefined}]),/overlap/);
});
