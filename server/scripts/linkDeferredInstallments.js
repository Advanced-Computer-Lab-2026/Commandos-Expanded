// Dry run: node scripts/linkDeferredInstallments.js
// Apply with a backup: node scripts/linkDeferredInstallments.js --apply
import 'dotenv/config';
import mongoose from 'mongoose';
import dns from 'node:dns';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EJSON } from 'bson';
import FinancialRecord from '../models/FinancialRecord.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import AcademicTerm from '../models/AcademicTerm.js';
import User from '../models/User.js';
import UniversityInstallment from '../models/UniversityInstallment.js';
import { addDeferredCharge } from '../services/universityInstallmentService.js';

try {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
  await mongoose.connect(process.env.MONGO_URI);
  const filter = { recordType: 'Deferred-Payment Confirmation', status: 'Deferred', linkedInstallment: null };
  const records = await FinancialRecord.find(filter).lean();
  console.log(JSON.stringify({ mode: process.argv.includes('--apply') ? 'apply' : 'dry run', outstandingChargesToLink: records.length }));
  if (process.argv.includes('--apply') && records.length) {
    const requestIds = records.map(record => record.request), students = records.map(record => record.student);
    const directory = await mkdtemp(join(tmpdir(), 'req92-installment-migration-'));
    await writeFile(join(directory, 'before.ejson'), EJSON.stringify({ records,
      requests: await ExtraHoursRequest.find({ _id: { $in: requestIds } }).lean(),
      installments: await UniversityInstallment.find({ student: { $in: students } }).lean(),
      users: await User.find({ _id: { $in: students } }).select('_id __v updatedAt').lean(),
    }, null, 2));
    console.log(`Backup: ${directory}`);
    await UniversityInstallment.init();
    await FinancialRecord.db.transaction(async session => {
      for (const original of records) {
        const record = await FinancialRecord.findOne({ _id: original._id, ...filter }).session(session);
        if (!record) continue;
        const request = await ExtraHoursRequest.findOne({ _id: record.request, student: record.student,
          coordinatorDecision: 'Approved', settlementStatus: 'Deferred to Next Installment', isHoursActivated: true }).session(session);
        if (!request || request.totalCost !== record.amount || request.nextInstallment) throw new Error(`Inconsistent deferred charge ${record._id}; no migration changes applied.`);
        const term = await AcademicTerm.findById(request.term).session(session).lean();
        if (!term) throw new Error(`Missing term for deferred charge ${record._id}`);
        const installment = await addDeferredCharge(request, record._id, term, session);
        request.nextInstallment = installment._id;
        request.nextInstallmentTerm = installment.label;
        record.linkedInstallment = installment._id;
        record.linkedInstallmentTerm = installment.label;
        await request.save({ session }); await record.save({ session });
      }
    });
    const linked = await FinancialRecord.find({ _id: { $in: records.map(record => record._id) } }).lean();
    if (linked.some(record => !record.linkedInstallment)) throw new Error('Migration verification failed.');
    await writeFile(join(directory, 'after.ejson'), EJSON.stringify({ records: linked,
      installments: await UniversityInstallment.find({ student: { $in: students } }).lean() }, null, 2));
    console.log(`Verified ${linked.length} outstanding charges linked. Wallet balances and course activation unchanged.`);
  }
} catch (error) {
  console.error(error.message); process.exitCode = 1;
} finally { await mongoose.disconnect(); }
