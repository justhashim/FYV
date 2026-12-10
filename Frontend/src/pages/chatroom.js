import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Peer from 'peerjs';
import axios from 'axios';
import TextChat from '../components/TextChat';
import Icon from '../components/Icon';
import { LobbyView } from './lobby';
import '../styles/chatroom.css';

const mobileQuery = '(max-width: 959px)';

function Control({ icon, label, off, className = '', children, ...props }) {
  return (
    <button type="button" className={`call-control ${className}`} aria-label={label} title={label} {...props}>
      <Icon name={icon} off={off} />
      <span className="call-control-label">{label}</span>
      {children}
    </button>
  );
}

export default function Chatroom() {
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [matched, setMatched] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [hasPreview, setHasPreview] = useState(false);
  const [compactStatus, setCompactStatus] = useState(false);
  const [mobile, setMobile] = useState(() => window.matchMedia(mobileQuery).matches);
  const [chatOpen, setChatOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [busy, setBusy] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');

  const cancelRetry = useRef(false);
  const pendingRequest = useRef();
  const peerInstance = useRef();
  const activeCall = useRef();
  const mediaRequest = useRef();
  const localVideoRef = useRef();
  const remoteVideoRef = useRef();
  const controlsState = useRef({ video: true, audio: true });
  const stage = useRef();
  const chatButton = useRef();
  const closeChatButton = useRef();
  const reportButton = useRef();
  const reportDialog = useRef();

  const userId = localStorage.getItem('userId');
  const server = process.env.REACT_APP_API_URL;
  const navigate = useNavigate();
  const sheetOpen = mobile && chatOpen;

  function toggleMedia(kind) {
    const enabled = !controlsState.current[kind];
    controlsState.current[kind] = enabled;
    localVideoRef.current.srcObject?.getTracks().forEach((track) => {
      if (track.kind === kind) track.enabled = enabled;
    });
    if (kind === 'video') {
      setVideoEnabled(enabled);
      setAnnouncement(enabled ? 'Camera on' : 'Camera off');
    } else {
      setMicEnabled(enabled);
      setAnnouncement(enabled ? 'Microphone on' : 'Microphone muted');
    }
  }

  async function leaveRoom() {
    cancelRetry.current = true;
    setBusy('leaving');
    setError('');
    localVideoRef.current.srcObject?.getTracks().forEach((track) => track.stop());
    localVideoRef.current.srcObject = null;
    setHasPreview(false);
    activeCall.current?.close();
    setRemoteStream(null);
    try {
      await pendingRequest.current?.catch(() => {});
      await axios.post(`${server}/api/peer/leaveroom`, { userId, peerId: peerInstance.current?.id });
      navigate('/lobby');
    } catch {
      setError('Could not leave. Try again.');
      setBusy('');
    }
  }

  async function reportUser() {
    setReporting(true);
    setReportError('');
    try {
      await axios.post(`${server}/api/auth/report`, { userId: reportTarget });
      reportDialog.current.close();
      setReportSent(true);
    } catch {
      setReportError('Could not submit the report. Try again.');
    } finally {
      setReporting(false);
    }
  }

  async function startNextCall() {
    setBusy('next');
    setError('');
    try {
      await axios.post(`${server}/api/peer/nextCall`, { userId });
      const previous = activeCall.current;
      activeCall.current = undefined;
      previous?.close();
      setRemoteStream(null);
      setReportTarget(null);
      setReportSent(false);
      setUnread(0);
      await matchAgain.current();
    } catch {
      setError('Could not find the next person. Try again.');
    } finally {
      setBusy('');
    }
  }

  const matchAgain = useRef();
  useEffect(() => {
    let mounted = true;
    cancelRetry.current = false;
    const peer = new Peer(undefined, {
      host: '0.peerjs.com',
      port: 443,
      path: '/',
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun.services.mozilla.com' },
        { urls: 'stun:openrelay.metered.ca:80' },
        { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
      ],
    });
    peerInstance.current = peer;
    const localVideo = localVideoRef.current;

    function localMedia() {
      if (!mediaRequest.current) {
        mediaRequest.current = Promise.resolve().then(() =>
          navigator.mediaDevices.getUserMedia({ video: true, audio: true })
        ).then((stream) => {
          if (!mounted || cancelRetry.current) {
            stream.getTracks().forEach((track) => track.stop());
            return null;
          }
          stream.getTracks().forEach((track) => {
            track.enabled = controlsState.current[track.kind];
          });
          localVideo.srcObject = stream;
          setHasPreview(true);
          return stream;
        }).catch(() => {
          mediaRequest.current = undefined;
          if (mounted) setError('Could not access your camera or microphone.');
          return null;
        });
      }
      return mediaRequest.current;
    }

    function watchCall(call) {
      activeCall.current = call;
      call.on('stream', (stream) => {
        if (mounted && !cancelRetry.current && activeCall.current === call) {
          setMatched(true);
          setRemoteStream(stream);
        }
      });
      call.on('close', () => {
        if (mounted && activeCall.current === call) setRemoteStream(null);
      });
    }

    async function startCall() {
      while (mounted && !cancelRetry.current) {
        pendingRequest.current = axios.post(`${server}/api/peer/matchmake`, { userId });
        const { data } = await pendingRequest.current;
        if (!mounted || cancelRetry.current) return;
        if (!data.remoteId) {
          await new Promise((resolve) => setTimeout(resolve, 5000));
          continue;
        }
        setMatched(true);
        setReportTarget(data.userId);
        const stream = await localMedia();
        if (stream && mounted && !cancelRetry.current) watchCall(peer.call(data.remoteId, stream));
        return;
      }
    }

    matchAgain.current = startCall;
    peer.on('open', async (id) => {
      if (cancelRetry.current) return;
      try {
        pendingRequest.current = axios.post(`${server}/api/peer/joinRoom`, { userId, peerId: id });
        await pendingRequest.current;
        await startCall();
      } catch {
        if (mounted && !cancelRetry.current) setError('Could not start searching. Try again.');
      }
    });
    peer.on('call', async (call) => {
      const stream = await localMedia();
      if (!stream || !mounted || cancelRetry.current) return;
      watchCall(call);
      call.answer(stream);
    });
    peer.on('error', () => {
      if (mounted && !cancelRetry.current) setError('Could not connect to video. Try again.');
    });
    localMedia();
    return () => {
      mounted = false;
      activeCall.current?.close();
      peer.destroy();
      localVideo.srcObject?.getTracks().forEach((track) => track.stop());
      localVideo.srcObject = null;
      mediaRequest.current = undefined;
    };
  }, [server, userId]);

  useLayoutEffect(() => {
    remoteVideoRef.current.srcObject = remoteStream;
    setCompactStatus(false);
    if (!remoteStream) return;
    const timer = setTimeout(() => setCompactStatus(true), 3000);
    return () => clearTimeout(timer);
  }, [remoteStream]);

  useEffect(() => {
    const query = window.matchMedia(mobileQuery);
    const update = () => {
      setMobile(query.matches);
      setChatOpen(false);
      setUnread(0);
    };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (matched) stage.current.focus();
  }, [matched]);

  useEffect(() => {
    if (sheetOpen) closeChatButton.current.focus();
  }, [sheetOpen]);

  function closeChat() {
    setChatOpen(false);
    requestAnimationFrame(() => chatButton.current?.focus());
  }

  function handleSheetKeys(event) {
    if (!sheetOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeChat();
    }
    if (event.key !== 'Tab') return;
    const items = event.currentTarget.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex="0"]');
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <>
      {!matched && <LobbyView searching busy={Boolean(busy)} onAction={leaveRoom} error={error} />}
      <main className="call dark" hidden={!matched} aria-label="Video call">
        <div className="call-stage" ref={stage} tabIndex={-1} aria-label="Video stage" inert={sheetOpen}>
          {!remoteStream && <p className="video-placeholder"><Icon name="camera" />Waiting for video…</p>}
          <video className="remote-video" ref={remoteVideoRef} autoPlay playsInline hidden={!remoteStream} />
          {remoteStream && (
            <>
              <svg className="match-ring" aria-hidden="true">
                <rect x="2" y="2" rx="18" pathLength="100" />
              </svg>
              <span className={`connected-pill${compactStatus ? ' compact' : ''}`}>
                <span className="online-dot" /><span className={compactStatus ? 'sr-only' : ''}>Connected</span>
              </span>
            </>
          )}
          <div className="self-view">
            <video ref={localVideoRef} autoPlay muted playsInline hidden={!videoEnabled || !hasPreview} />
            {(!videoEnabled || !hasPreview) && <Icon name="camera" off />}
            <span>You</span>
          </div>
          {error && <p className="call-error stage-notice" role="alert">{error}</p>}
          {!error && reportSent && <p className="stage-notice" role="status">Report submitted.</p>}
          <div className="call-controls" role="group" aria-label="Call controls">
            <Control icon="mic" label={micEnabled ? 'Mute mic' : 'Unmute mic'} off={!micEnabled}
              onClick={() => toggleMedia('audio')} />
            <Control icon="camera" label={videoEnabled ? 'Turn camera off' : 'Turn camera on'} off={!videoEnabled}
              onClick={() => toggleMedia('video')} />
            <Control icon="next" className="next-control" label="Next person" disabled={Boolean(busy)} onClick={startNextCall} />
            <Control icon="chat" className="chat-control" label={unread ? `Open chat, ${unread} unread` : 'Open chat'}
              ref={chatButton} aria-controls="call-chat" aria-expanded={sheetOpen}
              onClick={() => { setChatOpen(true); setUnread(0); }}>
              {unread > 0 && <span className="unread-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
            </Control>
            <Control icon="report" className="report-control" label="Report" disabled={!reportTarget || Boolean(busy)} ref={reportButton}
              onClick={() => { setReportError(''); reportDialog.current.showModal(); }} />
            <Control icon="leave" className="leave-control" label="Leave call" disabled={Boolean(busy)} onClick={leaveRoom} />
          </div>
        </div>
        {sheetOpen && <div className="chat-scrim" aria-hidden="true" onClick={closeChat} />}
        <div id="call-chat" className="call-chat" hidden={mobile && !sheetOpen}
          role={sheetOpen ? 'dialog' : undefined} aria-modal={sheetOpen || undefined}
          aria-label={sheetOpen ? 'Text chat' : undefined}
          onKeyDown={handleSheetKeys}>
          {matched && <TextChat server={server} userId={userId} token={localStorage.getItem('token')}
            visible={!mobile || sheetOpen}
            onIncoming={() => { if (mobile && !sheetOpen) setUnread((count) => count + 1); }}
            headerAction={mobile && <Control icon="close" className="close-chat" label="Close chat"
              ref={closeChatButton} onClick={closeChat} />} />}
        </div>
        <dialog ref={reportDialog} className="report-dialog dark" aria-labelledby="report-title" aria-describedby="report-detail"
          onClose={() => reportButton.current?.focus()}>
          <h2 id="report-title">Report this person?</h2>
          <p id="report-detail">FYV records your report. Starting with the fifth report, FYV records a 15-minute ban on their account.</p>
          {reportError && <p className="call-error" role="alert">{reportError}</p>}
          <div className="actions">
            <button className="button secondary" autoFocus onClick={() => reportDialog.current.close()}>Cancel</button>
            <button className="button leave-control" disabled={reporting} onClick={reportUser}>{reporting ? 'Reporting…' : 'Report'}</button>
          </div>
        </dialog>
        <div className="sr-only" role="status">{remoteStream ? 'Connected. ' : ''}{announcement}</div>
      </main>
    </>
  );
}
