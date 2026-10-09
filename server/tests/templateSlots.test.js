import { test } from 'node:test';
import assert from 'node:assert/strict';
import {offeringSlotsForTemplateGroup, groupTemplateSlots, selectedTemplateReferences, templateMeetingError} from '../../client/src/utils/templateSlots.js';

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

test('template slot and day options contain only the chosen lecture group across all components',()=>{
 const slots=['lecture','tutorial','lab'].flatMap((componentType,index)=>[
  {_id:'g1-'+componentType,componentType,groupNumber:'1',day:'Monday',startTime:'08:00',endTime:'09:00'},
  {_id:'g2-'+componentType,componentType,groupNumber:'2',day:'Friday',startTime:'10:00',endTime:'11:00'}]);
 const offerings=[{_id:'offering',slots}];
 for(const group of ['1',' G01 ']) {
  const filtered=offeringSlotsForTemplateGroup(offerings,group);
  assert.equal(filtered[0].slots.length,3);
  assert.ok(filtered[0].slots.every(slot=>slot.groupNumber==='1'));
  assert.deepEqual([...new Set(filtered[0].slots.map(slot=>slot.day))],['Monday']);
 }
 assert.equal(offeringSlotsForTemplateGroup(offerings,'2')[0].slots.length,3);
 assert.equal(offeringSlotsForTemplateGroup(offerings,'')[0].slots.length,0);
 assert.equal(offeringSlotsForTemplateGroup(offerings,'missing')[0].slots.length,0);
 assert.equal(offerings[0].slots.length,6,'filtering never mutates the source data');
});

test('frontend filters term, offering semester, slot major and group together',()=>{
 const slots=['Both','CS','DMET'].flatMap(major=>['lecture','tutorial','lab'].map(componentType=>({_id:major+componentType,major,componentType,groupNumber:'1'})));
 const offerings=[{_id:'target',term:'winter',eligibleMajorGroups:[{major:'Both',semester:3}],slots:[...slots,{major:'Both',groupNumber:'2'}]},
  {_id:'wrong-semester',term:'winter',eligibleMajorGroups:[{major:'Both',semester:5}],slots},
  {_id:'wrong-term',term:'other',eligibleMajorGroups:[{major:'Both',semester:3}],slots}];
 for(const major of ['CS','DMET']){
  const result=offeringSlotsForTemplateGroup(offerings,'1',major,3,'winter');
  assert.deepEqual(result.map(offering=>offering._id),['target']);
  assert.equal(result[0].slots.length,6);
  assert.ok(result[0].slots.every(slot=>slot.groupNumber==='1' && ['Both',major].includes(slot.major)));
 }
});
