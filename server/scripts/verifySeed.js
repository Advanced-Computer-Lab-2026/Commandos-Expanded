import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export function collectReferences(schema, document, prefix = '') {
  const references=[];
  const get=(object,path)=>path.split('.').reduce((value,key)=>value?.[key],object);
  schema.eachPath((path,type)=>{
    const value=get(document,path),full=prefix+path;
    if(value==null)return;
    if(type.schema) {
      const children=Array.isArray(value)?value:[value];
      for(const [i,child] of children.entries())references.push(...collectReferences(type.schema,child,full+(Array.isArray(value)?'['+i+'].':'.')));
    } else {
      const ref=type.options?.ref || type.$embeddedSchemaType?.options?.ref || type.caster?.options?.ref;
      if(ref)for(const id of (Array.isArray(value)?value:[value]))if(id!=null)references.push({path:full,model:ref,id:String(id)});
    }
  });
  return references;
}

export async function verifySeed(models, stats) {
  const users=await models.User.find({_id:{$in:stats.User.ids}}).lean();
  assert.equal(users.length,new Set(stats.User.ids).size,'Missing seeded user.');
  let references=0;
  for(const user of users) {
    await new models.User(user).validate();
    assert.match(user.password,/^\$2[aby]\$/,'Password must be a bcrypt hash.');
    // Previously seeded users may retain their live histories; never reset them.
    for(const ref of collectReferences(models.User.schema,user)) {
      assert.ok(await models[ref.model].exists({_id:ref.id}),'User.'+ref.path+' has a dangling reference.');
      references++;
    }
    if(user.assignedAdvisor)assert.equal((await models.User.findById(user.assignedAdvisor).select('role')).role,'Advisor');
  }
  const counts=[];
  for(const [name,Model] of Object.entries(models)) {
    if(name!=='User')assert.equal(stats[name].ids.length,0,'Non-user seed data must be empty.');
    counts.push({model:name,collection:Model.collection.name,inserted:stats[name].inserted,reused:stats[name].reused,seedDocuments:stats[name].ids.length,total:await Model.countDocuments()});
  }
  return {counts,checks:{schemaValidation:true,userReferences:true,referenceCount:references,nonUserSeedDataEmpty:true},fingerprints:{User:createHash('sha256').update(JSON.stringify(users.sort((a,b)=>String(a._id).localeCompare(String(b._id))))).digest('hex')}};
}
