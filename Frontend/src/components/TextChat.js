import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import io from 'socket.io-client';

const emptyReceipts = { delivered: 0, read: 0 };

export default function TextChat({ server, userId, token }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [roomId, setRoomId] = useState(null);
  const [connected, setConnected] = useState(false);
  const [ready, setReady] = useState(false);
  const [typing, setTyping] = useState(false);
  const [receipts, setReceipts] = useState(emptyReceipts);
  const [error, setError] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const actions = useRef(null);
  const list = useRef(null);
  const anchor = useRef(null);

  useEffect(() => {
    const socket = io(server, { auth: { token }, withCredentials: true, autoConnect: false });
    const outbox = new Map();
    let session;
    let syncedEpoch;
    let lastSeen = 0;
    let incomingSeq = 0;
    let deliveredSeq = 0;
    let readSeq = 0;
    let active = false;
    let generation = 0;
    let draining = false;
    let sendTimer;
    let syncTimer;
    let typingTimer;
    let typingDebounce;

    function merge(batch) {
      for (const message of batch) {
        lastSeen = Math.max(lastSeen, message.seq);
        if (message.senderId !== userId) incomingSeq = Math.max(incomingSeq, message.seq);
      }
      setMessages((previous) => {
        const merged = new Map(previous.map((item) => [item.id, item]));
        batch.forEach((item) => merged.set(item.id, item));
        return [...merged.values()].sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity));
      });
    }

    function acknowledge() {
      if (!active || !socket.connected) return;
      if (incomingSeq > deliveredSeq) {
        socket.emit('delivered', { roomId: session.id, seq: incomingSeq });
        deliveredSeq = incomingSeq;
      }
      if (incomingSeq > readSeq && document.visibilityState === 'visible' && document.hasFocus()) {
        socket.emit('read', { roomId: session.id, seq: incomingSeq });
        readSeq = incomingSeq;
      }
    }

    function updateReceipts(next) {
      setReceipts((previous) => ({
        delivered: Math.max(previous.delivered, next.delivered),
        read: Math.max(previous.read, next.read),
      }));
    }

    function drain() {
      if (!active || !socket.connected || draining || sendTimer || !outbox.size) return;
      const [id, text] = outbox.entries().next().value;
      const current = generation;
      draining = true;
      socket.timeout(5000).emit('chatMessage', { roomId: session.id, id, text }, (failure, result) => {
        if (current !== generation) return;
        draining = false;
        if (failure || result?.error === 'rateLimit') {
          sendTimer = setTimeout(() => {
            sendTimer = undefined;
            drain();
          }, failure ? 500 : 5000);
          return;
        }
        if (result.error === 'room') {
          active = false;
          setReady(false);
          return;
        }
        outbox.delete(id);
        if (result.message) {
          merge([result.message]);
        } else {
          setMessages((previous) => previous.map((item) => item.id === id ? { ...item, failed: true } : item));
        }
        drain();
      });
    }

    function stopTyping() {
      const wasTyping = typingTimer;
      clearTimeout(typingTimer);
      clearTimeout(typingDebounce);
      typingTimer = undefined;
      typingDebounce = undefined;
      if (wasTyping && active && socket.connected) socket.emit('stopTyping', { roomId: session.id });
    }

    function suspend() {
      generation++;
      active = false;
      draining = false;
      clearTimeout(sendTimer);
      clearTimeout(syncTimer);
      sendTimer = undefined;
      deliveredSeq = 0;
      readSeq = 0;
      stopTyping();
      setReady(false);
      setTyping(false);
      setLoadingHistory(false);
    }

    function sync(current) {
      socket.timeout(5000).emit('chatSync', {
        roomId: session.id, epoch: syncedEpoch, seq: lastSeen,
      }, (failure, result) => {
        if (current !== generation) return;
        if (failure || result.error) {
          syncTimer = setTimeout(() => sync(current), 1000);
          return;
        }
        syncedEpoch = session.epoch;
        merge(result.messages);
        result.receipts.forEach(updateReceipts);
        active = true;
        setReady(true);
        acknowledge();
        drain();
      });
    }

    socket.on('connect', () => {
      setConnected(true);
      setError('');
    });
    socket.on('connect_error', (failure) => {
      if (!socket.active) setError(failure.message);
    });
    socket.on('disconnect', () => {
      suspend();
      setConnected(false);
    });
    socket.on('chatError', setError);
    socket.on('chatSession', (next) => {
      suspend();
      if (session?.id !== next?.id) {
        outbox.clear();
        setDraft('');
      }
      if (session?.epoch !== next?.epoch) {
        syncedEpoch = undefined;
        lastSeen = 0;
        incomingSeq = 0;
        setReceipts(emptyReceipts);
        setMessages([...outbox].map(([id, text]) => ({ id, text, senderId: userId })));
      }
      session = next;
      setRoomId(next?.id ?? null);
      if (next) sync(generation);
    });
    socket.on('chatMessage', ({ roomId: id, message }) => {
      if (session?.id !== id) return;
      merge([message]);
      acknowledge();
    });
    for (const event of ['delivered', 'read']) {
      socket.on(event, (receipt) => {
        if (session?.id === receipt.roomId) updateReceipts(receipt);
      });
    }
    for (const event of ['typing', 'stopTyping']) {
      socket.on(event, ({ roomId: id }) => {
        if (session?.id === id) setTyping(event === 'typing');
      });
    }

    actions.current = {
      send(text) {
        if (!session) return false;
        const id = crypto.randomUUID();
        outbox.set(id, text);
        setMessages((previous) => [...previous, { id, text, senderId: userId }]);
        stopTyping();
        drain();
        return true;
      },
      type(text) {
        if (!text.trim()) {
          stopTyping();
          return;
        }
        if (!active || !socket.connected) return;
        if (!typingDebounce) {
          typingDebounce = setTimeout(() => {
            typingDebounce = undefined;
            socket.emit('typing', { roomId: session.id });
          }, 150);
        }
        clearTimeout(typingTimer);
        typingTimer = setTimeout(stopTyping, 3000);
      },
      earlier(seq) {
        if (!active || !socket.connected) return;
        const current = generation;
        setLoadingHistory(true);
        socket.timeout(5000).emit('chatHistory', { roomId: session.id, seq }, (failure, result) => {
          if (current !== generation) return;
          setLoadingHistory(false);
          if (failure || result.error) {
            setError('Could not load earlier messages. Try again.');
            return;
          }
          setError('');
          if (!result.messages.length) return;
          anchor.current = { height: list.current.scrollHeight, top: list.current.scrollTop };
          merge(result.messages);
        });
      },
    };

    document.addEventListener('visibilitychange', acknowledge);
    window.addEventListener('focus', acknowledge);
    socket.connect();
    return () => {
      actions.current = null;
      document.removeEventListener('visibilitychange', acknowledge);
      window.removeEventListener('focus', acknowledge);
      socket.removeAllListeners();
      suspend();
      socket.disconnect();
    };
  }, [server, token, userId]);

  useLayoutEffect(() => {
    const element = list.current;
    if (anchor.current) {
      element.scrollTop = anchor.current.top + element.scrollHeight - anchor.current.height;
      anchor.current = null;
    } else {
      element.scrollTop = element.scrollHeight;
    }
  }, [messages, typing]);

  const firstSeq = messages[0]?.seq;
  return (
    <aside className="text-chat" aria-label="Text chat">
      <h2>Text chat</h2>
      {error && <div className="text-chat-status" role="status">{error}</div>}
      {!connected && !error && <div className="text-chat-status" role="status">Reconnecting…</div>}
      <div className="text-chat-messages" ref={list} role="log" aria-label="Messages" tabIndex={0}>
        {firstSeq > 1 && (
          <button type="button" disabled={!ready || loadingHistory} onClick={() => actions.current?.earlier(firstSeq)}>
            {loadingHistory ? 'Loading…' : 'Load earlier messages'}
          </button>
        )}
        {messages.map((item) => {
          const own = item.senderId === userId;
          let status = 'Sending';
          if (item.failed) status = 'Failed to send';
          else if (item.seq <= receipts.read) status = 'Read';
          else if (item.seq <= receipts.delivered) status = 'Delivered';
          else if (item.seq) status = 'Sent';
          return (
            <div key={item.id} className={own ? 'text-chat-own' : 'text-chat-partner'}>
              <span className="text-chat-sender">{own ? 'You' : 'Partner'}</span>
              <div>{item.text}</div>
              {own && <small>{status}</small>}
            </div>
          );
        })}
      </div>
      {typing && <div className="text-chat-status" role="status">Typing…</div>}
      <form onSubmit={(event) => {
        event.preventDefault();
        if (draft.trim() && actions.current?.send(draft.trim())) setDraft('');
      }}>
        <input
          aria-label="Message"
          placeholder={roomId ? 'Write a message' : 'Waiting for a match…'}
          disabled={!roomId}
          maxLength={2000}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            actions.current?.type(event.target.value);
          }}
        />
        <button disabled={!roomId || !draft.trim()}>Send</button>
      </form>
    </aside>
  );
}
