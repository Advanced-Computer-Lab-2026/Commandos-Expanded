import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { startTestApp, seed } from './helpers/testApp.js';
import { ChatTyping } from '../models/AdvisingChat.js';
import User from '../models/User.js';

let app;
let fixture;
const root = '/advising-chat';

before(async () => { app = await startTestApp({ replicaSet: true }); });
after(async () => { await app?.stop(); });
beforeEach(async () => {
  fixture = await seed();
  await User.updateMany({ _id: { $in: [fixture.alice._id, fixture.bob._id] } }, { $set: { isAdvisingActive: true } });
});
const open = (user, studentId) => app.call('POST', `${root}/open`, user, { studentId });
const inbox = user => app.call('GET', root, user);
const history = (user, id, query = '') => app.call('GET', `${root}/${id}/messages${query}`, user);
const send = (user, id, clientId, text) => app.call('POST', `${root}/${id}/messages`, user, { text, clientId });
const assign = advisor => app.call('PUT', `/advisors/students/${fixture.sara._id}/advisor`, fixture.coord, { advisorId: advisor._id });

test('both participants share one conversation, with private alerts, typing and read receipts', async () => {
  const { sara, alice, bob, nour, coord } = fixture;
  assert.equal((await inbox()).status, 401);
  assert.equal((await inbox(nour)).status, 403);
  assert.equal((await inbox(coord)).status, 403);
  assert.deepEqual((await inbox(sara)).body, []);
  assert.equal((await open(sara)).status, 404);
  assert.equal((await assign(alice)).status, 200);

  const [student, advisor] = await Promise.all([open(sara), open(alice, sara._id)]);
  assert.equal(student.status, 200);
  assert.equal(advisor.status, 200);
  assert.equal(student.body.id, advisor.body.id);
  const id = student.body.id;
  assert.equal((await open(bob, sara._id)).status, 404);
  assert.equal((await history(bob, id)).status, 404);
  assert.equal((await send(bob, id, 'another-advisor-1', 'Outside assignment')).status, 404);
  assert.equal((await send(sara, id, 'empty-message-key', '  ')).status, 400);

  const controller = new AbortController();
  const response = await fetch(`${app.base}${root}/events`, {
    signal: controller.signal,
    headers: { Authorization: `Bearer ${jwt.sign({ id: alice._id }, process.env.JWT_SECRET)}` },
  });
  const reader = response.body.getReader();
  try {
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    const received = await reader.read();
    assert.match(Buffer.from(received.value).toString(), /connected/);
    assert.equal((await app.call('PUT', `${root}/${id}/typing`, sara, { typing: true })).status, 204);
    assert.match(Buffer.from((await reader.read()).value).toString(), /data: changed/);
    assert.equal((await history(alice, id)).body.typing, true);
    await ChatTyping.updateOne({ thread: id }, { expiresAt: new Date(0) });
    assert.equal((await history(alice, id)).body.typing, false);
  } finally {
    controller.abort();
  }

  const [first, retry] = await Promise.all([
    send(sara, id, 'stable-message-key-1', '  Please review my draft.  '),
    send(sara, id, 'stable-message-key-1', '  Please review my draft.  '),
  ]);
  assert.equal(first.status, 200);
  assert.equal(first.body._id, retry.body._id);
  assert.equal(first.body.text, 'Please review my draft.');
  assert.equal((await inbox(alice)).body[0].unread, 1);
  const alerts = (await app.call('GET', '/notifications', alice)).body.items.filter(item => item.category === 'Advising Chat');
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].actionLink, new RegExp(`chat=${id}$`));
  assert.ok(!alerts[0].message.includes(first.body.text));

  const reply = await send(alice, id, 'stable-message-key-2', 'I will review it today.');
  assert.equal(reply.status, 200);
  assert.deepEqual((await history(sara, id, '?after=1')).body.messages.map(message => message.sequence), [2]);
  assert.equal((await app.call('PATCH', `${root}/${id}/read`, alice, { through: 2 })).status, 200);
  assert.equal((await history(sara, id)).body.peerRead, 2);
  assert.equal((await inbox(alice)).body[0].unread, 0);
  assert.equal((await app.call('GET', '/notifications', alice)).body.items.find(item => item._id === alerts[0]._id).isRead, true);
});

test('reassignment preserves old participant history and starts fresh even when the original advisor returns', async () => {
  const { sara, alice, bob } = fixture;
  await assign(alice);
  const first = (await open(sara)).body.id;
  assert.equal((await send(alice, first, 'original-assignment-1', 'Original assignment')).status, 200);

  assert.equal((await assign(bob)).status, 200);
  const second = (await open(bob, sara._id)).body.id;
  assert.notEqual(first, second);
  assert.equal((await history(bob, first)).status, 404);
  assert.equal((await history(alice, second)).status, 404);
  assert.equal((await history(alice, first)).body.conversation.archived, true);
  assert.equal((await history(sara, first)).body.messages.length, 1);
  assert.equal((await send(alice, first, 'closed-assignment-1', 'Late reply')).status, 409);
  assert.equal((await send(sara, first, 'closed-assignment-2', 'Late reply')).status, 409);

  assert.equal((await assign(alice)).status, 200);
  const third = (await open(sara)).body.id;
  assert.notEqual(first, third);
  assert.equal((await history(sara, third)).body.messages.length, 0);
  assert.equal((await history(alice, first)).body.conversation.archived, true);
});
