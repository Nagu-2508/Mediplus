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
} from 'lucide-react';

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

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
  const screenStreamRef = useRef(null);

  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [facingMode, setFacingMode] = useState('user');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hasRealCamera, setHasRealCamera] = useState(true);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [statusNote, setStatusNote] = useState('');

  // Reset UI controls cleanly whenever call ends
  useEffect(() => {
    if (callState === 'idle') {
      setCamEnabled(true);
      setMicEnabled(true);
      setSpeakerMuted(false);
      setIsScreenSharing(false);
      setIsMinimized(false);
      setElapsed(0);
      setStatusNote('');
    }
  }, [callState]);

  // Call duration timer
  useEffect(() => {
    if (callState !== 'connected') {
      setElapsed(0);
      return;
    }
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [callState]);

  // Re-attach streams whenever switching between minimized and expanded view
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current && !isScreenSharing) {
      localVideoRef.current.srcObject = localStreamRef.current;
    } else if (localVideoRef.current && screenStreamRef.current && isScreenSharing) {
      localVideoRef.current.srcObject = screenStreamRef.current;
    }
    if (remoteVideoRef.current && remoteVideoRef.current.srcObject) {
      remoteVideoRef.current.muted = speakerMuted;
    }
  }, [isMinimized, isScreenSharing, speakerMuted, camEnabled]);

  // WebRTC & local media lifecycle
  useEffect(() => {
    if (callState !== 'connected' || !socket || !requestId) return;
    let active = true;

    async function initMediaAndWebRTC() {
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user' },
            audio: true,
          });
          if (!active) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          localStreamRef.current = stream;
          setHasRealCamera(true);
          if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        } else {
          setHasRealCamera(false);
        }
      } catch {
        setHasRealCamera(false);
      }

      const pc = new RTCPeerConnection(ICE_CONFIG);
      pcRef.current = pc;

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current);
        });
      }

      pc.ontrack = (event) => {
        if (remoteVideoRef.current && event.streams[0]) {
          remoteVideoRef.current.srcObject = event.streams[0];
          remoteVideoRef.current.muted = speakerMuted;
          setHasRemoteVideo(true);
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('call:ice', { requestId, candidate: event.candidate });
        }
      };

      if (role === 'doctor') {
        try {
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: true,
          });
          await pc.setLocalDescription(offer);
          socket.emit('call:offer', { requestId, offer });
        } catch (err) {
          console.warn('WebRTC offer fallback:', err);
        }
      }
    }

    initMediaAndWebRTC();

    const handleOffer = async ({ offer }) => {
      if (!pcRef.current) return;
      try {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pcRef.current.createAnswer();
        await pcRef.current.setLocalDescription(answer);
        socket.emit('call:answer', { requestId, answer });
      } catch (err) {
        console.warn('WebRTC answer error:', err);
      }
    };

    const handleAnswer = async ({ answer }) => {
      if (!pcRef.current) return;
      try {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(answer));
      } catch (err) {
        console.warn('WebRTC setRemoteDescription error:', err);
      }
    };

    const handleIce = async ({ candidate }) => {
      if (!pcRef.current || !candidate) return;
      try {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE candidates
      }
    };

    socket.on('call:offer', handleOffer);
    socket.on('call:answer', handleAnswer);
    socket.on('call:ice', handleIce);

    return () => {
      active = false;
      socket.off('call:offer', handleOffer);
      socket.off('call:answer', handleAnswer);
      socket.off('call:ice', handleIce);
      pcRef.current?.close();
      pcRef.current = null;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setHasRemoteVideo(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callState, socket, requestId, role]);

  function flashNote(msg) {
    setStatusNote(msg);
    setTimeout(() => setStatusNote(''), 2200);
  }

  function toggleMic() {
    const next = !micEnabled;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
    flashNote(next ? 'Microphone on' : 'Microphone muted');
  }

  function toggleCam() {
    const next = !camEnabled;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setCamEnabled(next);
    flashNote(next ? 'Camera on' : 'Camera off');
  }

  function toggleSpeaker() {
    const next = !speakerMuted;
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = next;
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

      // Stop old video track and swap into local stream + WebRTC sender
      const oldTrack = localStreamRef.current?.getVideoTracks()[0];
      if (oldTrack) {
        oldTrack.stop();
        localStreamRef.current?.removeTrack(oldTrack);
      }
      localStreamRef.current?.addTrack(newTrack);
      if (localVideoRef.current && !isScreenSharing) {
        localVideoRef.current.srcObject = localStreamRef.current;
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
      stopScreenShare();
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
      if (localVideoRef.current) localVideoRef.current.srcObject = displayStream;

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
    const camTrack = localStreamRef.current?.getVideoTracks()[0];
    const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
    if (sender && camTrack) {
      await sender.replaceTrack(camTrack).catch(() => {});
    }
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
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

  /* Minimized floating call pill — lets doctor chat & upload paper Rx during the call! */
  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-50 flex w-72 flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#14172b] text-white shadow-2xl shadow-black/50 animate-slide-up">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400 animate-pulse" />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold">{peerName}</div>
              <div className="text-[10px] text-sky-300">
                {callState === 'calling' ? 'Ringing...' : formatDuration(elapsed)}
              </div>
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

  /* Full Video Call Modal (with min-h-0 & shrink-0 so End Call bar is ALWAYS visible) */
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090b17]/90 p-3 backdrop-blur-sm">
      <div
        ref={modalRef}
        className="flex h-[min(86vh,580px)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#14172b] shadow-2xl ring-1 ring-white/10"
      >
        {/* Top bar (shrink-0 so it never collapses) */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#101326] px-4 py-2.5 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/25 text-indigo-200">
              {role === 'doctor' ? (
                <User className="h-4 w-4" />
              ) : (
                <Stethoscope className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold">{peerName}</div>
              <div className="flex items-center gap-1.5 text-[10px] text-sky-300">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    callState === 'calling' ? 'bg-amber-400 animate-pulse' : 'bg-sky-400'
                  }`}
                />
                {callState === 'calling'
                  ? 'Ringing patient...'
                  : `Live • ${formatDuration(elapsed)}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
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
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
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

        {/* Video stage (min-h-0 fixes flexbox overflow so controls stay visible!) */}
        <div className="relative min-h-0 flex-1 overflow-hidden bg-gradient-to-br from-[#0f1224] via-indigo-950/60 to-[#0f1224]">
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
                  callState === 'calling' ? 'pulse-ring' : ''
                }`}
              >
                {role === 'doctor' ? (
                  <User className="h-10 w-10" />
                ) : (
                  <Stethoscope className="h-10 w-10" />
                )}
              </div>
              <div className="font-display text-base font-bold">{peerName}</div>
              <p className="mt-1 max-w-xs text-[11px] text-slate-300">
                {callState === 'calling'
                  ? 'Waiting for the patient to answer your call...'
                  : hasRealCamera
                    ? 'Connected! Waiting for the other person’s camera feed.'
                    : 'Connected in preview mode (no camera detected on this device).'}
              </p>
            </div>
          )}

          {/* Status feedback pill */}
          {statusNote && (
            <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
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
                  {camEnabled ? 'Preview off' : 'Camera off'}
                </span>
              </div>
            )}
            <span className="absolute bottom-1 left-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-semibold text-white">
              {isScreenSharing ? 'Screen' : 'You'}
            </span>
          </div>
        </div>

        {/* Bottom Call Controls Bar (shrink-0 = ALWAYS VISIBLE) */}
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2.5 border-t border-white/10 bg-[#0d1022] px-3 py-3 sm:gap-3">
          {/* Mic */}
          <button
            type="button"
            onClick={toggleMic}
            title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            className={`flex h-10 w-10 flex-col items-center justify-center rounded-full transition sm:h-11 sm:w-11 ${
              micEnabled
                ? 'bg-white/12 text-white hover:bg-white/22'
                : 'bg-rose-600 text-white hover:bg-rose-500'
            }`}
          >
            {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </button>

          {/* Camera */}
          <button
            type="button"
            onClick={toggleCam}
            title={camEnabled ? 'Turn camera off' : 'Turn camera on'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition sm:h-11 sm:w-11 ${
              camEnabled
                ? 'bg-white/12 text-white hover:bg-white/22'
                : 'bg-rose-600 text-white hover:bg-rose-500'
            }`}
          >
            {camEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          </button>

          {/* Switch Camera (Front / Rear) */}
          <button
            type="button"
            onClick={switchCamera}
            title="Switch front/back camera"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white transition hover:bg-white/22 sm:h-11 sm:w-11"
          >
            <SwitchCamera className="h-4 w-4" />
          </button>

          {/* Speaker Mute */}
          <button
            type="button"
            onClick={toggleSpeaker}
            title={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition sm:h-11 sm:w-11 ${
              !speakerMuted
                ? 'bg-white/12 text-white hover:bg-white/22'
                : 'bg-amber-600 text-white hover:bg-amber-500'
            }`}
          >
            {speakerMuted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>

          {/* Screen Share */}
          <button
            type="button"
            onClick={toggleScreenShare}
            title={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition sm:h-11 sm:w-11 ${
              isScreenSharing
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'bg-white/12 text-white hover:bg-white/22'
            }`}
          >
            {isScreenSharing ? (
              <ScreenShareOff className="h-4 w-4" />
            ) : (
              <ScreenShare className="h-4 w-4" />
            )}
          </button>

          {/* Divider */}
          <div className="mx-0.5 hidden h-6 w-px bg-white/15 sm:block" />

          {/* Prominent End / Cancel Call Button */}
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
