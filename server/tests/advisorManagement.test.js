import { describe, it, before, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startTestApp, seed } from './helpers/testApp.js';
import { getTransporter } from '../config/mailer.js';
import User from '../models/User.js';
import Schedule from '../models/Schedule.js';
import ActivityLog from '../models/ActivityLog.js';
import GraduationPlan from '../models/GraduationPlan.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import Notification from '../models/Notification.js';
const originalEmailAllowlist = process.env.EMAIL_RECIPIENT_ALLOWLIST;

let app;
let f; // fixtures from seed()
let sent; // emails captured instead of sent

before(async () => {
  app = await startTestApp({ replicaSet: true });
});
after(async () => {
  if (originalEmailAllowlist === undefined) delete process.env.EMAIL_RECIPIENT_ALLOWLIST;
  else process.env.EMAIL_RECIPIENT_ALLOWLIST = originalEmailAllowlist;
  await app.stop();
});

beforeEach(async () => {
  process.env.EMAIL_RECIPIENT_ALLOWLIST = 'alice@guc.edu.eg,bob@guc.edu.eg,amrahmed@guc.edu.eg';
  f = await seed();
  sent = [];
  mock.method(getTransporter(), 'sendMail', async (mail) => {
    sent.push(mail);
    return { message: '' };
  });
});
afterEach(() => mock.restoreAll());

const addAdvisor = (email) => app.call('POST', '/advisors', f.coord, { email });
const assign = (student, advisor) => app.call('PUT', `/advisors/students/${student._id}/advisor`, f.coord, { advisorId: advisor._id });

describe('Req 11 — add advisor by GUC email', () => {
  it('promotes a roleless staff account and sends its advisor notification', async () => {
    const person = await f.makeUser({ fullName: 'Amr Ahmed', email: 'amrahmed@guc.edu.eg' });
    const lookup = await app.call('GET', '/advisors/lookup?email=amrahmed@guc.edu.eg', f.coord);
    assert.equal(lookup.status, 200);
    assert.equal(lookup.body.advisor.fullName, 'Amr Ahmed');
    const result = await addAdvisor(person.email);
    assert.equal(result.status, 201);
    assert.equal(result.body.emailSent, true);
    const saved = await User.findById(person._id);
    assert.equal(saved.role, 'Advisor');
    assert.equal(saved.isAdvisingActive, true);
    assert.equal(sent[0].to, person.email);
  });
  it('shows the full name for a valid email, ignoring case and spaces', async () => {
    const res = await app.call('GET', '/advisors/lookup?email=%20ALICE@guc.edu.eg%20', f.coord);
    assert.equal(res.status, 200);
    assert.equal(res.body.advisor.fullName, 'Alice Advisor');
  });

  it('rejects emails that cannot be advisors', async () => {
    const cases = [
      ['sara@student.guc.edu.eg', 400], // student domain
      ['cora@guc.edu.eg', 400], // not an advisor account
      ['nobody@guc.edu.eg', 404], // no account
      ['garbage', 400], // malformed
    ];
    for (const [email, status] of cases) {
      const res = await app.call('GET', `/advisors/lookup?email=${email}`, f.coord);
      assert.equal(res.status, status, email);
    }
  });

  it('allows staff to read advisor options while rejecting students and anonymous requests', async () => {
    assert.equal((await app.call('GET', '/advisors', f.admin)).status, 200);
    assert.equal((await app.call('GET', '/advisors', f.alice)).status, 401, 'an advisor outside the roster has no staff access');
    await addAdvisor(f.alice.email);
    assert.equal((await app.call('GET', '/advisors', f.alice)).status, 200);
    assert.equal((await app.call('GET', '/advisors')).status, 401);
  });

  it('adds the advisor to the system and lists them', async () => {
    const res = await addAdvisor('alice@guc.edu.eg');
    assert.equal(res.status, 201);
    assert.equal((await User.findById(f.alice._id)).isAdvisingActive, true);

    const list = await app.call('GET', '/advisors', f.coord);
    assert.deepEqual(list.body.advisors.map((a) => [a.email, a.isAdvisingActive, a.studentCount]), [['alice@guc.edu.eg', true, 0], ['bob@guc.edu.eg', false, 0]]);
  });

  it('refuses to add the same advisor twice', async () => {
    await addAdvisor('alice@guc.edu.eg');
    assert.equal((await addAdvisor('alice@guc.edu.eg')).status, 409);
  });

  it('lets only one of two concurrent adds succeed, so only one email goes out', async () => {
    const results = await Promise.all([addAdvisor('alice@guc.edu.eg'), addAdvisor('alice@guc.edu.eg')]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal(sent.length, 1);
  });
});

describe('Req 13 — roster change emails', () => {
  it('skips excluded roster emails without undoing the advisor change', async () => {
    process.env.EMAIL_RECIPIENT_ALLOWLIST = '';
    const result = await addAdvisor(f.alice.email);
    assert.equal(result.status, 201);
    assert.equal(result.body.emailSent, false);
    assert.equal(result.body.emailPending, false);
    assert.equal(result.body.emailSuppressed, true);
    assert.equal(sent.length, 0);
    assert.equal((await User.findById(f.alice._id)).isAdvisingActive, true);
  });
  it('emails the advisor when added', async () => {
    const res = await addAdvisor('alice@guc.edu.eg');
    assert.equal(res.body.emailSent, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'alice@guc.edu.eg');
    assert.match(sent[0].subject, /added/i);
    assert.match(sent[0].text, /Alice Advisor/);
  });

  it('emails the advisor when removed', async () => {
    await addAdvisor('alice@guc.edu.eg');
    sent.length = 0;
    const res = await app.call('DELETE', '/advisors', f.coord, { email: 'alice@guc.edu.eg' });
    assert.equal(res.body.emailSent, true);
    assert.equal(sent.length, 1);
    assert.match(sent[0].subject, /removed/i);
  });

  it('keeps the roster change and reports emailSent=false when the mail fails', async () => {
    mock.restoreAll();
    mock.method(getTransporter(), 'sendMail', async () => {
      throw new Error('SMTP down');
    });
    mock.method(console, 'error', () => {}); // expected failure, keep the test output clean

    const res = await addAdvisor('alice@guc.edu.eg');
    assert.equal(res.status, 201);
    assert.equal(res.body.emailSent, false);
    assert.equal((await User.findById(f.alice._id)).isAdvisingActive, true);
  });

  it('answers promptly and reports emailPending when the mail server is slow', async () => {
    mock.restoreAll();
    mock.method(getTransporter(), 'sendMail', () => new Promise(() => {})); // never settles
    process.env.ADVISOR_EMAIL_WAIT_MS = '50';
    try {
      const res = await addAdvisor('alice@guc.edu.eg');
      assert.equal(res.status, 201);
      assert.equal(res.body.emailSent, false);
      assert.equal(res.body.emailPending, true);
      assert.equal((await User.findById(f.alice._id)).isAdvisingActive, true);
    } finally {
      delete process.env.ADVISOR_EMAIL_WAIT_MS;
    }
  });
});

describe('Req 14 — assign / reassign advisor', () => {
  beforeEach(async () => {
    await addAdvisor('alice@guc.edu.eg');
    await addAdvisor('bob@guc.edu.eg');
  });

  it('assigns, then reassigns while reporting the previous advisor', async () => {
    const first = await assign(f.sara, f.alice);
    assert.equal(first.status, 200);
    assert.equal(first.body.previousAdvisor, null);

    const second = await assign(f.sara, f.bob);
    assert.equal(second.status, 200);
    assert.equal(second.body.previousAdvisor.email, 'alice@guc.edu.eg');
    assert.equal(String((await User.findById(f.sara._id)).assignedAdvisor), String(f.bob._id));
  });

  it('preserves the schedule and records advisor history', async () => {
    const plan = await GraduationPlan.create({ student: f.sara._id, advisor: f.alice._id, termsPlan: [] });
    const request = await ExtraHoursRequest.create({ student: f.sara._id, advisor: f.alice._id, term: f.schedule.term, totalRequestedHours: 3, totalCost: 2400 });
    const before = JSON.stringify(await Schedule.findById(f.schedule._id).lean());
    await assign(f.sara, f.alice);
    await assign(f.sara, f.bob);

    assert.equal(JSON.stringify(await Schedule.findById(f.schedule._id).lean()), before);
    assert.deepEqual(await GraduationPlan.findById(plan._id).lean(), plan.toObject());
    assert.deepEqual(await ExtraHoursRequest.findById(request._id).lean(), request.toObject());
    const directory = await app.call('GET', '/student-details?studentType=Advising%20Student', f.coord);
    assert.equal(directory.body.items.find(s => s._id === String(f.sara._id)).assignedAdvisor.fullName, 'Bob Advisor');

    const schedule = await Schedule.findById(f.schedule._id);
    assert.equal(schedule.version, 3);
    assert.equal(schedule.status, 'Draft');

    const logs = await ActivityLog.find({ student: f.sara._id, action: 'Advisor Assigned' }).sort('actionDate');
    assert.equal(logs.length, 2);
    assert.equal(logs[1].metadata.previousAdvisor.email, 'alice@guc.edu.eg');
    assert.equal(logs[1].metadata.newAdvisor.email, 'bob@guc.edu.eg');
    assert.equal(logs[1].scheduleVersion, 3);
    assert.equal(logs[1].staffEmail, 'cora@guc.edu.eg');
  });

  it('rejects invalid assignments', async () => {
    await app.call('DELETE', '/advisors', f.coord, { email: 'bob@guc.edu.eg' });
    assert.equal((await assign(f.sara, f.bob)).status, 404, 'advisor no longer in the system');
    assert.equal((await assign(f.nour, f.alice)).status, 404, 'normal students have no advisor');
    assert.equal((await app.call('PUT', '/advisors/students/not-an-id/advisor', f.coord, { advisorId: f.alice._id })).status, 400);

    await assign(f.sara, f.alice);
    assert.equal((await assign(f.sara, f.alice)).status, 409, 'already assigned');
  });

  it('notifies each newly assigned advisor and exposes notifications only to their recipient', async () => {
    await assign(f.sara, f.alice);
    const notification = await Notification.findOne({ recipientId: f.alice._id }).lean();
    assert.equal(await Notification.countDocuments({}), 1);
    assert.equal(notification.category, 'Advisor Assignment');
    assert.equal(notification.title, 'New advising student assigned');
    assert.equal(notification.message, 'Sara Student (64-12345) has been assigned to you.');
    assert.equal(notification.actionLink, `/advisor/advising-students/${f.sara._id}`);
    assert.equal(notification.isRead, false);

    const list = await app.call('GET', '/notifications', f.alice);
    assert.equal(list.body.unreadCount, 1);
    assert.equal(list.body.items[0]._id, String(notification._id));
    for (const other of [f.bob, f.coord, f.sara]) {
      assert.equal((await app.call('GET', '/notifications', other)).body.total, 0);
      assert.equal((await app.call('PATCH', `/notifications/${notification._id}/read`, other)).status, 404);
    }
    assert.equal((await app.call('PATCH', `/notifications/${notification._id}/read`, f.alice)).status, 200);
    assert.equal((await app.call('GET', '/notifications', f.alice)).body.unreadCount, 0);
    assert.equal((await assign(f.sara, f.alice)).status, 409);
    assert.equal(await Notification.countDocuments({}), 1);
    await assign(f.sara, f.bob);
    assert.equal(await Notification.countDocuments({ recipientId: f.alice._id }), 1);
    assert.equal(await Notification.countDocuments({ recipientId: f.bob._id }), 1);
    await assign(f.sara, f.alice);
    assert.equal(await Notification.countDocuments({ recipientId: f.alice._id }), 2);
  });

  it('omits an unavailable student ID from the notification message', async () => {
    await User.updateOne({ _id: f.sara._id }, { $unset: { studentId: 1 } });
    assert.equal((await assign(f.sara, f.alice)).status, 200);
    assert.equal((await Notification.findOne()).message, 'Sara Student has been assigned to you.');
  });

  it('creates no notifications for invalid or unauthorized requests', async () => {
    for (const actor of [undefined, f.admin, f.alice, f.sara]) {
      const res = await app.call('PUT', `/advisors/students/${f.sara._id}/advisor`, actor, { advisorId: f.bob._id });
      assert.equal(res.status, actor ? 403 : 401);
    }
    assert.equal((await assign(f.nour, f.alice)).status, 404);
    assert.equal((await app.call('PUT', '/advisors/students/invalid/advisor', f.coord, { advisorId: f.alice._id })).status, 400);
    await app.call('DELETE', '/advisors', f.coord, { email: f.bob.email });
    assert.equal((await assign(f.sara, f.bob)).status, 404);
    assert.equal(await Notification.countDocuments({}), 0);
  });

  for (const [model, method] of [[Notification, 'create'], [ActivityLog, 'insertMany']]) {
    it(`rolls back assignment, history and notifications when ${model.modelName} fails`, async () => {
      await assign(f.sara, f.alice);
      mock.method(console, 'error', () => {});
      mock.method(model, method, async () => { throw new Error('Injected persistence failure'); });
      assert.equal((await assign(f.sara, f.bob)).status, 500);
      assert.equal(String((await User.findById(f.sara._id)).assignedAdvisor), String(f.alice._id));
      assert.equal(await ActivityLog.countDocuments({ action: 'Advisor Assigned' }), 1);
      assert.equal(await Notification.countDocuments({}), 1);
      assert.equal(await Notification.countDocuments({ recipientId: f.bob._id }), 0);
    });
  }

  it('retries a transient transaction failure without duplicating notifications or history', async () => {
    const original = Notification.create;
    let attempts = 0;
    mock.method(Notification, 'create', async function (...args) {
      const result = await original.apply(this, args);
      if (++attempts === 1) {
        const error = new mongoose.mongo.MongoServerError({ message: 'Injected transient failure' });
        error.addErrorLabel('TransientTransactionError');
        throw error;
      }
      return result;
    });
    assert.equal((await assign(f.sara, f.alice)).status, 200);
    assert.equal(attempts, 2);
    assert.equal(await Notification.countDocuments({}), 1);
    assert.equal(await ActivityLog.countDocuments({ action: 'Advisor Assigned' }), 1);
  });

  it('does not silently overwrite a concurrent reassignment', async () => {
    // Force the race deterministically: someone else assigns Bob after the service has read the student
    // (no advisor yet) but before it writes.
    const original = User.updateOne;
    let changed = false;
    mock.method(User, 'updateOne', async function (...args) {
      if (!changed) {
        changed = true;
        await User.collection.updateOne({ _id: f.sara._id }, { $set: { assignedAdvisor: f.bob._id } });
      }
      return original.apply(this, args);
    });

    const res = await assign(f.sara, f.alice);
    mock.restoreAll();

    assert.equal(res.status, 409);
    assert.equal(String((await User.findById(f.sara._id)).assignedAdvisor), String(f.bob._id), "the other writer's change survives");
    assert.equal(await ActivityLog.countDocuments({ student: f.sara._id, action: 'Advisor Assigned' }), 0);
    assert.equal(await Notification.countDocuments({}), 0);
  });
});

describe('Req 12 — remove advisor by GUC email', () => {
  beforeEach(async () => {
    await addAdvisor('bob@guc.edu.eg');
    await assign(f.sara, f.bob);
  });

  it('unassigns students but keeps the account, the schedule and the history', async () => {
    const res = await app.call('DELETE', '/advisors', f.coord, { email: 'bob@guc.edu.eg' });
    assert.equal(res.status, 200);
    assert.equal(res.body.unassignedStudents, 1);

    const bob = await User.findById(f.bob._id);
    assert.equal(bob.isAdvisingActive, false);
    assert.equal((await User.findById(f.bob._id).select('+sessionVersion')).sessionVersion, 1, 'removal revokes all existing sessions');
    assert.equal(bob.isActive, true, 'removal is not account deactivation');
    assert.equal((await User.findById(f.sara._id)).assignedAdvisor, null);
    assert.ok(await Schedule.findById(f.schedule._id));

    const actions = (await ActivityLog.find({ student: f.sara._id }).sort('actionDate')).map((l) => l.action);
    assert.deepEqual(actions, ['Advisor Assigned', 'Advisor Removed']);
  });

  it('refuses to remove an advisor who is not in the system, and allows re-adding', async () => {
    await app.call('DELETE', '/advisors', f.coord, { email: 'bob@guc.edu.eg' });
    assert.equal((await app.call('DELETE', '/advisors', f.coord, { email: 'bob@guc.edu.eg' })).status, 409);
    assert.equal((await app.call('DELETE', '/advisors', f.coord, { email: 'nobody@guc.edu.eg' })).status, 404);
    assert.equal((await addAdvisor('bob@guc.edu.eg')).status, 201);
    assert.equal((await User.findById(f.bob._id).select('+sessionVersion')).sessionVersion, 1, 're-add never restores revoked tokens');
  });

  it('logs every unassigned student with their own schedule version', async () => {
    const extra = await Promise.all(
      Array.from({ length: 24 }, (_, i) =>
        f.makeUser({
          fullName: `Student ${i}`,
          email: `student${i}@student.guc.edu.eg`,
          role: 'Advising Student',
          studentType: 'Advising Student',
          studentId: `64-${20000 + i}`,
          assignedAdvisor: f.bob._id,
        })
      )
    );

    const res = await app.call('DELETE', '/advisors', f.coord, { email: 'bob@guc.edu.eg' });
    assert.equal(res.body.unassignedStudents, 25);
    assert.equal(await User.countDocuments({ assignedAdvisor: f.bob._id }), 0);

    const removed = await ActivityLog.find({ action: 'Advisor Removed' });
    assert.equal(removed.length, 25);
    const versionOf = (student) => removed.find((l) => String(l.student) === String(student._id)).scheduleVersion;
    assert.equal(versionOf(f.sara), 3, 'student with a schedule keeps its version');
    assert.equal(versionOf(extra[0]), 0, 'student without a schedule logs version 0');
  });
});
