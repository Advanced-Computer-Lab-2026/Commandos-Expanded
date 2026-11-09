import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import { loadModels } from './seedSupport.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const email = 'payqa.wallet@student.guc.edu.eg';
const targetBalance = 10000;
let connected = false;
try {
  if (process.env.NODE_ENV === 'production') throw new Error('Payment QA wallet changes are disabled in production.');
  const models = await loadModels();
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  connected = true;
  if (mongoose.connection.name !== 'test') throw new Error(`Refusing to modify database "${mongoose.connection.name}"; payment QA data requires the test database.`);
  const student = await models.User.findOne({ email, role: 'Advising Student' }).select('_id email walletBalance').lean();
  if (!student) throw new Error('The payment QA wallet student was not found.');
  const currentBalance = Number(student.walletBalance || 0);
  const nextBalance = Math.max(currentBalance, targetBalance);
  console.log(JSON.stringify({ database: mongoose.connection.name, student: email, currentBalance,
    nextBalance, mode: process.argv.includes('--apply') ? 'apply' : 'dry-run' }, null, 2));
  if (process.argv.includes('--apply') && nextBalance > currentBalance) {
    const result = await models.User.updateOne({ _id: student._id, walletBalance: student.walletBalance }, { $set: { walletBalance: nextBalance } });
    if (result.modifiedCount !== 1) throw new Error('The wallet changed during the update; refresh and retry.');
    console.log('Updated the QA wallet balance.');
  } else if (!process.argv.includes('--apply')) console.log('Dry run only; pass --apply to update this test account.');
  else console.log('The wallet already meets the requested test balance; no change was needed.');
} catch (error) {
  console.error('Payment QA wallet update failed:', error.message);
  process.exitCode = 1;
} finally {
  if (connected) await mongoose.disconnect();
}
