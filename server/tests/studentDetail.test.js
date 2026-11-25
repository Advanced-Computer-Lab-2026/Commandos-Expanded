import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, seed } from './helpers/testApp.js';
import User from '../models/User.js';
import ActivityLog from '../models/ActivityLog.js';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Instructor from '../models/Instructors.js';
import { blockingStatuses } from '../services/studentWorkflow.js';

let app;
let f;

before(async () => {
  app = await startTestApp();
});
after(() => app.stop());
beforeEach(async () => {
  f = await seed();
  await User.updateOne({ _id: f.alice._id }, { $set: { isAdvisingActive: true } });
});

const detail = (id, user) => app.call('GET', `/student-details/${id}`, user);

describe('student directory navigation data', () => {
  it('combines multiple selections in every directory filter with unified search for both staff roles', async () => {
    await User.updateOne({ _id: f.sara._id }, { assignedAdvisor: f.alice._id, major: 'CS', currentSemester: 7, academicStanding: 'Probation', workflowStatus: 'Draft', blockingStep: 'Awaiting Draft Completion', isActive: false });
    await User.updateOne({ _id: f.nour._id }, { major: 'DMET', currentSemester: 8, academicStanding: 'Good Academic Standing', workflowStatus: 'Schedule Assigned', blockingStep: 'None', isActive: true });
    await Schedule.create({ student: f.nour._id, term: f.schedule.term, scheduleType: 'Standard', status: 'Processed', allowedCreditHours: 34 });
    await AcademicTerm.updateOne({ _id: f.schedule.term }, { isCurrent: true });
    const multiple = new URLSearchParams();
    for (const [key, values] of Object.entries({ studentType: ['Normal Student', 'Advising Student'], major: ['CS', 'DMET'], semester: ['7', '8'], advisor: [String(f.alice._id), 'unassigned'], standing: ['Probation', 'Good Academic Standing'], accountStatus: ['Active', 'Inactive'], status: ['Draft', 'Schedule Assigned'], blockingStep: ['Awaiting Draft Completion', 'None'] })) {
      values.forEach(value => multiple.append(key, value));
    }
    for (const actor of [f.admin, f.coord]) {
      const result = await app.call('GET', `/student-details?${multiple}`, actor);
      assert.equal(result.status, 200); assert.equal(result.body.total, 2);
      for (const search of ['Sara', '64-12345', f.sara.email.toUpperCase()]) {
        const narrowed = await app.call('GET', `/student-details?${multiple}&search=${encodeURIComponent(search)}`, actor);
        assert.equal(narrowed.status, 200); assert.equal(narrowed.body.total, 1);
        assert.equal(narrowed.body.items[0]._id, String(f.sara._id));
      }
      assert.equal((await app.call('GET', `/student-details?${multiple}&limit=1&page=2`, actor)).body.items.length, 1);
      for (const invalid of ['major=CS&major=invalid', 'semester=7&semester=11', 'advisor=unassigned&advisor=invalid', 'status=Draft&status=invalid']) {
        assert.equal((await app.call('GET', `/student-details?${invalid}`, actor)).status, 400);
      }
    }
    const withUnset = await app.call('GET', '/student-details?major=CS&major=unset&semester=7&semester=unset', f.coord);
    assert.equal(withUnset.status, 200); assert.equal(withUnset.body.total, 1);
  });
  it('lists students with usable detail IDs, pagination and no credentials',async()=>{
    const result=await app.call('GET','/student-details?limit=1',f.coord);
    assert.equal(result.status,200);assert.equal(result.body.total,2);assert.equal(result.body.items.length,1);
    const student=result.body.items[0];
    assert.equal((await detail(student._id,f.coord)).status,200);
    assert.ok(!('password' in student));
    const next=await app.call('GET','/student-details?limit=1&page=2',f.coord);
    assert.notEqual(next.body.items[0]._id,student._id);
  });
  it('searches names and IDs and filters student type',async()=>{
    const result=await app.call('GET','/student-details?search=64-12345&studentType=Advising%20Student',f.admin);
    assert.equal(result.status,200);assert.equal(result.body.total,1);assert.equal(result.body.items[0]._id,String(f.sara._id));
    assert.equal(result.body.items[0].assignedAdvisor, null);
    await User.updateOne({ _id: f.sara._id }, { assignedAdvisor: f.alice._id });
    const assigned = await app.call('GET','/student-details?search=Sara&studentType=Advising%20Student',f.coord);
    assert.equal(assigned.status,200);
    assert.equal(assigned.body.items[0].assignedAdvisor.fullName,'Alice Advisor');
    assert.equal((await app.call('GET','/student-details?search=Sara&studentType=Normal%20Student',f.coord)).body.total,0);
    assert.equal((await app.call('GET','/student-details?studentType=Advisor',f.coord)).status,400);
  });
  it('filters the saved advisingReasons array and treats All Reasons as no restriction', async () => {
    await User.updateOne({ _id: f.sara._id }, { $set: { advisingReasons: ['Probation'] } });
    const match = await app.call('GET', '/student-details?advisingReason=Probation', f.coord);
    assert.equal(match.body.total, 1);
    assert.equal(match.body.items[0]._id, String(f.sara._id));
    const all = await app.call('GET', '/student-details?advisingReason=All%20Reasons', f.coord);
    assert.equal(all.body.total, 2);
  });
  it('instructor search accepts literal regex characters and rejects oversized input', async () => {
    const literal = await app.call('GET', '/users/instructors?search=%5B', f.admin);
    assert.equal(literal.status, 200);
    const oversized = await app.call('GET', '/users/instructors?search=' + 'a'.repeat(201), f.admin);
    assert.equal(oversized.status, 400);
  });
  it('makes every instructor accessible through stable pages and filtered totals', async () => {
    await Instructor.insertMany(Array.from({length:53}, (_, index) => {
      const number = String(index + 1).padStart(2, '0');
      return {fullName:`Instructor ${number}`, email:`instructor${number}@guc.edu.eg`, role:'Lecturer'};
    }));
    const legacy = await app.call('GET', '/users/instructors', f.admin);
    assert.equal(legacy.status, 200);
    assert.equal(legacy.body.items.length, 50);
    assert.equal(legacy.body.total, 53);
    const second = await app.call('GET', '/users/instructors?page=2&limit=20', f.admin);
    const third = await app.call('GET', '/users/instructors?page=3&limit=20', f.admin);
    assert.equal(second.body.items.length, 20);
    assert.equal(second.body.items[0].fullName, 'Instructor 21');
    assert.equal(third.body.items.length, 13);
    assert.equal(third.body.items.at(-1).fullName, 'Instructor 53');
    assert.equal(new Set([...second.body.items, ...third.body.items].map(item => item._id)).size, 33);
    const filtered = await app.call('GET', '/users/instructors?search=Instructor%205&limit=2', f.admin);
    assert.equal(filtered.body.total, 4);
    assert.equal(filtered.body.items.length, 2);
    assert.equal((await app.call('GET', '/users/instructors?page=0', f.admin)).status, 400);
    assert.equal((await app.call('GET', '/users/instructors?limit=101', f.admin)).status, 400);
  });
  it('filters directory workflow from current schedule actions alongside account fields', async () => {
    await AcademicTerm.updateOne({ _id: f.schedule.term }, { isCurrent: true });
    await User.updateOne({ _id: f.sara._id }, {
      assignedAdvisor: f.alice._id, major: 'CS', currentSemester: 7,
      academicStanding: 'Probation', workflowStatus: 'Draft', blockingStep: 'Awaiting Draft Completion', isActive: false,
    });
    const match = await app.call('GET', '/student-details?studentType=Advising%20Student&advisor=' + f.alice._id + '&major=CS&semester=7&standing=Probation&status=Draft&blockingStep=Awaiting%20Draft%20Completion&accountStatus=Inactive', f.admin);
    assert.equal(match.status, 200);
    assert.equal(match.body.total, 1);
    assert.equal(match.body.items[0]._id, String(f.sara._id));
    assert.equal(match.body.items[0].workflowStatus, 'Draft');
    assert.equal(match.body.items[0].blockingStep, 'Awaiting Draft Completion');
    const searchAndNoBlock = await app.call('GET', '/student-details?search=64-12345&blockingStep=None', f.coord);
    assert.equal(searchAndNoBlock.body.total, 0);
    assert.equal((await app.call('GET', '/student-details?advisor=bad-id', f.coord)).status, 400);
  });
  it('allows staff only',async()=>{
    assert.equal((await app.call('GET','/student-details',f.admin)).status,200);
    assert.equal((await app.call('GET','/student-details',f.alice)).status,403);
    assert.equal((await app.call('GET','/student-details',f.nour)).status,403);
    assert.equal((await app.call('GET','/student-details')).status,401);
  });
  it('accepts only the requested blocking statuses for administrators and coordinators', async () => {
    await AcademicTerm.updateOne({ _id: f.schedule.term }, { isCurrent: true });
    for (const actor of [f.admin, f.coord]) {
      for (const blocking of blockingStatuses) {
        const result = await app.call('GET', '/student-details?blockingStep=' + encodeURIComponent(blocking), actor);
        assert.equal(result.status, 200, blocking);
      }
      for (const obsolete of ['Pending student review', 'Schedule incomplete', 'Pending swap request', 'Schedule not assigned']) {
        assert.equal((await app.call('GET', '/student-details?blockingStep=' + encodeURIComponent(obsolete), actor)).status, 400);
      }
      await Schedule.updateOne({ _id: f.schedule._id }, { status: 'Processed' });
      const unblocked = await app.call('GET', '/student-details?blockingStep=None', actor);
      assert.equal(unblocked.body.total, 1);
      assert.equal(unblocked.body.items[0]._id, String(f.sara._id));
    }
  });
});

describe('Req 9 — student detail view', () => {
  it('opens an advising student with their advisor, status and recent activity', async () => {
    await User.updateOne({ _id: f.alice._id }, { isAdvisingActive: true });
    await User.updateOne({ _id: f.sara._id }, { assignedAdvisor: f.alice._id, workflowStatus: 'Draft' });
    await ActivityLog.create({
      student: f.sara._id,
      studentId: '64-12345',
      action: 'Advisor Assigned',
      scheduleVersion: 3,
      staffMember: f.coord._id,
      staffFullName: f.coord.fullName,
      staffEmail: f.coord.email,
      staffRole: 'Coordinator',
    });

    const res = await detail(f.sara._id, f.coord);
    assert.equal(res.status, 200);
    const { student } = res.body;
    assert.equal(student.fullName, 'Sara Student');
    assert.equal(student.studentId, '64-12345');
    assert.equal(student.studentType, 'Advising Student');
    assert.equal(student.assignedAdvisor.email, 'alice@guc.edu.eg');
    // A stored user label cannot create a schedule that does not exist.
    assert.equal(student.workflowStatus, 'Not Started');
    assert.equal(student.accountStatus, 'Active');
    assert.equal(student.recentActivity.length, 1);
  });

  it('opens a normal student, who has no advisor', async () => {
    const res = await detail(f.nour._id, f.coord);
    assert.equal(res.status, 200);
    assert.equal(res.body.student.studentType, 'Normal Student');
    assert.equal(res.body.student.assignedAdvisor, null);
  });

  it('never exposes credentials', async () => {
    await User.updateOne({ _id: f.sara._id }, { resetPasswordOTP: '123456' });
    const res = await detail(f.sara._id, f.coord);
    const raw = JSON.stringify(res.body);
    assert.ok(!raw.includes('hashed-in-real-life') && !raw.includes('123456'));
  });

  it('lets the Administrator view but not assign advisors', async () => {
    assert.equal((await detail(f.sara._id, f.coord)).body.permissions.canAssignAdvisor, true);
    const asAdmin = await detail(f.sara._id, f.admin);
    assert.equal(asAdmin.status, 200);
    assert.equal(asAdmin.body.permissions.canAssignAdvisor, false);
  });

  it('shows deactivated students as Inactive instead of hiding them', async () => {
    await User.updateOne({ _id: f.nour._id }, { isActive: false });
    const res = await detail(f.nour._id, f.coord);
    assert.equal(res.status, 200);
    assert.equal(res.body.student.accountStatus, 'Inactive');
  });

  it('allows staff detail access and rejects student and anonymous access', async () => {
    assert.equal((await detail(f.sara._id, f.alice)).status, 200);
    assert.equal((await detail(f.sara._id, f.nour)).status, 403);
    assert.equal((await detail(f.sara._id)).status, 401);
  });

  it('rejects malformed ids and ids that are not students', async () => {
    assert.equal((await detail('nope', f.coord)).status, 400);
    assert.equal((await detail(f.alice._id, f.coord)).status, 404, 'staff are not students');
    assert.equal((await detail('64b7f0f0f0f0f0f0f0f0f0f0', f.coord)).status, 404);
  });
});
