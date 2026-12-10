const { randomUUID } = require('node:crypto');

function createStore() {
  const messages = [];
  const byId = new Map();
  const readers = new Map();

  return {
    epoch: randomUUID(),
    get latest() {
      return messages.length;
    },
    find(id) {
      return byId.get(id);
    },
    append({ id, text, senderId }) {
      const existing = byId.get(id);
      if (existing) return existing;
      const message = { id, text, senderId, seq: messages.length + 1, timestamp: Date.now() };
      messages.push(message);
      byId.set(id, message);
      return message;
    },
    since(seq) {
      return messages.slice(seq);
    },
    before(seq, limit) {
      const end = Math.min(seq - 1, messages.length);
      return messages.slice(Math.max(0, end - limit), end);
    },
    receiptsFor(userId) {
      return [...readers.entries()]
        .filter(([readerId]) => readerId !== userId)
        .map(([, receipt]) => receipt);
    },
    acknowledge(userId, type, seq) {
      const message = messages[seq - 1];
      if (!message || message.senderId === userId) return;
      const receipt = readers.get(userId) || { delivered: 0, read: 0 };
      if (seq <= receipt[type]) return;
      receipt[type] = seq;
      receipt.delivered = Math.max(receipt.delivered, receipt.read);
      readers.set(userId, receipt);
      return receipt;
    },
  };
}

module.exports = { createStore };
