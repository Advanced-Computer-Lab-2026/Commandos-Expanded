import test from 'node:test';
import assert from 'node:assert/strict';
import {standardScheduleDestinations} from '../utils/standardScheduleDestinations.js';
const current={studyGroup:'G1',tutorialNumber:'1',selectedCourses:[{courseCode:'A'},{courseCode:'B'}]};
const meeting=(course,componentType,tutorialNumber,day)=>({course,componentType,tutorialNumber,groupNumber:'1',day,startTime:'08:00',endTime:'09:00',room:'Room'});
const template={_id:'template',studyGroup:'1',courseCodes:['B','A'],courseIds:['b','a'],slots:[
 meeting('a','lecture',undefined,'Monday'),meeting('b','lecture',undefined,'Tuesday'),
 meeting('a','tutorial','1','Wednesday'),meeting('b','lab','1','Thursday'),
 meeting('a','tutorial','10','Wednesday'),meeting('b','lab','10','Thursday')]};
test('same parent group offers alternate tutorial with every lecture and matching tutorial/lab',()=>{
 const result=standardScheduleDestinations(template,current);assert.equal(result.length,1);assert.equal(result[0].tutorialNumber,'10');assert.equal(result[0].assignedSlots.length,4);
});
test('code sets ignore ordering and reject additional, missing or replaced subjects',()=>{
 for(const courseCodes of [['A'],['A','B','C'],['A','C']])assert.deepEqual(standardScheduleDestinations({...template,courseCodes},current),[]);
 assert.equal(standardScheduleDestinations({...template,courseCodes:['A','B']},current).length,1);
});
test('incomplete tutorial tracks, missing labels, mixed parent groups and clashes are excluded',()=>{
 assert.equal(standardScheduleDestinations({...template,slots:template.slots.filter(slot=>!(slot.course==='b' && slot.tutorialNumber==='10'))},current).length,0);
 for(const patch of [{groupNumber:'2'},{tutorialNumber:''},{day:'Monday'}]){
  const slots=template.slots.map((slot,index)=>index===4?{...slot,...patch}:slot);
  assert.equal(standardScheduleDestinations({...template,slots},current).length,0);
 }
});
test('a Bachelor Project without weekly slots remains on the schedule preview', () => {
  const project = { courseCode: 'BACHELOR-PROJECT', isBachelorProject: true };
  const result = standardScheduleDestinations(template, { ...current, selectedCourses: [...current.selectedCourses, project] });
  assert.equal(result.length, 1);
  assert.ok(result[0].selectedCourses.includes(project));
  assert.equal(result[0].assignedSlots.length, 4);
});
