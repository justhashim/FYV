const { createStore } = require('./store');

const PAGE_SIZE = 30;
const EMPTY_ROOM_TTL = 10 * 60_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validSeq = (seq) => Number.isSafeInteger(seq) && seq >= 0;

function validateMessage(input) {
  if (typeof input?.id !== 'string' || !uuid.test(input.id) ||
      typeof input.text !== 'string' || input.text.length > 2000) return null;
  const text = input.text.trim();
  return text ? { id: input.id, text } : null;
}

function createRateLimiter(now = Date.now) {
  const sends = [];
  return () => {
    const time = now();
    while (sends.length && time - sends[0] >= 5000) sends.shift();
    if (sends.length >= 10) return false;
    sends.push(time);
    return true;
  };
}

function attachChat(io, { identify, watchSession }) {
  const rooms = new Map();

  io.use((socket, next) => {
    try {
      const userId = identify(socket.handshake.auth.token);
      if (!userId) throw new Error();
      socket.data.userId = userId;
      next();
    } catch {
      next(new Error('Sign in to use chat'));
    }
  });

  io.on('connection', (socket) => {
    const { userId } = socket.data;
    const allowSend = createRateLimiter();
    let room;
    let typingTimer;

    const relay = (event, payload) => {
      socket.to(room.channel).except(room.userChannel(userId)).emit(event, payload);
    };
    const stopTyping = () => {
      if (!typingTimer) return;
      clearTimeout(typingTimer);
      typingTimer = undefined;
      relay('stopTyping', { roomId: room.id });
    };
    const leave = () => {
      if (!room) return;
      stopTyping();
      const previous = room;
      room = undefined;
      socket.leave(previous.channel);
      socket.leave(previous.userChannel(userId));
      previous.members.delete(socket.id);
      if (previous.members.size === 0) {
        previous.expiry = setTimeout(() => rooms.delete(previous.id), EMPTY_ROOM_TTL);
        previous.expiry.unref();
      }
    };

    function selectSession(id) {
      if (!socket.connected || room?.id === id) return;
      leave();
      if (!id) {
        socket.emit('chatSession', null);
        return;
      }
      room = rooms.get(id);
      if (!room) {
        room = {
          id,
          channel: `chat:session:${id}`,
          userChannel: (memberId) => `chat:session:${id}:user:${memberId}`,
          store: createStore(),
          members: new Set(),
        };
        rooms.set(id, room);
      }
      clearTimeout(room.expiry);
      room.members.add(socket.id);
      socket.join([room.channel, room.userChannel(userId)]);
      socket.emit('chatSession', { id, epoch: room.store.epoch });
    }

    function request(event, handle) {
      socket.on(event, (input, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        if (!room || input?.roomId !== room.id) {
          reply({ error: 'room' });
          return;
        }
        handle(input, reply);
      });
    }

    request('chatSync', ({ epoch, seq }, reply) => {
      const { store } = room;
      const messages = epoch === store.epoch && validSeq(seq)
        ? store.since(seq)
        : store.before(store.latest + 1, PAGE_SIZE);
      reply({ messages, receipts: store.receiptsFor(userId) });
    });
    request('chatHistory', ({ seq }, reply) => {
      reply({ messages: validSeq(seq) && seq > 0 ? room.store.before(seq, PAGE_SIZE) : [] });
    });
    request('chatMessage', (input, reply) => {
      const message = validateMessage(input);
      if (!message) return reply({ error: 'validation' });
      const existing = room.store.find(message.id);
      if (existing) {
        return reply(existing.senderId === userId ? { message: existing } : { error: 'validation' });
      }
      if (!allowSend()) return reply({ error: 'rateLimit' });

      const saved = room.store.append({ ...message, senderId: userId });
      reply({ message: saved });
      socket.to(room.channel).emit('chatMessage', { roomId: room.id, message: saved });
    });
    for (const event of ['delivered', 'read']) {
      request(event, ({ seq }) => {
        if (!validSeq(seq)) return;
        const receipt = room.store.acknowledge(userId, event, seq);
        if (receipt) relay(event, { roomId: room.id, ...receipt });
      });
    }
    request('typing', () => {
      if (!typingTimer) relay('typing', { roomId: room.id });
      clearTimeout(typingTimer);
      typingTimer = setTimeout(stopTyping, 3000);
    });
    request('stopTyping', stopTyping);

    const unwatch = watchSession(userId, selectSession, () => {
      leave();
      socket.emit('chatSession', null);
      socket.emit('chatError', 'Could not load the chat session');
    });
    socket.on('disconnect', () => {
      unwatch();
      leave();
    });
  });
}

module.exports = { attachChat, createRateLimiter, validateMessage };
