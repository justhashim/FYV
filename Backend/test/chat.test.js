const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { randomUUID } = require('node:crypto');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const { createSessionWatcher } = require('../chat/sessions');
const { createStore } = require('../chat/store');
const { attachChat, createRateLimiter, validateMessage } = require('../chat/socket');

const message = (text = 'Hello') => ({ id: randomUUID(), text });
const request = (client, event, payload) => client.timeout(1000).emitWithAck(event, payload);

test('store orders messages, stamps them, deduplicates IDs, and pages in both directions', () => {
  const store = createStore();
  for (let i = 1; i <= 35; i++) {
    const input = { ...message(), senderId: 'alice' };
    const saved = store.append(input);
    assert.equal(saved.seq, i);
    assert.equal(typeof saved.timestamp, 'number');
    assert.equal(store.append(input), saved);
  }
  assert.deepEqual(store.since(32).map(({ seq }) => seq), [33, 34, 35]);
  assert.deepEqual(store.before(4, 2).map(({ seq }) => seq), [2, 3]);
  assert.deepEqual(store.before(3, 30).map(({ seq }) => seq), [1, 2]);
  assert.equal(store.before(36, 30).length, 30);
  assert.deepEqual(store.since(35), []);
  assert.deepEqual(store.before(1, 30), []);
});

test('validation rejects invalid IDs, empty messages and messages over 2,000 characters', () => {
  assert.equal(validateMessage(null), null);
  assert.equal(validateMessage({ id: 'invalid', text: 'hi' }), null);
  assert.equal(validateMessage(message(' \n ')), null);
  assert.equal(validateMessage(message('a'.repeat(2001))), null);
  assert.equal(validateMessage(message('a'.repeat(2000))).text.length, 2000);
  assert.equal(validateMessage(message(' hi ')).text, 'hi');
});

test('each limiter allows ten messages in a sliding five-second window', () => {
  let now = 100;
  const send = createRateLimiter(() => now);
  for (let i = 0; i < 10; i++) assert.equal(send(), true);
  now += 4999;
  assert.equal(send(), false);
  assert.equal(createRateLimiter(() => now)(), true);
  now += 1;
  assert.equal(send(), true);
});

test('session discovery checks both participant fields and does not reopen an older match', () => {
  const listeners = new Map();
  const db = {
    collection(name) {
      assert.equal(name, 'session');
      return {
        where(field, op, user) {
          assert.equal(op, '==');
          assert.equal(user, 'alice');
          return {
            onSnapshot(callback) {
              listeners.set(field, callback);
              return () => listeners.delete(field);
            },
          };
        },
      };
    },
  };
  const selected = [];
  const unwatch = createSessionWatcher(db)('alice', (id) => selected.push(id), assert.fail);
  const doc = (id, time, status, userId1, userId2) => ({
    id, data: () => ({ status, userId1, userId2, createdAt: { toMillis: () => time } }),
  });
  listeners.get('userId1')({ docs: [doc('older', 1, 1, 'alice', 'carol')] });
  assert.deepEqual(selected, []);
  listeners.get('userId2')({ docs: [doc('newer', 2, 1, 'bob', 'alice')] });
  listeners.get('userId2')({ docs: [doc('newer', 2, 3, 'bob', 'alice')] });
  assert.deepEqual(selected, ['newer', null]);
  unwatch();
  assert.equal(listeners.size, 0);
});

test('Socket.IO isolates rooms and relays acks, receipts and typing, then resyncs on reconnect', { timeout: 7000 }, async (t) => {
  const server = createServer();
  const io = new Server(server);
  const clients = [];
  t.after(async () => {
    clients.forEach((client) => client.disconnect());
    await io.close();
  });

  const sessions = new Map([['alice', 'pair'], ['bob', 'pair'], ['eve', 'other']]);
  attachChat(io, {
    identify: (token) => sessions.has(token) && token,
    watchSession: (userId, select) => {
      select(sessions.get(userId));
      return () => {};
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const open = async (token) => {
    const client = connect(`http://127.0.0.1:${server.address().port}`, {
      auth: { token }, autoConnect: false, forceNew: true,
      reconnectionDelay: 500, randomizationFactor: 0,
    });
    clients.push(client);
    const joined = once(client, 'chatSession');
    client.connect();
    const [session] = await joined;
    return { client, session };
  };
  const { client: alice } = await open('alice');
  const { client: bob, session } = await open('bob');
  const { client: eve } = await open('eve');

  const foreignEvents = [];
  eve.onAny((event) => foreignEvents.push(event));
  const roomId = 'pair';
  assert.deepEqual(await request(eve, 'chatSync', { roomId, seq: 0 }), { error: 'room' });
  assert.deepEqual(await request(eve, 'chatMessage', { roomId, ...message() }), { error: 'room' });
  assert.deepEqual(await request(alice, 'chatMessage', { roomId, ...message(' ') }), { error: 'validation' });

  const incoming = once(bob, 'chatMessage');
  const first = message();
  const ack = await request(alice, 'chatMessage', { roomId, ...first });
  assert.equal(ack.message.seq, 1);
  assert.deepEqual(await incoming, [{ roomId, message: ack.message }]);
  assert.deepEqual(await request(alice, 'chatMessage', { roomId, ...first }), ack);

  const delivered = once(alice, 'delivered');
  bob.emit('delivered', { roomId, seq: 1 });
  assert.deepEqual(await delivered, [{ roomId, delivered: 1, read: 0 }]);
  const read = once(alice, 'read');
  bob.emit('read', { roomId, seq: 1 });
  assert.deepEqual(await read, [{ roomId, delivered: 1, read: 1 }]);

  const typing = once(bob, 'typing');
  alice.emit('typing', { roomId });
  assert.deepEqual(await typing, [{ roomId }]);
  assert.deepEqual(await once(bob, 'stopTyping'), [{ roomId }]);

  const disconnected = once(bob, 'disconnect');
  const rejoined = once(bob, 'chatSession');
  bob.io.engine.close();
  await disconnected;
  const missed = await request(alice, 'chatMessage', { roomId, ...message('While away') });
  assert.equal(missed.message.seq, 2);
  assert.deepEqual(await rejoined, [session]);
  assert.deepEqual(await request(bob, 'chatSync', { roomId, epoch: session.epoch, seq: 1 }), {
    messages: [missed.message], receipts: [],
  });
  assert.deepEqual(await request(bob, 'chatHistory', { roomId, seq: 2 }), { messages: [ack.message] });
  assert.deepEqual(await request(eve, 'chatSync', { roomId: 'other' }), { messages: [], receipts: [] });
  assert.deepEqual(foreignEvents, []);
});
