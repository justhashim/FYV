import { act } from 'react';
import { createRoot } from 'react-dom/client';
import io from 'socket.io-client';
import TextChat from './TextChat';

jest.mock('socket.io-client');

test('queues a message offline, resyncs and retries it, and updates delivery and read status', () => {
  const handlers = new Map();
  const requests = [];
  const socket = {
    connected: false,
    on: (event, callback) => handlers.set(event, callback),
    connect: jest.fn(),
    disconnect: jest.fn(),
    removeAllListeners: () => handlers.clear(),
    emit: jest.fn(),
    timeout: () => ({
      emit: (event, data, callback) => requests.push({ event, data, callback }),
    }),
  };
  io.mockReturnValue(socket);
  const trigger = (event, payload) => handlers.get(event)(payload);
  const session = { id: 'match', epoch: 'epoch' };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const uuid = '283b2a02-1bf2-4fa5-af1a-89d30c3645ef';
  const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID: () => uuid } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    act(() => root.render(<TextChat server="http://localhost" userId="alice" token="token" />));
    act(() => {
      socket.connected = true;
      trigger('connect');
      trigger('chatSession', session);
      requests.shift().callback(null, { messages: [], receipts: [] });
      socket.connected = false;
      trigger('disconnect');
    });
    expect(container.textContent).toContain('Reconnecting…');

    const input = container.querySelector('input');
    const change = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    act(() => {
      change.call(input, 'Queued offline');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(container.querySelector('.text-chat-own .message-bubble').textContent).toBe('Queued offline');
    expect(container.querySelector('.text-chat-own .message-status').textContent).toBe('Sending…');
    expect(requests).toHaveLength(0);

    act(() => {
      socket.connected = true;
      trigger('connect');
      trigger('chatSession', session);
    });
    const sync = requests.shift();
    expect(sync.data).toEqual({ roomId: 'match', epoch: 'epoch', seq: 0 });
    act(() => sync.callback(null, {
      messages: [{ id: 'missed', text: 'While you were away', senderId: 'bob', seq: 2 }],
      receipts: [],
    }));
    expect(socket.emit).toHaveBeenCalledWith('delivered', { roomId: 'match', seq: 2 });
    expect(socket.emit).not.toHaveBeenCalledWith('read', expect.anything());
    const focus = jest.spyOn(document, 'hasFocus').mockReturnValue(true);
    try {
      act(() => window.dispatchEvent(new Event('focus')));
      expect(socket.emit).toHaveBeenCalledWith('read', { roomId: 'match', seq: 2 });
    } finally {
      focus.mockRestore();
    }

    const retry = requests.shift();
    expect(retry.event).toBe('chatMessage');
    expect(retry.data).toEqual({ roomId: 'match', id: uuid, text: 'Queued offline' });
    const saved = { id: uuid, text: 'Queued offline', senderId: 'alice', seq: 3 };
    act(() => {
      retry.callback(null, { message: saved });
      trigger('chatMessage', { roomId: 'match', message: saved });
    });
    expect(container.querySelectorAll('.text-chat-own')).toHaveLength(1);
    expect(container.querySelector('.text-chat-own .message-bubble').textContent).toBe('Queued offline');
    expect(container.querySelector('.text-chat-own .message-status').textContent).toBe('Sent');
    act(() => trigger('delivered', { roomId: 'match', delivered: 3, read: 0 }));
    expect(container.querySelector('.text-chat-own .message-bubble').textContent).toBe('Queued offline');
    expect(container.querySelector('.text-chat-own .message-status').textContent).toBe('Delivered');
    act(() => trigger('read', { roomId: 'match', delivered: 3, read: 3 }));
    expect(container.querySelector('.text-chat-own .message-bubble').textContent).toBe('Queued offline');
    expect(container.querySelector('.text-chat-own .message-status').textContent).toBe('Seen');
    expect(container.textContent.indexOf('While you were away')).toBeLessThan(container.textContent.indexOf('Queued offline'));

    const earlier = container.querySelector('.history-button');
    act(() => earlier.click());
    const page = requests.shift();
    expect(page.event).toBe('chatHistory');
    expect(page.data).toEqual({ roomId: 'match', seq: 2 });
    act(() => page.callback(null, { messages: [{ id: 'earlier', text: 'Earlier', senderId: 'bob', seq: 1 }] }));
    expect(container.textContent.indexOf('Earlier')).toBeLessThan(container.textContent.indexOf('While you were away'));
    expect(container.querySelector('.history-button')).toBeNull();
  } finally {
    act(() => root.unmount());
    container.remove();
    if (originalCrypto) Object.defineProperty(globalThis, 'crypto', originalCrypto);
    else delete globalThis.crypto;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
