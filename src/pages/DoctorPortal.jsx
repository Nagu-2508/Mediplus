import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Power,
  BellRing,
  CheckCircle2,
  XCircle,
  Lock,
  ListOrdered,
  History,
  Stethoscope,
  MapPin,
  Phone,
  Video,
  FileImage,
  Flag,
  Clock,
  WifiOff,
  Check,
  LogOut,
  Building2,
  Pencil,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import { RequestStatusPill } from '../components/StatusBadge.jsx';
import ChatPanel from '../components/ChatPanel.jsx';
import VideoCallModal from '../components/VideoCallModal.jsx';
import RxUploadModal from '../components/RxUploadModal.jsx';
import PrescriptionCard from '../components/PrescriptionCard.jsx';
import { api, formatDateTime, formatTime } from '../lib/api.js';
import { clearAuth, getAuth } from '../lib/auth.js';
import { disconnectSocket, getSocket } from '../lib/socket.js';
import { playMessagePing, playRequestAlert } from '../lib/sounds.js';

export default function DoctorPortal() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const embedded = searchParams.get('embedded') === '1';
  const slot = searchParams.get('slot') || '';
  const auth = getAuth(slot);

  const [snapshot, setSnapshot] = useState(null);
  const [messages, setMessages] = useState([]);
  const [peerTyping, setPeerTyping] = useState(false);
  const [activeTab, setActiveTab] = useState('desk');
  const [toast, setToast] = useState('');
  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [endModalOpen, setEndModalOpen] = useState(false);
  const [endSummary, setEndSummary] = useState('');
  const [bioModalOpen, setBioModalOpen] = useState(false);
  const [bioForm, setBioForm] = useState({ clinic: '', village: '', bio: '' });
  const [savingBio, setSavingBio] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [callState, setCallState] = useState('idle');

  const socketRef = useRef(null);
  const activeReqIdRef = useRef(null);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 4200);
  }

  function redirectToLogin() {
    disconnectSocket();
    clearAuth(slot);
    const qs = new URLSearchParams({ role: 'doctor' });
    if (embedded) qs.set('embedded', '1');
    if (slot) qs.set('slot', slot);
    navigate(`/?${qs.toString()}`, { replace: true });
  }

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    redirectToLogin();
  }

  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;

    api
      .getDoctorState()
      .then((data) => {
        setSnapshot(data);
        if (data.activeRequest?.id) {
          activeReqIdRef.current = data.activeRequest.id;
          setMessages(data.messagesByRequest?.[data.activeRequest.id] || []);
          socket.emit('chat:join', { requestId: data.activeRequest.id });
        }
      })
      .catch((err) => {
        if (err.status === 401 || err.status === 403) redirectToLogin();
      });

    const handleState = (data) => {
      setSnapshot(data);
      const nextActiveId = data.activeRequest?.id || null;
      if (nextActiveId !== activeReqIdRef.current) {
        activeReqIdRef.current = nextActiveId;
        if (nextActiveId) {
          setMessages(data.messagesByRequest?.[nextActiveId] || []);
          socket.emit('chat:join', { requestId: nextActiveId });
        } else {
          setMessages([]);
          setCallState('idle');
        }
      }
    };

    const handleIncomingRequest = (req) => {
      playRequestAlert();
      showToast(`New request: ${req.patientName} — ${req.symptomCategory}`);
      setActiveTab('desk');
    };

    const handleHistory = (hist) => setMessages(hist || []);
    const handleMessage = (msg) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      if (msg.senderRole === 'patient') playMessagePing();
    };
    const handleTyping = ({ senderRole, isTyping }) => {
      if (senderRole === 'patient') setPeerTyping(isTyping);
    };
    const handleCallAccepted = () => {
      setCallState('connected');
      showToast('Patient joined video call.');
    };
    const handleCallRejected = () => {
      setCallState('idle');
      showToast('Patient declined the video call.');
    };
    const handleCallEnd = () => setCallState('idle');
    const handleRxDispensed = (rx) => {
      showToast(`Prescription ${rx.code} dispensed.`);
      api.getDoctorState().then(setSnapshot).catch(() => {});
    };

    socket.on('doctor:state', handleState);
    socket.on('doctor:incoming_request', handleIncomingRequest);
    socket.on('chat:history', handleHistory);
    socket.on('chat:message', handleMessage);
    socket.on('chat:typing', handleTyping);
    socket.on('call:accepted', handleCallAccepted);
    socket.on('call:rejected', handleCallRejected);
    socket.on('call:end', handleCallEnd);
    socket.on('prescription:dispensed', handleRxDispensed);

    return () => {
      socket.off('doctor:state', handleState);
      socket.off('doctor:incoming_request', handleIncomingRequest);
      socket.off('chat:history', handleHistory);
      socket.off('chat:message', handleMessage);
      socket.off('chat:typing', handleTyping);
      socket.off('call:accepted', handleCallAccepted);
      socket.off('call:rejected', handleCallRejected);
      socket.off('call:end', handleCallEnd);
      socket.off('prescription:dispensed', handleRxDispensed);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggleStatus() {
    if (!snapshot?.doctor || toggling) return;
    const next = snapshot.doctor.status === 'online' ? 'offline' : 'online';
    setToggling(true);
    try {
      const res = await api.setDoctorStatus(next);
      setSnapshot(res);
      if (next === 'offline') {
        showToast('Offline — new requests will wait in FIFO queue.');
      } else if (res.dispatched) {
        playRequestAlert();
        showToast(`Back online! Next request: ${res.dispatched.patientName}`);
      } else {
        showToast('You are now Online.');
      }
    } catch (err) {
      showToast(err.message);
    } finally {
      setToggling(false);
    }
  }

  async function handleAccept() {
    const req = snapshot?.notifiedRequest;
    if (!req || busyAction) return;
    setBusyAction(true);
    try {
      await api.acceptRequest(req.id);
      socketRef.current?.emit('chat:join', { requestId: req.id });
      const fresh = await api.getDoctorState();
      setSnapshot(fresh);
      setMessages(fresh.messagesByRequest?.[req.id] || []);
      showToast(`Chat open with ${req.patientName}.`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDecline() {
    const req = snapshot?.notifiedRequest;
    if (!req || busyAction) return;
    setBusyAction(true);
    try {
      const res = await api.declineRequest(req.id, 'Doctor skipped request');
      showToast(
        res.dispatched ? `Next FIFO: ${res.dispatched.patientName}` : 'Request declined.'
      );
      const fresh = await api.getDoctorState();
      setSnapshot(fresh);
    } catch (err) {
      showToast(err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleConfirmEnd() {
    const req = snapshot?.activeRequest;
    if (!req || busyAction) return;
    setBusyAction(true);
    try {
      const res = await api.endConsultation(req.id, endSummary);
      setEndModalOpen(false);
      setEndSummary('');
      setCallState('idle');
      const fresh = await api.getDoctorState();
      setSnapshot(fresh);
      setMessages([]);
      showToast(
        res.dispatched
          ? `Ended. Next FIFO: ${res.dispatched.patientName}`
          : 'Consultation ended.'
      );
    } catch (err) {
      showToast(err.message);
    } finally {
      setBusyAction(false);
    }
  }

  function handleSendMessage(text) {
    const req = snapshot?.activeRequest;
    if (!req || !socketRef.current) return;
    socketRef.current.emit('chat:send', { requestId: req.id, text });
  }

  function handleTyping(isTyping) {
    const req = snapshot?.activeRequest;
    if (!req || !socketRef.current) return;
    socketRef.current.emit('chat:typing', { requestId: req.id, isTyping });
  }

  function handleStartVideoCall() {
    const req = snapshot?.activeRequest;
    if (!req || !socketRef.current) return;
    socketRef.current.emit('call:start', { requestId: req.id });
    setCallState('calling');
  }

  function openBioEditor() {
    setBioForm({
      clinic: doc?.clinic || '',
      village: doc?.village || '',
      bio: doc?.bio || '',
    });
    setBioModalOpen(true);
  }

  async function handleSaveBio(e) {
    e.preventDefault();
    setSavingBio(true);
    try {
      const res = await api.updateDoctorProfile(bioForm);
      setSnapshot((prev) => (prev ? { ...prev, doctor: res.doctor } : prev));
      setBioModalOpen(false);
      showToast('Hospital, village & bio updated.');
    } catch (err) {
      showToast(err.message);
    } finally {
      setSavingBio(false);
    }
  }

  function handleHangupCall() {
    const req = snapshot?.activeRequest;
    if (!req) return;
    socketRef.current?.emit('call:end', { requestId: req.id });
    setCallState('idle');
  }

  const doc = snapshot?.doctor || auth?.user;
  const online = doc?.status === 'online';
  const activeReq = snapshot?.activeRequest;
  const notifiedReq = snapshot?.notifiedRequest;
  const queueSummary = snapshot?.queueSummary || [];
  const history = snapshot?.history || [];

  return (
    <div className="min-h-screen">
      <Navbar
        embedded={embedded}
        rightSlot={
          doc ? (
            <button
              type="button"
              onClick={toggleStatus}
              disabled={toggling}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                online
                  ? 'bg-sky-500 text-white hover:bg-sky-400'
                  : 'bg-slate-600 text-slate-100 hover:bg-slate-500'
              }`}
            >
              <Power className="h-3 w-3" />
              {online ? 'Online' : 'Offline'}
            </button>
          ) : null
        }
      />

      {toast && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#14172b] px-4 py-2 text-xs font-semibold text-white shadow-xl ring-1 ring-white/10 animate-slide-up">
          <div className="flex items-center gap-2">
            <BellRing className="h-3.5 w-3.5 text-indigo-300" />
            {toast}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-5xl px-4 py-5 sm:px-5">
        {/* Compact sleek doctor strip */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm shadow-indigo-950/[0.04]">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-sm ${
                online
                  ? 'bg-gradient-to-br from-indigo-600 to-violet-600'
                  : 'bg-slate-400'
              }`}
            >
              <Stethoscope className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-base font-bold text-slate-900">
                  {doc?.name || 'Doctor'}
                </h1>
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                  {doc?.specialty || 'General'}
                </span>
              </div>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1 font-medium text-indigo-700">
                  <Building2 className="h-3 w-3" />
                  {doc?.clinic}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {doc?.village || 'Rampur Village'}
                </span>
                <button
                  type="button"
                  onClick={openBioEditor}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  <Pencil className="h-2.5 w-2.5" />
                  Edit Bio
                </button>
              </p>
              {doc?.bio && (
                <p className="mt-0.5 max-w-md text-[11px] leading-snug text-slate-500">
                  {doc.bio}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleStatus}
              disabled={toggling}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                online
                  ? 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                  : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span
                className={`relative flex h-4 w-7 items-center rounded-full p-0.5 transition ${
                  online ? 'bg-sky-500' : 'bg-slate-400'
                }`}
              >
                <span
                  className={`h-3 w-3 rounded-full bg-white shadow transition-transform ${
                    online ? 'translate-x-3' : 'translate-x-0'
                  }`}
                />
              </span>
              {online ? 'Online' : 'Offline'}
            </button>

            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('desk')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'desk'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Desk
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'history'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                {history.length}
              </button>
            </div>

            {embedded && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {!online && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                You are <strong>Offline</strong>. {queueSummary.length} request(s) waiting safely in FIFO order.
              </span>
            </div>
            <button
              type="button"
              onClick={toggleStatus}
              className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
            >
              Go Online
            </button>
          </div>
        )}

        {activeTab === 'history' ? (
          history.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-10 text-center">
              <History className="mx-auto h-8 w-8 text-slate-300" />
              <h3 className="mt-2 font-display text-sm font-bold text-slate-800">
                No completed consultations yet
              </h3>
            </div>
          ) : (
            <div className="grid gap-3.5 md:grid-cols-2">
              {history.map((req) => (
                <div
                  key={req.id}
                  className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900">
                        {req.patientName}{' '}
                        <span className="text-[11px] font-normal text-slate-500">
                          • {req.symptomCategory}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {req.village} • {formatDateTime(req.endedAt || req.createdAt)}
                      </div>
                    </div>
                    <RequestStatusPill status={req.status} />
                  </div>
                  <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    “{req.description}”
                  </p>
                  {req.prescription && <PrescriptionCard prescription={req.prescription} compact />}
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Main Stage */}
            <div className="lg:col-span-8">
              {activeReq ? (
                <div className="h-[510px]">
                  <ChatPanel
                    role="doctor"
                    senderName={doc?.name || 'Doctor'}
                    peerName={activeReq.patientName}
                    request={activeReq}
                    messages={messages}
                    onSendMessage={handleSendMessage}
                    onTyping={handleTyping}
                    peerTyping={peerTyping}
                    onStartVideoCall={handleStartVideoCall}
                    onOpenRxUpload={() => setRxModalOpen(true)}
                    onEndConsultation={() => setEndModalOpen(true)}
                  />
                </div>
              ) : notifiedReq ? (
                <div className="rounded-2xl border-2 border-indigo-400 bg-white p-5 shadow-lg shadow-indigo-950/10 animate-slide-up">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-bold text-indigo-700 pulse-ring">
                      <BellRing className="h-3.5 w-3.5" />
                      Incoming FIFO Request • #{notifiedReq.seq}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {formatTime(notifiedReq.createdAt)}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-extrabold text-slate-900">
                        {notifiedReq.patientName}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[11px] text-slate-600">
                        {notifiedReq.age && <span>{notifiedReq.age} yrs</span>}
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-indigo-500" />
                          {notifiedReq.village}
                        </span>
                        {notifiedReq.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-indigo-500" />
                            {notifiedReq.phone}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="rounded-xl bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200">
                      {notifiedReq.symptomCategory}
                    </span>
                  </div>

                  <p className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3 text-sm text-slate-800">
                    “{notifiedReq.description}”
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleAccept}
                      disabled={busyAction}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-600/20 transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Accept &amp; Open Chat
                    </button>
                    <button
                      type="button"
                      onClick={handleDecline}
                      disabled={busyAction}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" />
                      Skip
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 text-center">
                  <div
                    className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${
                      online ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {online ? <Check className="h-6 w-6" /> : <WifiOff className="h-6 w-6" />}
                  </div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {online ? 'All clear — waiting for next request' : 'You are Offline'}
                  </h2>
                  <p className="mt-1 max-w-xs text-xs text-slate-500">
                    {online
                      ? 'Requests arrive strictly one at a time in FIFO order.'
                      : `Switch Online to receive ${queueSummary.length} waiting request(s).`}
                  </p>
                </div>
              )}
            </div>

            {/* Compact Right Rail */}
            <aside className="space-y-3 lg:col-span-4">
              {activeReq && (
                <div className="space-y-3 rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                      Active Patient
                    </span>
                    <span className="font-mono text-[11px] font-bold text-slate-400">
                      #{activeReq.seq}
                    </span>
                  </div>
                  <div>
                    <div className="font-display text-base font-extrabold text-slate-900">
                      {activeReq.patientName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {activeReq.age ? `${activeReq.age} yrs • ` : ''}
                      {activeReq.village}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleStartVideoCall}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-2.5 py-2 text-xs font-bold text-white transition hover:bg-sky-700"
                    >
                      <Video className="h-3.5 w-3.5" />
                      Video Call
                    </button>
                    <button
                      type="button"
                      onClick={() => setRxModalOpen(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-2.5 py-2 text-xs font-bold text-white transition hover:bg-indigo-700"
                    >
                      <FileImage className="h-3.5 w-3.5" />
                      Paper Rx
                    </button>
                  </div>

                  {activeReq.prescription && (
                    <PrescriptionCard prescription={activeReq.prescription} compact />
                  )}

                  <button
                    type="button"
                    onClick={() => setEndModalOpen(true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    End Request
                  </button>
                </div>
              )}

              {/* Compact FIFO Queue Card */}
              <div className="rounded-2xl bg-[#14172b] p-4 text-white shadow-md shadow-indigo-950/15">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                    <ListOrdered className="h-3.5 w-3.5" />
                    FIFO Queue
                  </div>
                  <span className="rounded-full bg-white/12 px-2 py-0.5 text-[11px] font-extrabold text-white">
                    {queueSummary.length}
                  </span>
                </div>

                {queueSummary.length === 0 ? (
                  <div className="mt-3 rounded-xl bg-white/6 px-3 py-3 text-center text-[11px] text-slate-400">
                    No patients waiting.
                  </div>
                ) : (
                  <div className="mt-3 space-y-1.5">
                    {queueSummary.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-white/8 px-3 py-2 ring-1 ring-white/8"
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-400/20 text-[10px] font-extrabold text-amber-300">
                            #{item.queuePosition}
                          </span>
                          <div>
                            <div className="text-[11px] font-semibold text-white">
                              {item.symptomCategory}
                            </div>
                            <div className="flex items-center gap-1 text-[10px] text-slate-400">
                              <Clock className="h-2.5 w-2.5" />
                              {formatTime(item.createdAt)}
                            </div>
                          </div>
                        </div>
                        <Lock className="h-3 w-3 text-slate-500" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}
      </main>

      <VideoCallModal
        socket={socketRef.current}
        requestId={activeReq?.id}
        role="doctor"
        peerName={activeReq?.patientName || 'Patient'}
        callState={callState}
        onHangup={handleHangupCall}
      />

      <RxUploadModal
        isOpen={rxModalOpen}
        onClose={() => setRxModalOpen(false)}
        consultation={activeReq}
        onUploaded={() => {
          showToast('Prescription photo sent!');
          api.getDoctorState().then(setSnapshot).catch(() => {});
        }}
      />

      {bioModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setBioModalOpen(false)}
        >
          <form
            onSubmit={handleSaveBio}
            className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 shadow-2xl animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-base font-bold text-slate-900">
              Update Hospital, Village &amp; Bio
            </h3>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Hospital / Clinic Name
              </label>
              <input
                type="text"
                required
                value={bioForm.clinic}
                onChange={(e) => setBioForm((f) => ({ ...f, clinic: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Village / Area
              </label>
              <input
                type="text"
                required
                value={bioForm.village}
                onChange={(e) => setBioForm((f) => ({ ...f, village: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Doctor Bio
              </label>
              <textarea
                rows={3}
                value={bioForm.bio}
                onChange={(e) => setBioForm((f) => ({ ...f, bio: e.target.value }))}
                placeholder="Mention the hospital/clinic you work in and what you treat..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBioModalOpen(false)}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingBio}
                className="flex-1 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {savingBio ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {endModalOpen && activeReq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setEndModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-base font-bold text-slate-900">
              End request with {activeReq.patientName}?
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {activeReq.prescription
                ? 'Paper Rx photo sent. Ready for medical shop.'
                : 'No prescription photo attached yet.'}
            </p>
            <textarea
              rows={2}
              value={endSummary}
              onChange={(e) => setEndSummary(e.target.value)}
              placeholder="Optional closing note..."
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
            />
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEndModalOpen(false)}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmEnd}
                disabled={busyAction}
                className="flex-1 rounded-xl bg-rose-600 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {busyAction ? 'Ending...' : 'End Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
