// Explicit read-only login verification; this does not execute the seed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import dns from 'node:dns';
import app from '../server.js';
import { DEVELOPMENT_PASSWORD } from '../scripts/seedSupport.js';

test('development users log in with every implemented role', {timeout:60000},async()=>{
  assert.notEqual(process.env.NODE_ENV,'production');
  dns.setServers(['8.8.8.8','8.8.4.4']);
  await mongoose.connect(process.env.MONGO_URI,{autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:10000});
  let server;
  try {
    assert.ok(!['sample_mflix','admin','config','local'].includes(mongoose.connection.name));
    server=app.listen(0,'127.0.0.1');
    await new Promise(resolve=>server.once('listening',resolve));
    const base='http://127.0.0.1:'+server.address().port+'/api';
    const password=process.env.SEED_DEV_PASSWORD||DEVELOPMENT_PASSWORD;
    for(const [email,role] of [
      ['dev.admin@guc.edu.eg','Administrator'],['dev.coordinator@guc.edu.eg','Coordinator'],
      ['dev.advisor1@guc.edu.eg','Advisor'],['dev.amira.hassan@student.guc.edu.eg','Normal Student'],
      ['dev.maya.saleh@student.guc.edu.eg','Advising Student'],
    ]) {
      const response=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
      assert.equal(response.status,200);assert.equal((await response.json()).user.role,role);
    }
    const inactive=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'dev.heba.essam@student.guc.edu.eg',password})});
    assert.equal(inactive.status,401);
  } finally {
    if(server)await new Promise(resolve=>server.close(resolve));
    await mongoose.disconnect();
  }
});
