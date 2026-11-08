import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { loadModels, makeWriter } from './seedSupport.js';
import { seedScenarios } from './seedScenarios.js';
import { verifySeed } from './verifySeed.js';

dotenv.config({ path: fileURLToPath(new URL('../.env',import.meta.url)), quiet:true });
mongoose.set('autoCreate',false);
mongoose.set('autoIndex',false);
const readOnly=process.argv.includes('--verify');
const reportPath=process.argv.find(arg=>arg.startsWith('--report='))?.slice('--report='.length);
try {
  if(process.env.NODE_ENV==='production')throw new Error('Development seeding is disabled in production.');
  if(!process.env.MONGO_URI)throw new Error('MONGO_URI is required in the existing server environment.');
  // Extract database name from MongoDB URI (e.g. mongodb://user:pass@host:port/dbname)
  // MongoDB URIs are not valid HTTP URLs, so use regex fallback instead of new URL()
  const mongoUri = process.env.MONGO_URI || '';
  const dbNameMatch = mongoUri.match(/mongodb:\/\/[^\/]+\/([^?#]+)/i);
  const databaseInUri = dbNameMatch ? dbNameMatch[1] : '';
  if (!databaseInUri) throw new Error('Could not extract database name from MONGO_URI');
  if(['sample_mflix','admin','config','local'].includes(databaseInUri))throw new Error('Refusing to seed a sample or system database.');
  dns.setServers(['8.8.8.8','8.8.4.4']);
  const models=await loadModels();
  await mongoose.connect(process.env.MONGO_URI,{autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:10000});
  if(['sample_mflix','admin','config','local'].includes(mongoose.connection.name))throw new Error('Refusing to use a sample or system database.');
  console.log((readOnly?'Verifying':'Seeding')+' '+mongoose.connection.name+' through '+Object.keys(models).length+' existing Mongoose models.');
  const writer=makeWriter(models,{readOnly});
  await seedScenarios(models,writer);
  if(!writer.stats.User.ids.length)throw new Error('No development users were seeded.');
  const verification=await verifySeed(models,writer.stats);
  const report={database:mongoose.connection.name,mode:readOnly?'verify':'seed',...verification};
  console.table(report.counts);
  console.log(JSON.stringify(report.checks));
  if(reportPath)await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');
  console.log(readOnly?'Read-only verification passed.':'Seed completed. Existing documents were reused without changes; no collections were cleared or dropped.');
  console.log('Development login: dev.admin@guc.edu.eg (see server/scripts/SEED_DATA.md for development-only credentials).');
} catch(error) {
  if(error.name==='ValidationError')console.error('Seed validation failed:',Object.entries(error.errors).map(([path,e])=>path+': '+e.kind).join(', '));
  else if(['Error','AssertionError'].includes(error.name)&&!String(error.message).includes('mongodb'))console.error('Seed failed:',error.name,'code:',error.code??'unavailable');
  else console.error('Seed failed:',error.name,'code:',error.code??'unavailable');
  process.exitCode=1;
} finally {
  await mongoose.disconnect();
}