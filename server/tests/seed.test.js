import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { loadModels, stableId, DEVELOPMENT_PASSWORD } from '../scripts/seedSupport.js';
import { seedScenarios } from '../scripts/seedScenarios.js';
import { collectReferences } from '../scripts/verifySeed.js';
import { catalogue } from '../scripts/seedCatalogue.js';

test('users-only seed validates, supports every role and never seeds other models',async t=>{
  const models=await loadModels(),docs=Object.fromEntries(Object.keys(models).map(name=>[name,[]]));
  t.mock.method(models.User,'findOne',()=>({select:async()=>null}));
  const writer={async ensure(name,key,values) {
    assert.equal(name,'User');
    const doc=new models[name]({...values,_id:stableId(name,key)});
    await doc.validate();docs[name].push(doc.toObject());return doc;
  }};
  const context=await seedScenarios(models,writer);
  assert.equal(docs.User.length,37);
  assert.equal(new Set(docs.User.map(user=>user.email)).size,37);
  assert.equal(new Set(context.students.map(user=>user.studentId)).size,29);
  assert.equal(new Set(docs.User.map(user=>user.role).filter(Boolean)).size,5);
  assert.equal(docs.User.filter(user=>!user.isActive).length,2);
  assert.equal(context.advisors.filter(user=>user.isAdvisingActive).length,5);
  assert.equal(context.advisors.filter(user=>!user.isAdvisingActive).length,0);
  const candidate=docs.User.find(user=>user.email==='dev.ahmed.samir@guc.edu.eg');
  assert.equal(candidate.role,undefined);
  assert.equal(candidate.isAdvisingActive,false);
  assert.ok(context.students.some(user=>user.role==='Advising Student'&&!user.assignedAdvisor));
  for(const user of docs.User) {
    assert.equal(user.workflowStatus,user.role?.includes('Student')?'Not Started':undefined);
    for(const field of ['completedCourses','failedCourses','unattendedCourses'])assert.deepEqual(user[field],[]);
    for(const ref of collectReferences(models.User.schema,user)) {
      assert.equal(ref.model,'User');
      assert.ok(context.advisors.some(advisor=>String(advisor._id)===ref.id));
    }
    assert.ok(await bcrypt.compare(process.env.SEED_DEV_PASSWORD||DEVELOPMENT_PASSWORD,user.password));
  }
  for(const [name,records] of Object.entries(docs))if(name!=='User')assert.deepEqual(records,[]);
  assert.deepEqual(catalogue,[]);
});

test('fixture identities remain stable and namespaced',()=>{
  assert.equal(String(stableId('User','administrator')),String(stableId('User','administrator')));
  assert.notEqual(String(stableId('User','administrator')),String(stableId('Course','administrator')));
});
