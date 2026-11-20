import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadModels } from './seedSupport.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

const fixtureTag = 'stripe-evaluation-accounts-v1';
const objectId = (kind, key) => new mongoose.Types.ObjectId(
  createHash('sha256').update(`${fixtureTag}:${kind}:${key}`).digest('hex').slice(0, 24),
);
const accounts = [
  { key: 'successful-card', oldEmail: 'qa.stripe.success@student.guc.edu.eg', email: 'laila.fawzy@student.guc.edu.eg', fullName: 'Laila Fawzy', oldName: 'Stripe Successful Payment Student' },
  { key: 'declined-card', oldEmail: 'qa.stripe.declined@student.guc.edu.eg', email: 'karim.nabil@student.guc.edu.eg', fullName: 'Karim Nabil', oldName: 'Stripe Declined Payment Student' },
  { key: 'awaiting-card', oldEmail: 'qa.stripe.pending@student.guc.edu.eg', email: 'dina.hossam@student.guc.edu.eg', fullName: 'Dina Hossam', oldName: 'Stripe Awaiting Payment Student' },
  { key: 'wallet', oldEmail: 'qa.wallet.ready@student.guc.edu.eg', email: 'tarek.mahfouz@student.guc.edu.eg', fullName: 'Tarek Mahfouz', oldName: 'Wallet Payment Student' },
];
let connected = false;

try {
  if (process.env.NODE_ENV === 'production') throw new Error('Stripe evaluation accounts cannot be renamed in production.');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured in server/.env.');
  const models = await loadModels();
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  connected = true;
  if (mongoose.connection.name !== 'test') throw new Error(`Refusing database "${mongoose.connection.name}"; evaluation accounts can only be renamed in the test database.`);

  const ids = accounts.map(account => objectId('User', account.key));
  const rawUsers = await mongoose.connection.db.collection('users').find({ _id: { $in: ids } }).toArray();
  if (rawUsers.length !== accounts.length || rawUsers.some(user => user.fixtureTag !== fixtureTag)) {
    throw new Error('Expected all four tagged Stripe evaluation accounts; no records were changed.');
  }
  for (const account of accounts) {
    const user = rawUsers.find(item => String(item._id) === String(objectId('User', account.key)));
    if (![account.oldEmail, account.email].includes(user.email)
      || ![account.oldName, account.fullName].includes(user.fullName)) {
      throw new Error(`Account ${account.key} no longer matches the expected fixture; no records were changed.`);
    }
  }
  const collisions = await models.User.find({ email: { $in: accounts.map(account => account.email) }, _id: { $nin: ids } })
    .select('email').lean();
  if (collisions.length) throw new Error(`A target email is already in use (${collisions.map(user => user.email).join(', ')}); no records were changed.`);

  console.log(JSON.stringify({ database: mongoose.connection.name,
    mode: process.argv.includes('--apply') ? 'apply' : 'dry-run',
    changes: accounts.map(account => ({ from: account.oldEmail, to: account.email, name: account.fullName })),
    paymentData: 'Preserved: request status, balance, schedule, attempts and receipts.',
  }, null, 2));

  if (process.argv.includes('--apply')) {
    await mongoose.connection.transaction(async session => {
      for (const account of accounts) {
        await models.User.updateOne({ _id: objectId('User', account.key) },
          { $set: { email: account.email, fullName: account.fullName } },
          { session, runValidators: true });
      }
    });
    console.log('Renamed all four evaluation accounts.');
  } else console.log('Dry run only; pass --apply to rename the four accounts.');
} catch (error) {
  console.error('Stripe evaluation account rename failed:', error.name === 'ValidationError'
    ? Object.entries(error.errors).map(([key, value]) => `${key}: ${value.message}`).join('; ')
    : error.message);
  process.exitCode = 1;
} finally {
  if (connected) await mongoose.disconnect();
}
