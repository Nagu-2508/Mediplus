import React, { useEffect, useRef, useState } from 'react';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  PhoneIncoming,
  Volume2,
  VolumeX,
  ScreenShare,
  ScreenShareOff,
  SwitchCamera,
  Maximize2,
  Minimize2,
  ShieldCheck,
  User,
  Stethoscope,
  X,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';

function buildIceConfig() {
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  // Optional TURN relay server for strict mobile 4G/5G carrier NATs
  const turnUrl = (import.meta.env.VITE_TURN_URL || '').trim();
  if (turnUrl) {
    iceServers.push({
      urls: turnUrl.split(',').map((u) => u.trim()).filter(Boolean),
      username: import.meta.env.VITE_TURN_USERNAME || undefined,
      credential: import.meta.env.VITE_TURN_CREDENTIAL || undefined,
    });
  }

  return { iceServers, iceCandidatePoolSize: 4 };
}

export default function VideoCallModal({
  socket,
  requestId,
  role,
  peerName,
  callState,
  onAccept,
  onReject,
  onHangup,
}) {
  const modalRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const screenStreamRef = useRef(null);

  // Signaling race-condition guards
  const pendingCandidatesRef = useRef([]);
  const pendingOfferRef = useRef(null);
  const peerReadyRef = useRef(false);
  const selfReadyRef = useRef(false);
  const makingOfferRef = useRef(false);
  const hasSentInitialOfferRef = useRef(false);

  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [facingMode, setFacingMode] = useState('user');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hasRealCamera, setHasRealCamera] = useState(false);
  const [hasRealMic, setHasRealMic] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [connStatus, setConnStatus] = useState('connecting'); // 'connecting' | 'connected' | 'reconnecting' | 'failed'
  const [elapsed, setElapsed] = useState(0);
  const [statusNote, setStatusNote] = useState('');

  // Helper: safely attach and play a MediaStream on a <video> tag
  function attachVideo(el, stream, muted = false) {
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.muted = muted;
    if (stream) {
      const p = el.play?.();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // Autoplay might be deferred until user interaction
        });
      }
    }
  }

  function flashNote(msg, ms = 2500) {
    setStatusNote(msg);
    setTimeout(() => setStatusNote(''), ms);
  }

  // Reset UI controls cleanly whenever call returns to idle
  useEffect(() => {
    if (callState === 'idle') {
      setCamEnabled(true);
      setMicEnabled(true);
      setSpeakerMuted(false);
      setIsScreenSharing(false);
      setIsMinimized(false);
      setHasRealCamera(false);
      setHasRealMic(false);
      setHasRemoteVideo(false);
      setConnStatus('connecting');
      setElapsed(0);
      setStatusNote('');
      pendingCandidatesRef.current = [];
      pendingOfferRef.current = null;
      peerReadyRef.current = false;
      selfReadyRef.current = false;
      hasSentInitialOfferRef.current = false;
    }
  }, [callState]);

  // Call duration timer (starts once callState === 'connected')
  useEffect(() => {
    if (callState !== 'connected') {
      setElapsed(0);
      return;
    }
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [callState]);

  // Keep <video> refs synced whenever UI layout toggles (minimize, camera toggle, speaker mute)
  useEffect(() => {
    if (isScreenSharing && screenStreamRef.current) {
      attachVideo(localVideoRef.current, screenStreamRef.current, true);
    } else if (localStreamRef.current) {
      attachVideo(localVideoRef.current, localStreamRef.current, true);
    }
    if (remoteStreamRef.current) {
      attachVideo(remoteVideoRef.current, remoteStreamRef.current, speakerMuted);
    }
  }, [isMinimized, isScreenSharing, speakerMuted, camEnabled, hasRealCamera, hasRemoteVideo]);

  // Capture local media with graceful fallback: video+audio -> audio-only -> video-only -> none
  async function acquireLocalStream() {
    if (!navigator.mediaDevices?.getUserMedia) {
      return { stream: null, video: false, audio: false, notice: 'Camera/mic unavailable in this browser' };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      return { stream, video: true, audio: true, notice: '' };
    } catch (err) {
      // Fallback 1: Audio only (e.g., no webcam or camera busy in another tab)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        return {
          stream,
          video: false,
          audio: true,
          notice: 'Audio-only mode (camera unavailable)',
        };
      } catch {
        // Fallback 2: Video only (mic blocked/unavailable)
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user' },
          });
          return {
            stream,
            video: true,
            audio: false,
            notice: 'Video-only mode (mic unavailable)',
          };
        } catch {
          return {
            stream: null,
            video: false,
            audio: false,
            notice:
              err?.name === 'NotAllowedError'
                ? 'Camera/mic permission blocked — allow in browser address bar'
                : 'No camera/mic detected — viewing only',
          };
        }
      }
    }
  }

  // Rock-solid WebRTC handshake with buffered offers & ICE candidates
  useEffect(() => {
    if (callState !== 'connected' || !socket || !requestId) return;

    let active = true;
    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;
    pendingCandidatesRef.current = [];
    pendingOfferRef.current = null;
    peerReadyRef.current = false;
    selfReadyRef.current = false;
    hasSentInitialOfferRef.current = false;

    const pc = new RTCPeerConnection(buildIceConfig());
    pcRef.current = pc;

    async function flushIceCandidates() {
      if (!pc.remoteDescription || !pc.remoteDescription.type) return;
      while (pendingCandidatesRef.current.length > 0) {
        const cand = pendingCandidatesRef.current.shift();
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // ignore stale candidate
        }
      }
    }

    async function sendOffer(iceRestart = false) {
      if (!active || role !== 'doctor' || makingOfferRef.current) return;
      if (!pcRef.current || pcRef.current.signalingState !== 'stable') return;
      makingOfferRef.current = true;
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
          iceRestart,
        });
        if (!active) return;
        await pc.setLocalDescription(offer);
        socket.emit('call:offer', { requestId, offer: pc.localDescription });
        hasSentInitialOfferRef.current = true;
      } catch (err) {
        console.warn('[WebRTC] offer error:', err);
      } finally {
        makingOfferRef.current = false;
      }
    }

    async function processOffer(offer) {
      if (!active || !pcRef.current) return;
      try {
        // Avoid glare if already processing
        if (pc.signalingState !== 'stable') {
          await Promise.all([
            pc.setLocalDescription({ type: 'rollback' }),
            pc.setRemoteDescription(new RTCSessionDescription(offer)),
          ]);
        } else {
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
        }
        await flushIceCandidates();
        const answer = await pc.createAnswer();
        if (!active) return;
        await pc.setLocalDescription(answer);
        socket.emit('call:answer', { requestId, answer: pc.localDescription });
      } catch (err) {
        console.warn('[WebRTC] answer error:', err);
      }
    }

    // Track remote audio & video cleanly into one persistent MediaStream
    pc.ontrack = (event) => {
      if (!active) return;
      if (event.streams && event.streams[0]) {
        event.streams[0].getTracks().forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
      } else if (event.track) {
        if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
          remoteStream.addTrack(event.track);
        }
      }
      attachVideo(remoteVideoRef.current, remoteStream, speakerMuted);
      if (remoteStream.getVideoTracks().length > 0) {
        setHasRemoteVideo(true);
      }
      // Also update when a video track unmutes/ends
      event.track.onunmute = () => {
        if (!active) return;
        attachVideo(remoteVideoRef.current, remoteStream, speakerMuted);
        if (event.track.kind === 'video') setHasRemoteVideo(true);
      };
      event.track.onended = () => {
        if (!active) return;
        if (remoteStream.getVideoTracks().every((t) => t.readyState === 'ended')) {
          setHasRemoteVideo(false);
        }
      };
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('call:ice', { requestId, candidate: event.candidate });
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (!active) return;
      const st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        setConnStatus('connected');
      } else if (st === 'disconnected') {
        setConnStatus('reconnecting');
      } else if (st === 'failed') {
        setConnStatus('failed');
      } else if (st === 'checking' || st === 'new') {
        setConnStatus('connecting');
      }
    };

    const handlePeerReady = ({ fromRole }) => {
      if (!active || fromRole === role) return;
      peerReadyRef.current = true;
      // Doctor sends the initial offer ONLY once both peers have added their tracks!
      if (role === 'doctor' && selfReadyRef.current) {
        sendOffer(false);
      }
    };

    const handleOffer = async ({ offer }) => {
      if (!active || !offer) return;
      if (!selfReadyRef.current) {
        // Buffer offer until local tracks are attached so our answer includes our camera/mic!
        pendingOfferRef.current = offer;
        return;
      }
      await processOffer(offer);
    };

    const handleAnswer = async ({ answer }) => {
      if (!active || !answer || !pcRef.current) return;
      try {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
          await flushIceCandidates();
        }
      } catch (err) {
        console.warn('[WebRTC] setRemoteDescription(answer) error:', err);
      }
    };

    const handleIce = async ({ candidate }) => {
      if (!active || !candidate) return;
      if (!pc.remoteDescription || !pc.remoteDescription.type) {
        // Buffer ICE candidates until remoteDescription is set
        pendingCandidatesRef.current.push(candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale candidate
      }
    };

    socket.on('call:ready', handlePeerReady);
    socket.on('call:offer', handleOffer);
    socket.on('call:answer', handleAnswer);
    socket.on('call:ice', handleIce);

    // Initialize local media, attach tracks (or recvonly transceivers), then announce ready
    (async () => {
      const { stream, video, audio, notice } = await acquireLocalStream();
      if (!active) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      setHasRealCamera(video);
      setHasRealMic(audio);
      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
        attachVideo(localVideoRef.current, stream, true);
      }
      // Guarantee we can ALWAYS receive remote video/audio even if this device lacks a camera/mic
      if (!audio) {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }
      if (!video) {
        pc.addTransceiver('video', { direction: 'recvonly' });
      }
      if (notice) flashNote(notice, 4000);

      selfReadyRef.current = true;
      socket.emit('call:ready', { requestId });

      // Process any offer that arrived early while we were requesting permissions
      if (pendingOfferRef.current) {
        const queued = pendingOfferRef.current;
        pendingOfferRef.current = null;
        await processOffer(queued);
      } else if (role === 'doctor' && peerReadyRef.current && !hasSentInitialOfferRef.current) {
        await sendOffer(false);
      } else if (role === 'doctor') {
        // Safety fallback: if patient already answered before listener attached, retry ready/offer shortly
        setTimeout(() => {
          if (active && role === 'doctor' && !hasSentInitialOfferRef.current && pcRef.current) {
            socket.emit('call:ready', { requestId });
            sendOffer(false);
          }
        }, 1200);
      }
    })();

    return () => {
      active = false;
      socket.off('call:ready', handlePeerReady);
      socket.off('call:offer', handleOffer);
      socket.off('call:answer', handleAnswer);
      socket.off('call:ice', handleIce);
      pc.close();
      if (pcRef.current === pc) pcRef.current = null;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      remoteStreamRef.current = null;
      setHasRemoteVideo(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callState, socket, requestId, role]);

  function handleRetryConnection() {
    if (!pcRef.current || !socket) return;
    setConnStatus('connecting');
    flashNote('Reconnecting video...');
    if (role === 'doctor') {
      pcRef.current
        .createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true, iceRestart: true })
        .then((offer) => pcRef.current.setLocalDescription(offer))
        .then(() => socket.emit('call:offer', { requestId, offer: pcRef.current.localDescription }))
        .catch(() => {});
    } else {
      socket.emit('call:ready', { requestId });
    }
  }

  function toggleMic() {
    const next = !micEnabled;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
    flashNote(hasRealMic ? (next ? 'Microphone on' : 'Microphone muted') : 'No microphone detected');
  }

  function toggleCam() {
    const next = !camEnabled;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setCamEnabled(next);
    flashNote(hasRealCamera ? (next ? 'Camera on' : 'Camera off') : 'No camera detected');
  }

  function toggleSpeaker() {
    const next = !speakerMuted;
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = next;
      if (!next) remoteVideoRef.current.play?.().catch(() => {});
    }
    setSpeakerMuted(next);
    flashNote(next ? 'Speaker muted' : 'Speaker unmuted');
  }

  async function switchCamera() {
    if (!navigator.mediaDevices?.getUserMedia || !hasRealCamera) {
      flashNote('No camera available to switch');
      return;
    }
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode },
        audio: false,
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) return;

      const oldTrack = localStreamRef.current?.getVideoTracks()[0];
      if (oldTrack) {
        oldTrack.stop();
        localStreamRef.current?.removeTrack(oldTrack);
      }
      localStreamRef.current?.addTrack(newTrack);
      if (!isScreenSharing) {
        attachVideo(localVideoRef.current, localStreamRef.current, true);
      }
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && !isScreenSharing) {
        await sender.replaceTrack(newTrack);
      }
      setFacingMode(nextMode);
      setCamEnabled(true);
      flashNote(nextMode === 'user' ? 'Front camera' : 'Rear camera');
    } catch {
      flashNote('Only one camera detected');
    }
  }

  async function toggleScreenShare() {
    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      flashNote('Screen sharing not supported here');
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      screenStreamRef.current = displayStream;

      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(screenTrack);
      attachVideo(localVideoRef.current, displayStream, true);

      screenTrack.onended = () => stopScreenShare();
      setIsScreenSharing(true);
      flashNote('Sharing screen');
    } catch {
      flashNote('Screen share cancelled');
    }
  }

  async function stopScreenShare() {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
    if (sender) {
      await sender.replaceTrack(camTrack).catch(() => {});
    }
    attachVideo(localVideoRef.current, localStreamRef.current, true);
    setIsScreenSharing(false);
    flashNote('Screen sharing stopped');
  }

  function toggleFullscreen() {
    const el = modalRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }

  function handleEndClick() {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    onHangup?.();
  }

  function formatDuration(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  if (callState === 'idle') return null;

  const statusLabel =
    callState === 'calling'
      ? 'Ringing patient...'
      : connStatus === 'failed'
        ? 'Connection failed'
        : connStatus === 'reconnecting'
          ? 'Reconnecting...'
          : connStatus === 'connecting'
            ? `Connecting... • ${formatDuration(elapsed)}`
            : `Live • ${formatDuration(elapsed)}`;

  /* Incoming call popup ONLY for patient (doctor-initiated) */
  if (callState === 'incoming' && role === 'patient') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f1224]/75 p-4 backdrop-blur-sm">
        <div className="w-full max-w-xs rounded-2xl bg-white p-6 text-center shadow-2xl animate-slide-up">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600 pulse-ring">
            <PhoneIncoming className="h-8 w-8" />
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[10px] font-bold text-sky-700">
            <ShieldCheck className="h-3 w-3" />
            Doctor Video Call
          </span>
          <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
            {peerName} is calling...
          </h3>
          <p className="mt-1 text-xs text-slate-500">Tap Answer to join the video consultation.</p>
          <div className="mt-5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onReject}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-700"
            >
              <PhoneOff className="h-4 w-4" />
              Decline
            </button>
            <button
              type="button"
              onClick={onAccept}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-xs font-bold text-white hover:from-indigo-500 hover:to-violet-500"
            >
              <Video className="h-4 w-4" />
              Answer
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* Minimized floating call widget */
  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-50 flex w-72 flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#14172b] text-white shadow-2xl shadow-black/50 animate-slide-up">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                connStatus === 'failed'
                  ? 'bg-rose-400'
                  : connStatus === 'connected'
                    ? 'bg-sky-400'
                    : 'bg-amber-400 animate-pulse'
              }`}
            />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold">{peerName}</div>
              <div className="text-[10px] text-sky-300">{statusLabel}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            title="Expand video call"
            className="rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/20"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Keep remote audio element alive even while minimized */}
        <video ref={remoteVideoRef} autoPlay playsInline muted={speakerMuted} className="hidden" />

        <div className="flex items-center justify-center gap-2 border-t border-white/10 bg-[#0f1224] px-3 py-2">
          <button
            type="button"
            onClick={toggleMic}
            title={micEnabled ? 'Mute mic' : 'Unmute mic'}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              micEnabled ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-rose-600 text-white'
            }`}
          >
            {micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={toggleCam}
            title={camEnabled ? 'Turn camera off' : 'Turn camera on'}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              camEnabled ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-rose-600 text-white'
            }`}
          >
            {camEnabled ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleEndClick}
            title="End call"
            className="inline-flex h-8 items-center gap-1 rounded-full bg-rose-600 px-3.5 text-[11px] font-bold text-white hover:bg-rose-500"
          >
            <PhoneOff className="h-3.5 w-3.5" />
            End
          </button>
        </div>
      </div>
    );
  }

  /* Full Video Call Modal */
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090b17]/90 p-3 backdrop-blur-sm">
      <div
        ref={modalRef}
        className="flex h-[min(86vh,580px)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#14172b] shadow-2xl ring-1 ring-white/10"
      >
        {/* Top bar */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#101326] px-4 py-2.5 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/25 text-indigo-200">
              {role === 'doctor' ? <User className="h-4 w-4" /> : <Stethoscope className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold">{peerName}</div>
              <div className="flex items-center gap-1.5 text-[10px] text-sky-300">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    callState === 'calling' || connStatus === 'connecting' || connStatus === 'reconnecting'
                      ? 'bg-amber-400 animate-pulse'
                      : connStatus === 'failed'
                        ? 'bg-rose-400'
                        : 'bg-sky-400'
                  }`}
                />
                {statusLabel}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {connStatus === 'failed' && (
              <button
                type="button"
                onClick={handleRetryConnection}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/35"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            )}
            <span className="hidden items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-200 sm:inline-flex">
              <ShieldCheck className="h-3 w-3 text-sky-400" />
              Encrypted
            </span>
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              title="Minimize to chat / write prescription"
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-semibold text-slate-200 transition hover:bg-white/20"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Chat</span>
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="rounded-lg bg-white/10 p-1.5 text-slate-200 transition hover:bg-white/20"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleEndClick}
              title="End call"
              className="rounded-lg bg-rose-600/90 p-1.5 text-white transition hover:bg-rose-500"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Video stage */}
        <div
          className="relative min-h-0 flex-1 overflow-hidden bg-gradient-to-br from-[#0f1224] via-indigo-950/60 to-[#0f1224]"
          onClick={() => {
            // Unblock mobile autoplay if browser paused remote video
            if (remoteVideoRef.current && remoteStreamRef.current) {
              remoteVideoRef.current.play?.().catch(() => {});
            }
          }}
        >
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted={speakerMuted}
            className={`h-full w-full object-cover ${hasRemoteVideo ? 'block' : 'hidden'}`}
          />

          {!hasRemoteVideo && (
            <div className="flex h-full flex-col items-center justify-center p-4 text-center text-white">
              <div
                className={`mb-3 flex h-20 w-20 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/40 ${
                  callState === 'calling' || connStatus === 'connecting' ? 'pulse-ring' : ''
                }`}
              >
                {role === 'doctor' ? <User className="h-10 w-10" /> : <Stethoscope className="h-10 w-10" />}
              </div>
              <div className="font-display text-base font-bold">{peerName}</div>
              <p className="mt-1 max-w-xs text-[11px] text-slate-300">
                {callState === 'calling'
                  ? 'Waiting for the patient to answer your call...'
                  : connStatus === 'failed'
                    ? 'Could not establish direct video link. Tap Retry above (strict mobile networks may need a TURN server).'
                    : connStatus === 'connected'
                      ? 'Audio/call connected — waiting for the other person’s camera video.'
                      : 'Establishing direct encrypted video connection...'}
              </p>
            </div>
          )}

          {statusNote && (
            <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-black/75 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
              {statusNote}
            </div>
          )}

          {/* Self preview PiP */}
          <div className="absolute bottom-3 right-3 h-24 w-36 overflow-hidden rounded-xl border border-white/20 bg-slate-900 shadow-lg">
            {(hasRealCamera && camEnabled) || isScreenSharing ? (
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${
                  !isScreenSharing && facingMode === 'user' ? 'mirror' : ''
                }`}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-slate-400">
                <VideoOff className="mb-0.5 h-4 w-4" />
                <span className="text-[9px]">
                  {!hasRealCamera ? 'No camera' : 'Camera off'}
                </span>
              </div>
            )}
            <span className="absolute bottom-1 left-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-semibold text-white">
              {isScreenSharing ? 'Screen' : 'You'}
            </span>
          </div>
        </div>

        {/* Bottom controls */}
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2.5 border-t border-white/10 bg-[#0d1022] px-3 py-3 sm:gap-3">
          <button
            type="button"
            onClick={toggleMic}
            title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition sm:h-11 sm:w-11 ${
              micEnabled ? 'bg-white/12 text-white hover:bg-white/22' : 'bg-rose-600 text-white hover:bg-rose-500'
            }`}
          >
            {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={toggleCam}
            title={camEnabled ? 'Turn camera off' : 'Turn camera on'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition sm:h-11 sm:w-11 ${
              camEnabled ? 'bg-white/12 text-white hover:bg-white/22' : 'bg-rose-600 text-white hover:bg-rose-500'
            }`}
          >
            {camEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={switchCamera}
            title="Switch front/back camera"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white transition hover:bg-white/22 sm:h-11 sm:w-11"
          >
            <SwitchCamera className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={toggleSpeaker}
            title={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition sm:h-11 sm:w-11 ${
              !speakerMuted ? 'bg-white/12 text-white hover:bg-white/22' : 'bg-amber-600 text-white hover:bg-amber-500'
            }`}
          >
            {speakerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={toggleScreenShare}
            title={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition sm:h-11 sm:w-11 ${
              isScreenSharing ? 'bg-indigo-600 text-white hover:bg-indigo-500' : 'bg-white/12 text-white hover:bg-white/22'
            }`}
          >
            {isScreenSharing ? <ScreenShareOff className="h-4 w-4" /> : <ScreenShare className="h-4 w-4" />}
          </button>

          <div className="mx-0.5 hidden h-6 w-px bg-white/15 sm:block" />

          <button
            type="button"
            onClick={handleEndClick}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-rose-600 px-5 text-xs font-bold text-white shadow-lg shadow-rose-900/40 transition hover:bg-rose-500 sm:h-11"
          >
            <PhoneOff className="h-4 w-4" />
            {callState === 'calling' ? 'Cancel Call' : 'End Call'}
          </button>
        </div>
      </div>
    </div>
  );
}
