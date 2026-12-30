import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_DIR = path.join(__dirname, 'data');
export const UPLOADS_DIR = path.join(__dirname, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// ---------- Password Hashing (Node built-in scrypt) ----------

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function sanitizeUsername(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

function publicUser(user) {
  if (!user) return null;
  const { passwordHash: _omit, ...rest } = user;
  return rest;
}

function seedUsers() {
  const now = new Date().toISOString();
  return [
    {
      id: 'doc-1',
      role: 'doctor',
      username: 'dr.ananya',
      passwordHash: hashPassword('doctor123'),
      name: 'Dr. Ananya Rao',
      qualification: 'MBBS, MD (General Medicine)',
      specialty: 'General Medicine',
      clinic: 'MediPlus Rural PHC, Rampur',
      village: 'Rampur Village',
      bio: 'General physician working at MediPlus Rural PHC, Rampur. Treats colds, fever, infections, and everyday family health.',
      regNo: 'MCI-TG-48291',
      status: 'online', // 'online' | 'offline'
      activeConsultationId: null,
      notifiedRequestId: null,
      lastStatusChange: now,
      createdAt: now,
    },
    {
      id: 'doc-2',
      role: 'doctor',
      username: 'dr.vikram',
      passwordHash: hashPassword('doctor123'),
      name: 'Dr. Vikram Nair',
      qualification: 'MBBS, DCH (Family & Child Care)',
      specialty: 'Family & Pediatrics',
      clinic: 'MediPlus Rural CHC, Sitapur',
      village: 'Sitapur Village',
      bio: 'Family & child care doctor working at MediPlus Rural CHC, Sitapur. Focuses on pediatrics, fever, and maternal guidance.',
      regNo: 'MCI-AP-51904',
      status: 'offline',
      activeConsultationId: null,
      notifiedRequestId: null,
      lastStatusChange: now,
      createdAt: now,
    },
    {
      id: 'pat-1',
      role: 'patient',
      username: 'ramesh',
      passwordHash: hashPassword('patient123'),
      name: 'Ramesh Kumar',
      age: '34',
      gender: 'Male',
      phone: '9848011223',
      village: 'Rampur Village',
      createdAt: now,
    },
    {
      id: 'pat-2',
      role: 'patient',
      username: 'lakshmi',
      passwordHash: hashPassword('patient123'),
      name: 'Lakshmi Devi',
      age: '29',
      gender: 'Female',
      phone: '9848044556',
      village: 'Sitapur Village',
      createdAt: now,
    },
    {
      id: 'pat-3',
      role: 'patient',
      username: 'suresh',
      passwordHash: hashPassword('patient123'),
      name: 'Suresh Reddy',
      age: '42',
      gender: 'Male',
      phone: '9848077889',
      village: 'Kothapally',
      createdAt: now,
    },
  ];
}

function defaultState() {
  return {
    seq: 1,
    rxSeq: 1001,
    users: seedUsers(),
    sessions: {}, // token -> { userId, role, createdAt }
    requests: [],
    messages: {},
    prescriptions: [],
  };
}

let state = loadState();

function loadState() {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      const base = defaultState();
      const hasUsers = Array.isArray(parsed.users) && parsed.users.length > 0;
      const normalizedUsers = (hasUsers ? parsed.users : base.users).map((u) => {
        if (u.role !== 'doctor') return u;
        const seeded = base.users.find((s) => s.id === u.id || s.username === u.username);
        const clinic = u.clinic || seeded?.clinic || 'MediPlus Rural Clinic';
        const inferredVillage =
          u.village ||
          seeded?.village ||
          (clinic.includes(',') ? `${clinic.split(',').pop().trim()} Village` : 'Rampur Village');
        const bio =
          u.bio ||
          seeded?.bio ||
          `${u.specialty || 'General Medicine'} doctor working at ${clinic}.`;
        return { ...u, clinic, village: inferredVillage, bio };
      });
      return {
        ...base,
        ...parsed,
        users: normalizedUsers,
        sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
        requests: Array.isArray(parsed.requests) ? parsed.requests : [],
        messages: parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {},
        prescriptions: Array.isArray(parsed.prescriptions) ? parsed.prescriptions : [],
      };
    }
  } catch (err) {
    console.error('Failed to load db.json, resetting to defaults:', err);
  }
  const initial = defaultState();
  saveState(initial);
  return initial;
}

function saveState(next = state) {
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function generateRxCode() {
  const num = state.rxSeq++;
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `MP-${num}-${rand}`;
}

export function getState() {
  return state;
}

function findDoctor(doctorId) {
  return state.users.find((u) => u.role === 'doctor' && u.id === doctorId) || null;
}

function findPatient(patientId) {
  return state.users.find((u) => u.role === 'patient' && u.id === patientId) || null;
}

export function normalizeVillageName(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\b(village|area|town|mandal|gp|gram\s*panchayat)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesVillage(docVillage, patientVillage) {
  const a = normalizeVillageName(docVillage);
  const b = normalizeVillageName(patientVillage);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

export function publicDoctorSummary(doc) {
  if (!doc) return null;
  const queuedCount = getQueuedRequests(doc.id).length;
  const clinic = doc.clinic || 'MediPlus Rural Clinic';
  const village = doc.village || 'Rampur Village';
  const bio =
    doc.bio || `${doc.specialty || 'General Medicine'} doctor working at ${clinic}.`;
  return {
    id: doc.id,
    username: doc.username,
    name: doc.name,
    qualification: doc.qualification,
    specialty: doc.specialty || 'General Medicine',
    clinic,
    village,
    bio,
    regNo: doc.regNo,
    status: doc.status,
    isBusy: Boolean(doc.activeConsultationId || doc.notifiedRequestId),
    queuedCount,
    lastStatusChange: doc.lastStatusChange,
  };
}

export function listDoctors(villageFilter = '') {
  const all = state.users
    .filter((u) => u.role === 'doctor')
    .map(publicDoctorSummary);
  if (!villageFilter || !String(villageFilter).trim()) return all;
  return all.filter((d) => matchesVillage(d.village, villageFilter));
}

// ---------- Authentication & Sessions ----------

export function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  state.sessions[token] = {
    userId: user.id,
    role: user.role,
    createdAt: new Date().toISOString(),
  };
  saveState();
  return token;
}

export function getUserByToken(token) {
  if (!token) return null;
  const session = state.sessions[token];
  if (!session) return null;
  const user = state.users.find((u) => u.id === session.userId);
  if (!user) return null;
  return publicUser(user);
}

export function deleteSession(token) {
  if (token && state.sessions[token]) {
    delete state.sessions[token];
    saveState();
  }
}

export function loginUser({ role, username, password }) {
  if (role !== 'doctor' && role !== 'patient') {
    throw new Error('Please select whether you are a Doctor or a Patient.');
  }
  const cleanUser = sanitizeUsername(username);
  if (!cleanUser || !password) {
    throw new Error('Username and password are required.');
  }

  const user = state.users.find(
    (u) => u.username === cleanUser && u.role === role
  );
  if (!user || !verifyPassword(password, user.passwordHash)) {
    const otherRole = role === 'doctor' ? 'patient' : 'doctor';
    const existsInOther = state.users.some(
      (u) => u.username === cleanUser && u.role === otherRole
    );
    if (existsInOther) {
      throw new Error(
        `This username belongs to a ${otherRole} account. Please switch role to ${otherRole} and try again.`
      );
    }
    throw new Error('Invalid username or password.');
  }

  const token = createSession(user);
  return { token, user: publicUser(user) };
}

export function registerUser(payload) {
  const { role, username, password, name } = payload || {};
  if (role !== 'doctor' && role !== 'patient') {
    throw new Error('Please select Doctor or Patient.');
  }
  const cleanUser = sanitizeUsername(username);
  if (!cleanUser || cleanUser.length < 3) {
    throw new Error('Username must be at least 3 characters.');
  }
  if (!/^[a-z0-9._-]+$/.test(cleanUser)) {
    throw new Error('Username can only use letters, numbers, dots, underscores, or hyphens.');
  }
  if (!password || String(password).length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  if (!name || !String(name).trim()) {
    throw new Error('Full name is required.');
  }

  if (state.users.some((u) => u.username === cleanUser)) {
    throw new Error('This username is already taken. Please choose another.');
  }

  const now = new Date().toISOString();
  let user;

  if (role === 'doctor') {
    const clinic = String(payload.clinic || 'MediPlus Rural Clinic').trim();
    const village = String(payload.village || 'Rampur Village').trim();
    const specialty = String(payload.specialty || 'General Medicine').trim();
    const bio =
      String(payload.bio || '').trim() ||
      `${specialty} doctor working at ${clinic}.`;
    user = {
      id: `doc-${crypto.randomUUID().slice(0, 8)}`,
      role: 'doctor',
      username: cleanUser,
      passwordHash: hashPassword(password),
      name: String(name).trim().startsWith('Dr.')
        ? String(name).trim()
        : `Dr. ${String(name).trim()}`,
      qualification: String(payload.qualification || 'MBBS').trim(),
      specialty,
      clinic,
      village,
      bio,
      regNo: String(payload.regNo || `MCI-${Math.floor(10000 + Math.random() * 89999)}`).trim(),
      status: 'online',
      activeConsultationId: null,
      notifiedRequestId: null,
      lastStatusChange: now,
      createdAt: now,
    };
  } else {
    user = {
      id: `pat-${crypto.randomUUID().slice(0, 8)}`,
      role: 'patient',
      username: cleanUser,
      passwordHash: hashPassword(password),
      name: String(name).trim(),
      age: String(payload.age || '').trim(),
      gender: String(payload.gender || 'Not specified').trim(),
      phone: String(payload.phone || '').trim(),
      village: String(payload.village || 'Rampur Village').trim(),
      createdAt: now,
    };
  }

  state.users.push(user);
  saveState();
  const token = createSession(user);
  return { token, user: publicUser(user) };
}

// ---------- Per-Doctor FIFO Queue & Dispatch Engine ----------

export function getQueuedRequests(doctorId) {
  return state.requests
    .filter((r) => r.status === 'queued' && r.doctorId === doctorId)
    .sort((a, b) => a.seq - b.seq);
}

export function getQueuePosition(requestId, doctorId) {
  const queued = getQueuedRequests(doctorId);
  const idx = queued.findIndex((r) => r.id === requestId);
  return idx === -1 ? null : idx + 1;
}

export function serializeRequest(req) {
  if (!req) return null;
  const rx = req.prescriptionId
    ? state.prescriptions.find((p) => p.id === req.prescriptionId) || null
    : null;
  const doc = findDoctor(req.doctorId);
  const queuePosition =
    req.status === 'queued' ? getQueuePosition(req.id, req.doctorId) : null;
  return {
    ...req,
    doctorName: doc?.name || req.doctorName || 'Doctor',
    doctorClinic: doc?.clinic || '',
    queuePosition,
    prescription: rx,
  };
}

/**
 * Strict one-request-at-a-time FIFO dispatcher scoped to a specific doctor.
 */
export function dispatchNextIfReady(doctorId) {
  const doc = findDoctor(doctorId);
  if (!doc || doc.status !== 'online') return null;

  if (doc.activeConsultationId) {
    const active = state.requests.find((r) => r.id === doc.activeConsultationId);
    if (!active || active.status !== 'active') {
      doc.activeConsultationId = null;
    } else {
      return null;
    }
  }

  if (doc.notifiedRequestId) {
    const notified = state.requests.find((r) => r.id === doc.notifiedRequestId);
    if (!notified || notified.status !== 'notified') {
      doc.notifiedRequestId = null;
    } else {
      return null;
    }
  }

  const next = getQueuedRequests(doctorId)[0];
  if (!next) {
    saveState();
    return null;
  }

  next.status = 'notified';
  next.notifiedAt = new Date().toISOString();
  doc.notifiedRequestId = next.id;
  saveState();
  return serializeRequest(next);
}

export function getDoctorSnapshot(doctorId) {
  const doc = findDoctor(doctorId);
  if (!doc) return null;

  const active = doc.activeConsultationId
    ? state.requests.find((r) => r.id === doc.activeConsultationId) || null
    : null;
  const notified = doc.notifiedRequestId
    ? state.requests.find((r) => r.id === doc.notifiedRequestId) || null
    : null;
  const queued = getQueuedRequests(doctorId);
  const history = state.requests
    .filter(
      (r) =>
        r.doctorId === doctorId &&
        (r.status === 'completed' || r.status === 'declined')
    )
    .sort((a, b) => new Date(b.endedAt || b.createdAt) - new Date(a.endedAt || a.createdAt))
    .slice(0, 50)
    .map(serializeRequest);

  return {
    doctor: publicUser(doc),
    activeRequest: serializeRequest(active),
    notifiedRequest: serializeRequest(notified),
    queuedCount: queued.length,
    queueSummary: queued.map((r, i) => ({
      id: r.id,
      queuePosition: i + 1,
      seq: r.seq,
      symptomCategory: r.symptomCategory,
      urgency: r.urgency,
      village: r.village,
      createdAt: r.createdAt,
      patientInitial: (r.patientName || 'P').trim().charAt(0).toUpperCase(),
    })),
    history,
    messagesByRequest: active ? { [active.id]: state.messages[active.id] || [] } : {},
  };
}

export function getPatientSnapshot(patientId) {
  const patient = findPatient(patientId);
  const mine = state.requests
    .filter((r) => r.patientId === patientId)
    .sort((a, b) => b.seq - a.seq)
    .map(serializeRequest);

  const current =
    mine.find(
      (r) => r.status === 'active' || r.status === 'notified' || r.status === 'queued'
    ) || null;

  const doctors = listDoctors();
  const selectedDoctor = current
    ? doctors.find((d) => d.id === current.doctorId) || doctors[0] || null
    : doctors[0] || null;

  return {
    patient: publicUser(patient),
    doctors,
    doctor: selectedDoctor,
    queuedTotal: selectedDoctor ? selectedDoctor.queuedCount : 0,
    currentRequest: current,
    currentMessages: current ? state.messages[current.id] || [] : [],
    pastRequests: mine.filter(
      (r) =>
        r.status === 'completed' ||
        r.status === 'declined' ||
        r.status === 'cancelled'
    ),
  };
}

export function setDoctorStatus(doctorId, newStatus) {
  if (newStatus !== 'online' && newStatus !== 'offline') {
    throw new Error('Status must be "online" or "offline"');
  }
  const doc = findDoctor(doctorId);
  if (!doc) throw new Error('Doctor account not found.');

  doc.status = newStatus;
  doc.lastStatusChange = new Date().toISOString();
  saveState();

  let dispatched = null;
  if (newStatus === 'online') {
    dispatched = dispatchNextIfReady(doctorId);
  }
  return { doctor: publicUser(doc), dispatched };
}

export function updateDoctorProfile(
  doctorId,
  { name, clinic, village, bio, qualification, specialty, regNo }
) {
  const doc = findDoctor(doctorId);
  if (!doc) throw new Error('Doctor account not found.');
  if (name && name.trim()) doc.name = name.trim();
  if (clinic && clinic.trim()) doc.clinic = clinic.trim();
  if (village && village.trim()) doc.village = village.trim();
  if (bio !== undefined) {
    doc.bio =
      String(bio).trim() ||
      `${doc.specialty || 'General Medicine'} doctor working at ${doc.clinic}.`;
  }
  if (qualification && qualification.trim()) doc.qualification = qualification.trim();
  if (specialty && specialty.trim()) doc.specialty = specialty.trim();
  if (regNo && regNo.trim()) doc.regNo = regNo.trim();
  saveState();
  return publicUser(doc);
}

export function createPatientRequest(patientUser, payload) {
  const {
    doctorId,
    age,
    gender,
    phone,
    village,
    symptomCategory,
    description,
    urgency = 'normal',
  } = payload || {};

  if (!description?.trim()) {
    throw new Error('Please describe your health problem.');
  }

  const targetDoctor =
    (doctorId && findDoctor(doctorId)) ||
    state.users.find((u) => u.role === 'doctor') ||
    null;

  if (!targetDoctor) {
    throw new Error('Selected doctor not found.');
  }

  const existingOpen = state.requests.find(
    (r) =>
      r.patientId === patientUser.id &&
      (r.status === 'queued' || r.status === 'notified' || r.status === 'active')
  );
  if (existingOpen) {
    throw new Error('You already have an active or queued consultation request.');
  }

  // Update patient profile details gently if provided
  const storedPatient = findPatient(patientUser.id);
  if (storedPatient) {
    if (age !== undefined && String(age).trim()) storedPatient.age = String(age).trim();
    if (gender) storedPatient.gender = String(gender).trim();
    if (phone !== undefined && String(phone).trim()) storedPatient.phone = String(phone).trim();
    if (village !== undefined && String(village).trim()) storedPatient.village = String(village).trim();
  }

  const now = new Date().toISOString();
  const req = {
    id: `req-${crypto.randomUUID().slice(0, 8)}`,
    seq: state.seq++,
    patientId: patientUser.id,
    patientName: patientUser.name,
    doctorId: targetDoctor.id,
    doctorName: targetDoctor.name,
    age: String(age ?? storedPatient?.age ?? '').trim(),
    gender: gender || storedPatient?.gender || 'Not specified',
    phone: String(phone ?? storedPatient?.phone ?? '').trim(),
    village: String(village ?? storedPatient?.village ?? 'Rampur Area').trim(),
    symptomCategory: symptomCategory || 'General Consultation',
    description: description.trim(),
    urgency: urgency === 'urgent' ? 'urgent' : 'normal',
    status: 'queued',
    createdAt: now,
    queuedReason:
      targetDoctor.status === 'offline'
        ? 'doctor_offline'
        : targetDoctor.activeConsultationId || targetDoctor.notifiedRequestId
          ? 'doctor_busy'
          : 'dispatching',
    notifiedAt: null,
    acceptedAt: null,
    endedAt: null,
    prescriptionId: null,
    chatActive: false,
  };

  state.requests.push(req);
  state.messages[req.id] = [];
  saveState();

  const dispatched = dispatchNextIfReady(targetDoctor.id);
  const fresh = state.requests.find((r) => r.id === req.id);
  return {
    request: serializeRequest(fresh),
    dispatched,
    doctorId: targetDoctor.id,
  };
}

export function cancelPatientRequest(requestId, patientId) {
  const req = state.requests.find((r) => r.id === requestId && r.patientId === patientId);
  if (!req) throw new Error('Request not found.');
  if (req.status !== 'queued' && req.status !== 'notified') {
    throw new Error('Only waiting requests can be cancelled.');
  }

  const doc = findDoctor(req.doctorId);
  const wasNotified = req.status === 'notified';
  req.status = 'cancelled';
  req.endedAt = new Date().toISOString();

  if (wasNotified && doc && doc.notifiedRequestId === req.id) {
    doc.notifiedRequestId = null;
  }
  saveState();

  const dispatched = wasNotified && doc ? dispatchNextIfReady(doc.id) : null;
  return { request: serializeRequest(req), dispatched, doctorId: req.doctorId };
}

export function acceptRequest(doctorId, requestId) {
  const doc = findDoctor(doctorId);
  if (!doc) throw new Error('Doctor not found.');
  const req = state.requests.find((r) => r.id === requestId && r.doctorId === doctorId);
  if (!req) throw new Error('Request not found for your account.');
  if (doc.activeConsultationId && doc.activeConsultationId !== requestId) {
    throw new Error('Finish the current consultation before accepting another request.');
  }
  if (req.status !== 'notified') {
    throw new Error('This request is not currently awaiting acceptance.');
  }

  const now = new Date().toISOString();
  req.status = 'active';
  req.acceptedAt = now;
  req.chatActive = true;
  doc.notifiedRequestId = null;
  doc.activeConsultationId = req.id;

  if (!state.messages[req.id]) state.messages[req.id] = [];
  state.messages[req.id].push({
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    requestId: req.id,
    senderRole: 'system',
    senderName: 'MediPlus',
    type: 'system',
    text: `${doc.name} accepted the request. Live chat is now open.`,
    createdAt: now,
  });

  saveState();
  return serializeRequest(req);
}

export function declineRequest(doctorId, requestId, reason = '') {
  const doc = findDoctor(doctorId);
  if (!doc) throw new Error('Doctor not found.');
  const req = state.requests.find((r) => r.id === requestId && r.doctorId === doctorId);
  if (!req) throw new Error('Request not found for your account.');
  if (req.status !== 'notified') {
    throw new Error('This request is not currently awaiting response.');
  }

  req.status = 'declined';
  req.declineReason = reason?.trim() || 'Doctor unavailable for this case.';
  req.endedAt = new Date().toISOString();
  if (doc.notifiedRequestId === req.id) {
    doc.notifiedRequestId = null;
  }
  saveState();

  const dispatched = dispatchNextIfReady(doctorId);
  return { request: serializeRequest(req), dispatched };
}

export function endConsultation(doctorId, requestId, summary = '') {
  const doc = findDoctor(doctorId);
  if (!doc) throw new Error('Doctor not found.');
  const req = state.requests.find((r) => r.id === requestId && r.doctorId === doctorId);
  if (!req) throw new Error('Request not found for your account.');
  if (req.status !== 'active') {
    throw new Error('Only an active consultation can be ended.');
  }

  const now = new Date().toISOString();
  req.status = 'completed';
  req.chatActive = false;
  req.endedAt = now;
  if (summary?.trim()) req.doctorSummary = summary.trim();

  if (!state.messages[req.id]) state.messages[req.id] = [];
  state.messages[req.id].push({
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    requestId: req.id,
    senderRole: 'system',
    senderName: 'MediPlus',
    type: 'system',
    text: req.prescriptionId
      ? 'Consultation ended by doctor. You can show your prescription photo & QR code at any local medical shop.'
      : 'Consultation ended by doctor. Thank you for using MediPlus.',
    createdAt: now,
  });

  if (doc.activeConsultationId === req.id) {
    doc.activeConsultationId = null;
  }
  saveState();

  const dispatched = dispatchNextIfReady(doctorId);
  return { request: serializeRequest(req), dispatched };
}

export function addMessage({ requestId, senderRole, senderName, text, type = 'text', prescription = null }) {
  const req = state.requests.find((r) => r.id === requestId);
  if (!req) throw new Error('Consultation not found.');
  if (req.status !== 'active' && type !== 'system') {
    throw new Error('Chat is closed for this consultation.');
  }
  if (!state.messages[requestId]) state.messages[requestId] = [];

  const doc = findDoctor(req.doctorId);
  const msg = {
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    requestId,
    senderRole,
    senderName: senderName || (senderRole === 'doctor' ? doc?.name || 'Doctor' : req.patientName),
    type,
    text: text?.trim() || '',
    prescription,
    createdAt: new Date().toISOString(),
  };

  state.messages[requestId].push(msg);
  saveState();
  return msg;
}

export function getMessages(requestId) {
  return state.messages[requestId] || [];
}

export function canUserAccessRequest(user, requestId) {
  if (!user) return false;
  const req = state.requests.find((r) => r.id === requestId);
  if (!req) return false;
  if (user.role === 'doctor') return req.doctorId === user.id;
  if (user.role === 'patient') return req.patientId === user.id;
  return false;
}

export function createPrescription(doctorId, { requestId, imageUrl, notes, pharmacyHint }) {
  const doc = findDoctor(doctorId);
  if (!doc) throw new Error('Doctor not found.');
  const req = state.requests.find((r) => r.id === requestId && r.doctorId === doctorId);
  if (!req) throw new Error('Consultation not found for your account.');
  if (req.status !== 'active') {
    throw new Error('Prescriptions can only be sent during an active consultation.');
  }

  const now = new Date().toISOString();
  const rx = {
    id: `rx-${crypto.randomUUID().slice(0, 8)}`,
    code: generateRxCode(),
    requestId: req.id,
    patientId: req.patientId,
    patientName: req.patientName,
    patientAge: req.age,
    patientGender: req.gender,
    patientVillage: req.village,
    patientPhone: req.phone,
    symptomCategory: req.symptomCategory,
    doctorId: doc.id,
    doctorName: doc.name,
    doctorQualification: doc.qualification,
    doctorRegNo: doc.regNo,
    clinic: doc.clinic,
    imageUrl,
    notes: notes?.trim() || '',
    pharmacyHint: pharmacyHint?.trim() || '',
    issuedAt: now,
    dispensed: false,
    dispensedAt: null,
    dispensedBy: null,
  };

  state.prescriptions.push(rx);
  req.prescriptionId = rx.id;

  const msg = addMessage({
    requestId: req.id,
    senderRole: 'doctor',
    senderName: doc.name,
    type: 'prescription',
    text: notes?.trim() || 'Doctor has sent your handwritten paper prescription photo.',
    prescription: rx,
  });

  saveState();
  return { prescription: rx, message: msg, request: serializeRequest(req) };
}

export function getPrescriptionByCode(code) {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  return (
    state.prescriptions.find(
      (p) => p.code.toUpperCase() === normalized || p.id.toUpperCase() === normalized
    ) || null
  );
}

export function listPrescriptions() {
  return [...state.prescriptions].sort(
    (a, b) => new Date(b.issuedAt) - new Date(a.issuedAt)
  );
}

export function markPrescriptionDispensed(code, pharmacyName = 'Local Medical Shop') {
  const rx = getPrescriptionByCode(code);
  if (!rx) throw new Error('Prescription not found.');
  if (rx.dispensed) return rx;
  rx.dispensed = true;
  rx.dispensedAt = new Date().toISOString();
  rx.dispensedBy = pharmacyName?.trim() || 'Local Medical Shop';
  saveState();
  return rx;
}
