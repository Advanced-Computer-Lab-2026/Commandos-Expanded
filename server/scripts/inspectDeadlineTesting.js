import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import bcrypt from 'bcryptjs';
import { loadModels, DEVELOPMENT_PASSWORD } from './seedSupport.js';
import { loadMySchedule } from '../services/studentScheduleViewService.js';
import { findEligibleSwapGroups } from '../services/findEligibleSwapGroupsService.js';
import { getMyPreferences } from '../services/advisingService.js';
import { getSlotChangeContext } from '../services/studentSlotChangeService.js';
dotenv.config({ path: new URL('../.env', import.meta.url), quiet: true });
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);
dns.setServers(['8.8.8.8', '8.8.4.4']);
try {
  const models = await loadModels();
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000, autoCreate: false, autoIndex: false });
  const terms = await models.AcademicTerm.find({ isCurrent: true }).lean();
  console.log('Current terms:', JSON.stringify(terms));
  if (terms.length !== 1) throw new Error('Expected exactly one current term.');
  const term = terms[0];
  const users = await models.User.find({ isActive: true, email: { $in: [
    'dev.admin@guc.edu.eg', 'dev.coordinator@guc.edu.eg',
    'eval.laila.samir@student.guc.edu.eg',
    'eval.ahmed.khaled@student.guc.edu.eg', 'eval.hassan.ibrahim@student.guc.edu.eg',
  ] } }).select('password fullName email role isAdvisingActive assignedAdvisor major currentSemester').lean();
  for (const user of users) {
    let password = 'unknown';
    for (const candidate of [DEVELOPMENT_PASSWORD, 'Sprint2-QA-2026!']) {
      if (user.password && await bcrypt.compare(candidate, user.password)) { password = candidate === DEVELOPMENT_PASSWORD ? 'development' : 'sprint2'; break; }
    }
    const schedule = await models.Schedule.findOne({ term: term._id, student: user._id }).select('status scheduleType studyGroup selectedCourses assignedSlots validationIssues').lean();
    if (!schedule && ['Normal Student', 'Advising Student'].includes(user.role)) continue;
    const summary = { email: user.email, role: user.role, isAdvisingActive: user.isAdvisingActive, password, assignedAdvisor: user.assignedAdvisor,
      schedule: schedule ? { id: schedule._id, status: schedule.status, type: schedule.scheduleType, group: schedule.studyGroup, courses: schedule.selectedCourses.map(c => c.courseCode), slots: schedule.assignedSlots.length, validationIssues: schedule.validationIssues } : null };
    if (schedule && ['Normal Student', 'Advising Student'].includes(user.role)) {
      try {
        const visible = await loadMySchedule(user);
        summary.visibleSchedule = Boolean(visible.schedule);
        if (user.role === 'Normal Student') summary.eligibleGroups = (await findEligibleSwapGroups(user._id)).items.map(g => g.studyGroup);
        if (user.role === 'Normal Student') summary.openRequests = await models.SwapRequest.countDocuments({ term: term._id, requesterStudent: user._id, status: 'Open' });
        if (user.role === 'Advising Student') {
          summary.preferencesAllowed = (await getMyPreferences(user)).availability;
          const context = await getSlotChangeContext(user);
          summary.slotChangesAllowed = context.availability;
          summary.requestableSlots = context.slots.length;
          summary.pendingSlotRequests = await models.SlotChangeRequest.countDocuments({ term: term._id, student: user._id, status: 'Pending' });
        }
      } catch (error) { summary.error = error.message; }
    }
    console.log(JSON.stringify(summary));
  }
} catch (error) {
  console.error('Inspection failed:', error.name, error.code ?? error.message);
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
