import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import User from '../models/User.js';
import { staffAccounts } from './seedScenarios.js';
import { stableId, DEVELOPMENT_PASSWORD } from './seedSupport.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);

try {
  if (process.env.NODE_ENV === 'production') throw new Error('Development seeding is disabled in production.');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  dns.setServers(['8.8.8.8', '8.8.4.4']);
  await mongoose.connect(process.env.MONGO_URI, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000 });
  if (['sample_mflix', 'admin', 'config', 'local'].includes(mongoose.connection.name)) throw new Error('Refusing to seed a sample or system database.');
  const { key, ...fields } = staffAccounts.find(account => account.key === 'advisor-ahmed-samir');
  let advisor = await User.findOne({ email: fields.email });
  if (!advisor) {
    const password = process.env.SEED_DEV_PASSWORD || DEVELOPMENT_PASSWORD;
    if (password.length < 12) throw new Error('SEED_DEV_PASSWORD must have at least 12 characters.');
    advisor = await User.create({ ...fields, _id: stableId('User', key), password: await bcrypt.hash(password, 12) });
    console.log('Created one advisor account.');
  } else {
    console.log('Existing account preserved.');
  }
  if (process.argv.includes('--prepare-for-add')) {
    if (await User.exists({ assignedAdvisor: advisor._id })) throw new Error('Cannot reset an account with assigned students.');
    if (advisor.role && advisor.role !== 'Advisor') throw new Error('Cannot reset an account with a different role.');
    await User.updateOne({ _id: advisor._id }, { $unset: { role: 1 }, $set: { isAdvisingActive: false }, $inc: { sessionVersion: 1 } });
    console.log('Prepared staff account for Add Advisor by email.');
  }
  const saved = await User.findById(advisor._id).select('fullName email role isAdvisingActive').lean();
  console.log(JSON.stringify(saved));
} catch (error) {
  console.error('Additional advisor seed failed:', error.name, 'code:', error.code ?? 'unavailable');
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
