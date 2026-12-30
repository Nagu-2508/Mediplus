import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Send,
  Clock,
  CheckCircle2,
  MapPin,
  LogOut,
  Bell,
  XCircle,
  History,
  FileText,
  WifiOff,
  Stethoscope,
  User,
  Building2,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import { DoctorStatusPill, RequestStatusPill } from '../components/StatusBadge.jsx';
import ChatPanel from '../components/ChatPanel.jsx';
import VideoCallModal from '../components/VideoCallModal.jsx';
import PrescriptionCard from '../components/PrescriptionCard.jsx';
import { api, formatDateTime } from '../lib/api.js';
import { clearAuth, getAuth } from '../lib/auth.js';
import { disconnectSocket, getSocket } from '../lib/socket.js';
import { playCallRing, playMessagePing } from '../lib/sounds.js';

const SYMPTOM_CHIPS = [
  'Cold & Cough',
  'Fever',
  'Headache',
  'Stomach Pain',
  'Skin Rash',
  'Body Ache',
  'Throat Pain',
  'General Checkup',
];

export default function PatientPortal() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const embedded = searchParams.get('embedded') === '1';
  const slot = searchParams.get('slot') || '';
  const auth = getAuth(slot);

  const [snapshot, setSnapshot] = useState(null);
  const [messages, setMessages] = useState([]);
  const [peerTyping, setPeerTyping] = useState(false);
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);
  const [callState, setCallState] = useState('idle');
  const [callDoctorName, setCallDoctorName] = useState('Doctor');

  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('village'); // 'village' | 'all'
  const [form, setForm] = useState({
    age: auth?.user?.age || '',
    gender: auth?.user?.gender || 'Male',
    phone: auth?.user?.phone || '',
    village: auth?.user?.village || 'Rampur Village',
    symptomCategory: 'Cold & Cough',
    description: '',
    urgency: 'normal',
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [activeTab, setActiveTab] = useState('current');

  const activeRequestIdRef = useRef(null);
  const socketRef = useRef(null);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 4200);
  }

  function redirectToLogin() {
    disconnectSocket();
    clearAuth(slot);
    const qs = new URLSearchParams({ role: 'patient' });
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
      .getPatientState()
      .then((data) => {
        setSnapshot(data);
        setMessages(data.currentMessages || []);
        if (data.doctors?.length) {
          setSelectedDoctorId((prev) => prev || data.doctors[0].id);
        }
        if (data.patient) {
          setForm((f) => ({
            ...f,
            age: f.age || data.patient.age || '',
            gender: f.gender || data.patient.gender || 'Male',
            phone: f.phone || data.patient.phone || '',
            village: f.village || data.patient.village || 'Rampur Village',
          }));
        }
        setLoading(false);
      })
      .catch((err) => {
        if (err.status === 401 || err.status === 403) {
          redirectToLogin();
          return;
        }
        setLoading(false);
      });

    const handleState = (data) => {
      setSnapshot(data);
      if (data.doctors?.length) {
        setSelectedDoctorId((prev) =>
          prev && data.doctors.some((d) => d.id === prev) ? prev : data.doctors[0].id
        );
      }
      if (data.currentRequest?.id !== activeRequestIdRef.current) {
        activeRequestIdRef.current = data.currentRequest?.id || null;
        if (data.currentRequest?.id) {
          socket.emit('chat:join', { requestId: data.currentRequest.id });
          setMessages(data.currentMessages || []);
        }
      }
    };

    const handleDoctorsUpdated = ({ doctors }) => {
      setSnapshot((prev) => (prev ? { ...prev, doctors } : prev));
    };

    const handleAccepted = (req) => {
      showToast(`${req.doctorName || 'Doctor'} accepted! Live chat is open.`);
      playMessagePing();
      socket.emit('chat:join', { requestId: req.id });
      setActiveTab('current');
    };

    const handleDeclined = () => {
      showToast('Doctor could not take this request. You may submit again.');
    };

    const handleEnded = () => {
      showToast('Consultation finished. Your prescription is ready below.');
      setCallState('idle');
    };

    const handleHistory = (hist) => setMessages(hist || []);
    const handleMessage = (msg) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      if (msg.senderRole === 'doctor') playMessagePing();
    };
    const handleTyping = ({ senderRole, isTyping }) => {
      if (senderRole === 'doctor') setPeerTyping(isTyping);
    };
    const handleRxReceived = () => {
      showToast('Doctor sent your paper prescription photo!');
      playMessagePing();
    };
    const handleRxDispensed = (rx) => {
      showToast(`Prescription ${rx.code} dispensed at ${rx.dispensedBy}.`);
      api.getPatientState().then(setSnapshot).catch(() => {});
    };
    const handleIncomingCall = ({ doctorName }) => {
      setCallDoctorName(doctorName || 'Doctor');
      setCallState('incoming');
      playCallRing();
    };
    const handleCallEnd = () => setCallState('idle');

    socket.on('patient:state', handleState);
    socket.on('doctors:updated', handleDoctorsUpdated);
    socket.on('consultation:accepted', handleAccepted);
    socket.on('consultation:declined', handleDeclined);
    socket.on('consultation:ended', handleEnded);
    socket.on('chat:history', handleHistory);
    socket.on('chat:message', handleMessage);
    socket.on('chat:typing', handleTyping);
    socket.on('prescription:received', handleRxReceived);
    socket.on('prescription:dispensed', handleRxDispensed);
    socket.on('call:incoming', handleIncomingCall);
    socket.on('call:end', handleCallEnd);

    return () => {
      socket.off('patient:state', handleState);
      socket.off('doctors:updated', handleDoctorsUpdated);
      socket.off('consultation:accepted', handleAccepted);
      socket.off('consultation:declined', handleDeclined);
      socket.off('consultation:ended', handleEnded);
      socket.off('chat:history', handleHistory);
      socket.off('chat:message', handleMessage);
      socket.off('chat:typing', handleTyping);
      socket.off('prescription:received', handleRxReceived);
      socket.off('prescription:dispensed', handleRxDispensed);
      socket.off('call:incoming', handleIncomingCall);
      socket.off('call:end', handleCallEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const req = snapshot?.currentRequest;
    if (req?.id && socketRef.current) {
      socketRef.current.emit('chat:join', { requestId: req.id });
    }
  }, [snapshot?.currentRequest?.id, snapshot?.currentRequest?.status]);

  async function handleSubmitRequest(e) {
    e.preventDefault();
    setFormError('');
    if (!form.description.trim()) {
      setFormError('Please describe your health problem.');
      return;
    }

    setSubmitting(true);
    try {
      const targetDoc = doctors.find((d) => d.id === selectedDoctorId) || doctors[0];
      await api.createPatientRequest({ doctorId: targetDoc?.id, ...form });
      setForm((f) => ({ ...f, description: '' }));
      const fresh = await api.getPatientState();
      setSnapshot(fresh);
      showToast(
        targetDoc?.status === 'offline'
          ? `Saved in ${targetDoc.name}’s FIFO queue.`
          : `Request sent to ${targetDoc?.name || 'doctor'}!`
      );
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelRequest() {
    const req = snapshot?.currentRequest;
    if (!req) return;
    try {
      await api.cancelPatientRequest(req.id);
      const fresh = await api.getPatientState();
      setSnapshot(fresh);
      showToast('Request cancelled.');
    } catch (err) {
      showToast(err.message);
    }
  }

  function handleSendMessage(text) {
    const req = snapshot?.currentRequest;
    if (!req || !socketRef.current) return;
    socketRef.current.emit('chat:send', { requestId: req.id, text });
  }

  function handleTyping(isTyping) {
    const req = snapshot?.currentRequest;
    if (!req || !socketRef.current) return;
    socketRef.current.emit('chat:typing', { requestId: req.id, isTyping });
  }

  function handleAcceptCall() {
    const req = snapshot?.currentRequest;
    if (!req) return;
    socketRef.current?.emit('call:accept', { requestId: req.id });
    setCallState('connected');
  }

  function handleRejectCall() {
    const req = snapshot?.currentRequest;
    if (!req) return;
    socketRef.current?.emit('call:reject', { requestId: req.id });
    setCallState('idle');
  }

  function handleHangupCall() {
    const req = snapshot?.currentRequest;
    if (!req) return;
    socketRef.current?.emit('call:end', { requestId: req.id });
    setCallState('idle');
  }

  function normalizeVillage(raw) {
    return String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/\b(village|area|town|mandal|gp|gram\s*panchayat)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function doctorMatchesVillage(doc, village) {
    const a = normalizeVillage(doc?.village);
    const b = normalizeVillage(village);
    if (!a || !b) return false;
    return a === b || a.includes(b) || b.includes(a);
  }

  const patient = snapshot?.patient || auth?.user;
  const doctors = snapshot?.doctors || [];
  const activeVillage = form.village || patient?.village || '';
  const villageDoctors = doctors.filter((d) => doctorMatchesVillage(d, activeVillage));
  const hasVillageMatch = villageDoctors.length > 0;
  const visibleDoctors =
    doctorFilter === 'village' && hasVillageMatch ? villageDoctors : doctors;
  const chosenDoctor =
    visibleDoctors.find((d) => d.id === selectedDoctorId) ||
    visibleDoctors[0] ||
    doctors.find((d) => d.id === selectedDoctorId) ||
    doctors[0] ||
    snapshot?.doctor;
  const currentReq = snapshot?.currentRequest;
  const currentDoctor = currentReq
    ? doctors.find((d) => d.id === currentReq.doctorId) || chosenDoctor
    : chosenDoctor;
  const pastRequests = snapshot?.pastRequests || [];

  return (
    <div className="min-h-screen">
      <Navbar
        embedded={embedded}
        rightSlot={
          currentDoctor ? (
            <DoctorStatusPill status={currentDoctor.status} isBusy={currentDoctor.isBusy} />
          ) : null
        }
      />

      {toast && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#14172b] px-4 py-2 text-xs font-semibold text-white shadow-xl ring-1 ring-white/10 animate-slide-up">
          <div className="flex items-center gap-2">
            <Bell className="h-3.5 w-3.5 text-indigo-300" />
            {toast}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-5xl px-4 py-5 sm:px-5">
        {/* Sleek compact top bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm shadow-indigo-950/[0.04]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm">
              <User className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-base font-bold text-slate-900">
                  {patient?.name || 'Patient'}
                </h1>
                {currentDoctor && (
                  <DoctorStatusPill status={currentDoctor.status} isBusy={currentDoctor.isBusy} />
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                @{patient?.username} • {patient?.village || 'Rural Area'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('current')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'current'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Consultation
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
              Past ({pastRequests.length})
            </button>
            {embedded && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Calm offline hint */}
        {chosenDoctor?.status === 'offline' && activeTab === 'current' && !currentReq && (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-900">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>{chosenDoctor.name}</strong> is offline. Your request will wait in FIFO order until they return.
            </span>
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
            Loading...
          </div>
        ) : activeTab === 'history' ? (
          pastRequests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-10 text-center">
              <FileText className="mx-auto h-8 w-8 text-slate-300" />
              <h3 className="mt-2 font-display text-sm font-bold text-slate-800">
                No past visits yet
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Completed visits and prescription photos will appear here.
              </p>
            </div>
          ) : (
            <div className="grid gap-3.5 md:grid-cols-2">
              {pastRequests.map((req) => (
                <div
                  key={req.id}
                  className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900">
                        {req.symptomCategory}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {req.doctorName} • {formatDateTime(req.createdAt)}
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
        ) : currentReq?.status === 'active' ? (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="h-[510px] lg:col-span-8">
              <ChatPanel
                role="patient"
                senderName={currentReq.patientName}
                peerName={currentReq.doctorName || 'Doctor'}
                request={currentReq}
                messages={messages}
                onSendMessage={handleSendMessage}
                onTyping={handleTyping}
                peerTyping={peerTyping}
              />
            </div>

            <div className="space-y-3 lg:col-span-4">
              <div className="rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50 to-indigo-50/70 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                  <CheckCircle2 className="h-3.5 w-3.5 text-sky-600" />
                  Live Consultation
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Message <strong>{currentReq.doctorName}</strong> freely. If needed, only your doctor can start a video call.
                </p>
              </div>

              {currentReq.prescription ? (
                <PrescriptionCard prescription={currentReq.prescription} compact />
              ) : (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-center shadow-xs">
                  <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <FileText className="h-4.5 w-4.5" />
                  </div>
                  <div className="font-display text-xs font-bold text-slate-900">
                    Awaiting Prescription Photo
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Your doctor’s handwritten Rx photo &amp; shop QR code will appear here.
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : currentReq && (currentReq.status === 'queued' || currentReq.status === 'notified') ? (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-sm">
            <div
              className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl ${
                currentReq.status === 'notified'
                  ? 'bg-indigo-100 text-indigo-600 pulse-ring'
                  : 'bg-amber-100 text-amber-600'
              }`}
            >
              {currentReq.status === 'notified' ? (
                <Bell className="h-7 w-7" />
              ) : (
                <Clock className="h-7 w-7" />
              )}
            </div>

            <RequestStatusPill status={currentReq.status} />

            <h2 className="mt-3 font-display text-lg font-extrabold text-slate-900">
              {currentReq.status === 'notified'
                ? `Notifying ${currentReq.doctorName}...`
                : `Queue Position #${currentReq.queuePosition || 1}`}
            </h2>

            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              {currentReq.status === 'notified'
                ? 'Live chat opens automatically as soon as the doctor accepts.'
                : currentDoctor?.status === 'offline'
                  ? `${currentReq.doctorName} is offline. Requests go out one at a time in FIFO order when they return.`
                  : `${currentReq.doctorName} is finishing another patient right now.`}
            </p>

            <div className="mt-4 space-y-1.5 rounded-xl bg-slate-50 p-3 text-left text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Doctor</span>
                <span className="font-semibold text-slate-900">{currentReq.doctorName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Problem</span>
                <span className="font-semibold text-indigo-700">{currentReq.symptomCategory}</span>
              </div>
              <div className="border-t border-slate-200/80 pt-1.5 text-slate-600">
                “{currentReq.description}”
              </div>
            </div>

            <button
              type="button"
              onClick={handleCancelRequest}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              <XCircle className="h-3.5 w-3.5" />
              Cancel Request
            </button>
          </div>
        ) : (
          /* Compact Request Form */
          <div className="grid gap-4 lg:grid-cols-12">
            <form
              onSubmit={handleSubmitRequest}
              className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-indigo-950/[0.04] lg:col-span-8"
            >
              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900">
                  New Consultation Request
                </h2>
                <p className="text-xs text-slate-500">
                  Pick a doctor and briefly describe your problem.
                </p>
              </div>

              {/* Village-based doctor filter & cards */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                    <MapPin className="h-3.5 w-3.5 text-indigo-600" />
                    <span>
                      {doctorFilter === 'village' && hasVillageMatch
                        ? `Doctors in ${activeVillage}`
                        : 'All Available Doctors'}
                    </span>
                  </div>
                  <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setDoctorFilter('village')}
                      className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition ${
                        doctorFilter === 'village'
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      My Village ({villageDoctors.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDoctorFilter('all')}
                      className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition ${
                        doctorFilter === 'all'
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      All Doctors ({doctors.length})
                    </button>
                  </div>
                </div>

                {doctorFilter === 'village' && !hasVillageMatch && activeVillage.trim() && (
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900">
                    No doctor is registered in <strong>{activeVillage}</strong> yet — showing all doctors so you can still consult.
                  </div>
                )}

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {visibleDoctors.map((d) => {
                    const selected = d.id === chosenDoctor?.id;
                    const inMyVillage = doctorMatchesVillage(d, activeVillage);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setSelectedDoctorId(d.id)}
                        className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                          selected
                            ? 'border-indigo-500 bg-indigo-50/60 ring-1 ring-indigo-500/20'
                            : 'border-slate-200 bg-slate-50/40 hover:border-indigo-300'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                            <Stethoscope className="h-3.5 w-3.5 text-indigo-600" />
                            {d.name}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                              d.status === 'online'
                                ? d.isBusy
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-sky-100 text-sky-700'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {d.status === 'online' ? (d.isBusy ? 'Busy' : 'Online') : 'Offline'}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-semibold text-slate-600">
                          <span className="inline-flex items-center gap-1 text-indigo-700">
                            <Building2 className="h-3 w-3" />
                            {d.clinic}
                          </span>
                        </div>

                        <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                          {d.bio}
                        </p>

                        <div className="mt-2 flex w-full items-center justify-between text-[10px]">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                            <MapPin className="h-2.5 w-2.5" />
                            {d.village}
                            {inMyVillage && (
                              <span className="rounded bg-indigo-100 px-1.5 py-0.2 text-[9px] font-bold text-indigo-700">
                                Local
                              </span>
                            )}
                          </span>
                          <span className="font-semibold text-slate-500">
                            {d.queuedCount} waiting
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Symptom chips */}
              <div className="flex flex-wrap gap-1.5">
                {SYMPTOM_CHIPS.map((chip) => {
                  const active = form.symptomCategory === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, symptomCategory: chip }))}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                        active
                          ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>

              <div>
                <textarea
                  rows={2}
                  required
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Describe your symptoms (e.g., cold and sore throat since yesterday)..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
                />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="relative">
                  <MapPin className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={form.village}
                    onChange={(e) => setForm((f) => ({ ...f, village: e.target.value }))}
                    placeholder="Village"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-2.5 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
                <input
                  type="number"
                  min="0"
                  max="120"
                  value={form.age}
                  onChange={(e) => setForm((f) => ({ ...f, age: e.target.value }))}
                  placeholder="Age"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                />
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="Phone (optional)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-600/20 transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {submitting
                  ? 'Sending...'
                  : chosenDoctor?.status === 'offline'
                    ? `Queue Request with ${chosenDoctor.name}`
                    : `Send Request to ${chosenDoctor?.name || 'Doctor'}`}
              </button>
            </form>

            {/* Compact side summary */}
            <aside className="space-y-3 lg:col-span-4">
              <div className="rounded-2xl bg-[#14172b] p-4 text-white shadow-md shadow-indigo-950/15">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                  FIFO Queue
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-3xl font-extrabold text-white">
                    {chosenDoctor?.queuedCount ?? 0}
                  </span>
                  <span className="text-xs text-slate-300">waiting</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300/90">
                  {chosenDoctor?.status === 'offline'
                    ? `${chosenDoctor.name} is offline. Requests queue fairly in order.`
                    : chosenDoctor?.isBusy
                      ? 'Doctor is with another patient. One request at a time.'
                      : 'Doctor is free and will be notified right away.'}
                </p>
              </div>

              {pastRequests[0]?.prescription && (
                <PrescriptionCard prescription={pastRequests[0].prescription} compact />
              )}
            </aside>
          </div>
        )}
      </main>

      <VideoCallModal
        socket={socketRef.current}
        requestId={currentReq?.id}
        role="patient"
        peerName={callDoctorName}
        callState={callState}
        onAccept={handleAcceptCall}
        onReject={handleRejectCall}
        onHangup={handleHangupCall}
      />
    </div>
  );
}
