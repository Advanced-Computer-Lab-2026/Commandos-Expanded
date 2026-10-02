import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const DATASET = 'commandos-development-v1';
export const DEVELOPMENT_PASSWORD = 'DevOnly-Commandos-2026!';
export function stableId(model, key) {
  // This is the identity of a document actually saved below, never a fabricated reference.
  return new mongoose.Types.ObjectId(createHash('sha256').update(DATASET + ':' + model + ':' + key).digest('hex').slice(0,24));
}
export async function loadModels() {
  const folder = new URL('../models/', import.meta.url);
  async function walk(url) {
    for (const entry of await readdir(fileURLToPath(url), { withFileTypes:true })) {
      const child = new URL(entry.name + (entry.isDirectory()?'/':''),url);
      if (entry.isDirectory()) await walk(child);
      else if (entry.name.endsWith('.js')) await import(child.href);
    }
  }
  await walk(folder);
  return { ...mongoose.models };
}
export function makeWriter(models, { readOnly = false } = {}) {
  const stats = Object.fromEntries(Object.entries(models).map(([name,model])=>[name,{model:name,collection:model.collection.name,inserted:0,reused:0,ids:[]}]));
  const indexed = new Set();
  async function ensure(name,key,values,natural) {
    const Model = models[name], id = stableId(name,key);
    let document = await Model.findById(id);
    if (!document && natural) {
      const matches = await Model.find(natural).limit(2);
      if (matches.length>1) throw new Error(name+': identifying fields match multiple existing records; no record was overwritten.');
      document = matches[0];
    }
    if (document) {
      await document.validate();
      stats[name].reused++;
    } else {
      if (readOnly) throw new Error(name+': a seed record is missing ('+key+'). Run npm run seed to create missing records.');
      try {
        for(const field of Object.keys(values)) {
          if(!Model.schema.path(field)&&!Object.keys(Model.schema.paths).some(path=>path.startsWith(field+'.')))throw new Error(name+': unknown schema field '+field);
        }
        document = new Model({ ...values,_id:id });
        await document.save(); // Runs validators and lifecycle hooks.
        stats[name].inserted++;
      } catch(error) {
        if (error.code!==11000) throw error;
        document=await Model.findById(id) || (natural?await Model.findOne(natural):null);
        if (!document) throw error;
        stats[name].reused++;
      }
    }
    if (!readOnly && !indexed.has(name)) {
      // The collection already contains a document. Build only the model's declared
      // indexes; never sync/drop indexes or manually create empty collections.
      await Model.createIndexes();
      indexed.add(name);
    }
    stats[name].ids.push(String(document._id));
    return document;
  }
  return {ensure,stats};
}
export class Timetable {
  constructor() { this.busy = new Map(); }
  reserve(term,cohort,instructor,room,hours) {
    const days=['Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday'];
    for(const day of days) for(let start=8;start+hours<=18;start++) {
      const keys=[cohort,instructor,room].map(value=>term+'|'+day+'|'+value);
      if(keys.every(key=>(this.busy.get(key)||[]).every(([a,b])=>start+hours<=a||start>=b))) {
        for(const key of keys)this.busy.set(key,[...(this.busy.get(key)||[]),[start,start+hours]]);
        const time=n=>String(Math.floor(n)).padStart(2,'0')+':'+(n%1?'30':'00');
        return {day,startTime:time(start),endTime:time(start+hours)};
      }
    }
    throw new Error('Unable to schedule '+cohort+' without a resource conflict.');
  }
}
