import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { loadModels, stableId, DEVELOPMENT_PASSWORD, Timetable } from '../scripts/seedSupport.js';
import { seedScenarios } from '../scripts/seedScenarios.js';
import { collectReferences } from '../scripts/verifySeed.js';
import { catalogue } from '../scripts/seedCatalogue.js';

test('complete seed plan conforms to every model and has real fixture references', async t => {
  const models=await loadModels(),docs=Object.fromEntries(Object.keys(models).map(name=>[name,[]]));
  t.mock.method(models.AcademicTerm,'exists',async()=>null);
  t.mock.method(models.User,'findOne',()=>({select:async()=>null}));
  const writer={async ensure(name,key,values) {
    const doc=new models[name]({...values,_id:stableId(name,key)});
    await doc.validate();
    docs[name].push(doc.toObject());
    return doc;
  }};
  const context=await seedScenarios(models,writer);
  assert.equal(Object.keys(docs).length,16);
  assert.equal(docs.Course.length,50);
  assert.equal(docs.AcademicTerm.length,5);
  assert.equal(docs.User.length,36);
  assert.equal(docs.Schedule.length,26);
  assert.equal(docs.ScheduleTemplate.length,8);
  assert.equal(docs.CourseOffering.length,26);
  for(const [name,documents] of Object.entries(docs)) {
    assert.ok(documents.length>1,name+' needs useful sample data.');
    assert.equal(new Set(documents.map(doc=>String(doc._id))).size,documents.length,name+' has duplicate fixture IDs.');
    for(const document of documents)for(const ref of collectReferences(models[name].schema,document)) {
      assert.ok(docs[ref.model].some(candidate=>String(candidate._id)===ref.id),name+'.'+ref.path+' references an absent fixture.');
    }
  }
  assert.ok(await bcrypt.compare(process.env.SEED_DEV_PASSWORD||DEVELOPMENT_PASSWORD,context.admin.password));
  assert.equal(docs.Course.filter(course=>course.courseType==='elective').length,10);
  assert.equal(docs.Course.filter(course=>course.courseType==='huma').length,2);
  assert.equal(docs.Schedule.filter(schedule=>schedule.validationIssues.length).length,1);
  const counts=new Map();
  for(const schedule of docs.Schedule)for(const slot of schedule.assignedSlots)counts.set(String(slot.slotId),(counts.get(String(slot.slotId))||0)+1);
  for(const offering of docs.CourseOffering)for(const slot of offering.slots) {
    assert.equal(slot.assignedStudentCount,counts.get(String(slot._id))||0,'Seat count differs from fixture enrolment.');
    assert.equal(slot.remainingCapacity,slot.maxCapacity-slot.assignedStudentCount);
  }
});
test('catalogue prerequisites are topologically ordered and hours are consistent',()=>{
  const seen=new Set();
  for(const course of catalogue) {
    assert.ok(!seen.has(course.code));
    for(const code of course.prerequisiteCodes)assert.ok(seen.has(code),code+' must be created first.');
    seen.add(course.code);
    assert.equal(course.totalHours,course.lectureHours+course.tutorialHours+course.labHours);
  }
});
test('fixture identity is deterministic and namespaced by model',()=>{
  assert.equal(String(stableId('Course','a')),String(stableId('Course','a')));
  assert.notEqual(String(stableId('Course','a')),String(stableId('User','a')));
});
test('timetable avoids instructor, room and cohort double booking',()=>{
  const planner=new Timetable();
  const a=planner.reserve('winter','CS-A','Nadia','C3.01',2);
  const b=planner.reserve('winter','DMET-A','Nadia','D4.02',2);
  assert.equal(a.day,b.day);
  assert.ok(a.endTime<=b.startTime);
});
