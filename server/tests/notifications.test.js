import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Notification from '../models/Notification.js';
import { markAsRead, markAllAsRead, getNotificationsForUser } from '../services/notification.service.js';
const user = '000000000000000000000001';
const id = '000000000000000000000002';
afterEach(() => mock.restoreAll());
test('mark read requires notification ownership in the atomic selector', async () => {
  mock.method(Notification, 'findOneAndUpdate', async filter => {
    assert.deepEqual(filter, { _id: id, recipientId: user }); return { _id: id, isRead: true };
  });
  assert.equal((await markAsRead(id, user)).isRead, true);
});
test('foreign or missing notification returns 404', async () => {
  mock.method(Notification, 'findOneAndUpdate', async () => null);
  await assert.rejects(markAsRead(id, user), { status: 404 });
});
test('malformed notification id returns 400 without querying', async () => {
  await assert.rejects(markAsRead('invalid', user), { status: 400 });
});
test('mark all read is scoped to the current user and unread records', async () => {
  mock.method(Notification, 'updateMany', async filter => { assert.deepEqual(filter, { recipientId: user, isRead: false }); });
  await markAllAsRead(user);
});
test('notification pagination rejects invalid bounds', async () => {
  for (const query of [{page:0}, {page:'abc'}, {limit:101}, {limit:1.5}]) {
    await assert.rejects(getNotificationsForUser(user, query), { status:400 });
  }
});
test('notification pages select public fields and report total unread count', async () => {
  mock.method(Notification, 'find', filter => {
    assert.deepEqual(filter, { recipientId: user });
    return { select(fields) { assert.equal(fields, 'title message category actionLink isRead createdAt'); return this; },
      sort() { return this; }, skip(n) { assert.equal(n,20); return this; }, limit(n) { assert.equal(n,20); return this; }, async lean() { return []; } };
  });
  mock.method(Notification, 'countDocuments', async filter => filter.isRead === false ? 3 : 25);
  const result = await getNotificationsForUser(user, {page:2});
  assert.equal(result.total,25); assert.equal(result.unreadCount,3); assert.equal(result.page,2);
});
test('unread filter applies before pagination and remains recipient scoped', async () => {
  mock.method(Notification, 'find', filter => {
    assert.deepEqual(filter, { recipientId: user, isRead: false });
    return { select() { return this; }, sort() { return this; }, skip(n) { assert.equal(n, 0); return this; }, limit() { return this; }, async lean() { return [{ isRead: false }]; } };
  });
  mock.method(Notification, 'countDocuments', async filter => {
    assert.deepEqual(filter, { recipientId: user, isRead: false }); return 1;
  });
  const result = await getNotificationsForUser(user, { unread: 'true' });
  assert.equal(result.total, 1); assert.equal(result.items.length, 1);
});
test('notification filter rejects malformed values', async () => {
  for (const unread of ['yes', '1', {}]) await assert.rejects(getNotificationsForUser(user, { unread }), { status: 400 });
});
