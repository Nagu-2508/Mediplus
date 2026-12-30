import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import QRCode from 'qrcode';
import { Server } from 'socket.io';
import {
  UPLOADS_DIR,
  loginUser,
  registerUser,
  getUserByToken,
  deleteSession,
  listDoctors,
  getDoctorSnapshot,
  getPatientSnapshot,
  setDoctorStatus,
  updateDoctorProfile,
  createPatientRequest,
  cancelPatientRequest,
  acceptRequest,
  declineRequest,
  endConsultation,
  addMessage,
  getMessages,
  canUserAccessRequest,
  createPrescription,
  getPrescriptionByCode,
  listPrescriptions,
  markPrescriptionDispensed,
  getState,
} from './store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = process.env.PORT || 4000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'PUT'],
  },
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

// Multer config for IRL paper prescription photos
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.jpg').toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic'].includes(ext)
      ? ext
      : '.jpg';
    cb(null, `rx-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed for prescription photos.'));
    }
  },
});

// ---------- Auth Middleware ----------

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return req.headers['x-auth-token'] || null;
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  const user = getUserByToken(token);
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Please log in to continue.' });
  }
  req.user = user;
  req.authToken = token;
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ ok: false, error: 'Please log in to continue.' });
    }
    if (req.user.role !== role) {
      return res.status(403).json({
        ok: false,
        error: `This action requires a ${role} account.`,
      });
    }
    next();
  };
}

// ---------- Broadcast helpers ----------

function broadcastSnapshots({ doctorId = null, notifyDoctorRequest = null } = {}) {
  // Update affected doctor room(s)
  const doctors = listDoctors();
  const targetDocIds = doctorId ? [doctorId] : doctors.map((d) => d.id);
  for (const dId of targetDocIds) {
    const snap = getDoctorSnapshot(dId);
    if (snap) io.to(`doctor:${dId}`).emit('doctor:state', snap);
  }

  // Update every connected patient room
  const seenPatients = new Set();
  for (const s of io.sockets.sockets.values()) {
    if (s.data?.patientId && !seenPatients.has(s.data.patientId)) {
      seenPatients.add(s.data.patientId);
      io.to(`patient:${s.data.patientId}`).emit(
        'patient:state',
        getPatientSnapshot(s.data.patientId)
      );
    }
  }

  // Broadcast public directory status update
  io.emit('doctors:updated', { doctors });

  if (notifyDoctorRequest && notifyDoctorRequest.doctorId) {
    io.to(`doctor:${notifyDoctorRequest.doctorId}`).emit(
      'doctor:incoming_request',
      notifyDoctorRequest
    );
  }
}

// ---------- Public Health & Auth Endpoints ----------

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.get('/api/doctors', (req, res) => {
  const village = req.query.village ? String(req.query.village) : '';
  res.json({ ok: true, doctors: listDoctors(village) });
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { role, username, password } = req.body || {};
    const result = loginUser({ role, username, password });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(401).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/register', (req, res) => {
  try {
    const result = registerUser(req.body || {});
    broadcastSnapshots();
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ ok: true, user: req.user });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractToken(req);
  deleteSession(token);
  res.json({ ok: true });
});

// ---------- Doctor REST API (Auth + Doctor Role Required) ----------

app.get('/api/doctor/state', requireAuth, requireRole('doctor'), (req, res) => {
  res.json(getDoctorSnapshot(req.user.id));
});

app.patch('/api/doctor/status', requireAuth, requireRole('doctor'), (req, res) => {
  try {
    const { status } = req.body || {};
    const result = setDoctorStatus(req.user.id, status);
    broadcastSnapshots({
      doctorId: req.user.id,
      notifyDoctorRequest: result.dispatched,
    });
    res.json({
      ok: true,
      ...getDoctorSnapshot(req.user.id),
      dispatched: result.dispatched,
    });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.patch('/api/doctor/profile', requireAuth, requireRole('doctor'), (req, res) => {
  try {
    const doc = updateDoctorProfile(req.user.id, req.body || {});
    broadcastSnapshots({ doctorId: req.user.id });
    res.json({ ok: true, doctor: doc });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/doctor/requests/:id/accept', requireAuth, requireRole('doctor'), (req, res) => {
  try {
    const accepted = acceptRequest(req.user.id, req.params.id);
    io.to(`patient:${accepted.patientId}`).emit('consultation:accepted', accepted);
    io.to(`chat:${accepted.id}`).emit('chat:history', getMessages(accepted.id));
    broadcastSnapshots({ doctorId: req.user.id });
    res.json({ ok: true, request: accepted });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/doctor/requests/:id/decline', requireAuth, requireRole('doctor'), (req, res) => {
  try {
    const { reason } = req.body || {};
    const { request, dispatched } = declineRequest(req.user.id, req.params.id, reason);
    io.to(`patient:${request.patientId}`).emit('consultation:declined', request);
    broadcastSnapshots({ doctorId: req.user.id, notifyDoctorRequest: dispatched });
    res.json({ ok: true, request, dispatched });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/doctor/requests/:id/end', requireAuth, requireRole('doctor'), (req, res) => {
  try {
    const { summary } = req.body || {};
    const { request, dispatched } = endConsultation(req.user.id, req.params.id, summary);
    io.to(`chat:${request.id}`).emit('consultation:ended', request);
    io.to(`patient:${request.patientId}`).emit('consultation:ended', request);
    io.to(`chat:${request.id}`).emit('call:end', { requestId: request.id, reason: 'ended' });
    broadcastSnapshots({ doctorId: req.user.id, notifyDoctorRequest: dispatched });
    res.json({ ok: true, request, dispatched });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post(
  '/api/doctor/requests/:id/prescription',
  requireAuth,
  requireRole('doctor'),
  upload.single('photo'),
  async (req, res) => {
    try {
      let imageUrl = '';
      if (req.file) {
        imageUrl = `/uploads/${req.file.filename}`;
      } else if (req.body?.imageDataUrl && req.body.imageDataUrl.startsWith('data:image/')) {
        const matches = req.body.imageDataUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
        if (!matches) throw new Error('Invalid image data URL.');
        const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1].toLowerCase();
        const filename = `rx-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
        const buffer = Buffer.from(matches[2], 'base64');
        fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
        imageUrl = `/uploads/${filename}`;
      } else {
        throw new Error('Please attach or capture a photo of the handwritten prescription.');
      }

      const { notes, pharmacyHint } = req.body || {};
      const { prescription, message, request } = createPrescription(req.user.id, {
        requestId: req.params.id,
        imageUrl,
        notes,
        pharmacyHint,
      });

      io.to(`chat:${request.id}`).emit('chat:message', message);
      io.to(`patient:${request.patientId}`).emit('prescription:received', prescription);
      io.to(`doctor:${req.user.id}`).emit('prescription:sent', prescription);
      io.emit('pharmacy:updated', prescription);
      broadcastSnapshots({ doctorId: req.user.id });

      res.status(201).json({ ok: true, prescription, message, request });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  }
);

// ---------- Patient REST API (Auth + Patient Role Required) ----------

app.get('/api/patient/state', requireAuth, requireRole('patient'), (req, res) => {
  res.json(getPatientSnapshot(req.user.id));
});

app.post('/api/patient/requests', requireAuth, requireRole('patient'), (req, res) => {
  try {
    const { request, dispatched, doctorId } = createPatientRequest(req.user, req.body || {});
    broadcastSnapshots({ doctorId, notifyDoctorRequest: dispatched });
    res.status(201).json({ ok: true, request });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/patient/requests/:id/cancel', requireAuth, requireRole('patient'), (req, res) => {
  try {
    const { request, dispatched, doctorId } = cancelPatientRequest(req.params.id, req.user.id);
    broadcastSnapshots({ doctorId, notifyDoctorRequest: dispatched });
    res.json({ ok: true, request });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/api/consultations/:id/messages', requireAuth, (req, res) => {
  if (!canUserAccessRequest(req.user, req.params.id)) {
    return res.status(403).json({ ok: false, error: 'Access denied.' });
  }
  res.json({ ok: true, messages: getMessages(req.params.id) });
});

// ---------- Pharmacy / Medical Shop Verification Endpoints ----------

app.get('/api/prescriptions', (_req, res) => {
  res.json({ ok: true, prescriptions: listPrescriptions() });
});

app.get('/api/prescriptions/:code', (req, res) => {
  const rx = getPrescriptionByCode(req.params.code);
  if (!rx) {
    return res.status(404).json({ ok: false, error: 'Prescription not found. Check the Rx code.' });
  }
  res.json({ ok: true, prescription: rx });
});

app.get('/api/prescriptions/:code/qr', async (req, res) => {
  try {
    const rx = getPrescriptionByCode(req.params.code);
    if (!rx) return res.status(404).json({ ok: false, error: 'Prescription not found.' });
    const origin = req.query.origin || `${req.protocol}://${req.get('host')}`;
    const targetUrl = `${origin}/pharmacy/${rx.code}`;
    const dataUrl = await QRCode.toDataURL(targetUrl, {
      width: 300,
      margin: 2,
      color: { dark: '#4338ca', light: '#ffffff' },
    });
    res.json({ ok: true, qrDataUrl: dataUrl, url: targetUrl });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/prescriptions/:code/dispense', (req, res) => {
  try {
    const { pharmacyName } = req.body || {};
    const rx = markPrescriptionDispensed(req.params.code, pharmacyName);
    io.to(`patient:${rx.patientId}`).emit('prescription:dispensed', rx);
    if (rx.doctorId) {
      io.to(`doctor:${rx.doctorId}`).emit('prescription:dispensed', rx);
    }
    io.emit('pharmacy:updated', rx);
    res.json({ ok: true, prescription: rx });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ---------- Socket.IO Real-Time Layer (Authenticated via Session Token) ----------

io.on('connection', (socket) => {
  const token = socket.handshake.auth?.token || null;
  const user = token ? getUserByToken(token) : null;

  if (user) {
    socket.data.userId = user.id;
    socket.data.role = user.role;
    socket.data.name = user.name;
    if (user.role === 'doctor') {
      socket.data.doctorId = user.id;
      socket.join(`doctor:${user.id}`);
      socket.emit('doctor:state', getDoctorSnapshot(user.id));
    } else if (user.role === 'patient') {
      socket.data.patientId = user.id;
      socket.join(`patient:${user.id}`);
      socket.emit('patient:state', getPatientSnapshot(user.id));
    }
  }

  // Allow authenticating after connect if token changes
  socket.on('auth:identify', ({ token: nextToken }) => {
    const u = getUserByToken(nextToken);
    if (!u) {
      socket.emit('auth:error', { error: 'Invalid session.' });
      return;
    }
    // Leave old role rooms
    if (socket.data.doctorId) socket.leave(`doctor:${socket.data.doctorId}`);
    if (socket.data.patientId) socket.leave(`patient:${socket.data.patientId}`);
    socket.data.userId = u.id;
    socket.data.role = u.role;
    socket.data.name = u.name;
    socket.data.doctorId = null;
    socket.data.patientId = null;
    if (u.role === 'doctor') {
      socket.data.doctorId = u.id;
      socket.join(`doctor:${u.id}`);
      socket.emit('doctor:state', getDoctorSnapshot(u.id));
    } else {
      socket.data.patientId = u.id;
      socket.join(`patient:${u.id}`);
      socket.emit('patient:state', getPatientSnapshot(u.id));
    }
  });

  socket.on('chat:join', ({ requestId }) => {
    if (!requestId || !socket.data.userId) return;
    const u = { id: socket.data.userId, role: socket.data.role };
    if (!canUserAccessRequest(u, requestId)) return;
    socket.join(`chat:${requestId}`);
    socket.emit('chat:history', getMessages(requestId));
  });

  socket.on('chat:send', ({ requestId, text }) => {
    try {
      if (!requestId || !text?.trim() || !socket.data.userId) return;
      const u = { id: socket.data.userId, role: socket.data.role };
      if (!canUserAccessRequest(u, requestId)) {
        socket.emit('chat:error', { error: 'Access denied.' });
        return;
      }
      const msg = addMessage({
        requestId,
        senderRole: socket.data.role,
        senderName: socket.data.name,
        text,
      });
      io.to(`chat:${requestId}`).emit('chat:message', msg);
    } catch (err) {
      socket.emit('chat:error', { error: err.message });
    }
  });

  socket.on('chat:typing', ({ requestId, isTyping }) => {
    if (!requestId || !socket.data.userId) return;
    const u = { id: socket.data.userId, role: socket.data.role };
    if (!canUserAccessRequest(u, requestId)) return;
    socket.to(`chat:${requestId}`).emit('chat:typing', {
      senderRole: socket.data.role,
      isTyping: Boolean(isTyping),
    });
  });

  // Video call signaling — STRICTLY ONLY authenticated doctor assigned to request may initiate
  socket.on('call:start', ({ requestId, mode }) => {
    if (socket.data.role !== 'doctor') {
      socket.emit('call:error', {
        error: 'Only doctors can initiate a video call.',
      });
      return;
    }
    const req = getState().requests.find(
      (r) => r.id === requestId && r.doctorId === socket.data.doctorId
    );
    if (!req || req.status !== 'active') {
      socket.emit('call:error', { error: 'No active consultation for this call.' });
      return;
    }
    io.to(`patient:${req.patientId}`).emit('call:incoming', {
      requestId,
      doctorName: socket.data.name || 'Doctor',
      mode: mode || 'webrtc',
    });
    socket.emit('call:ringing', { requestId });
  });

  socket.on('call:accept', ({ requestId }) => {
    const req = getState().requests.find((r) => r.id === requestId);
    if (!req || !canUserAccessRequest({ id: socket.data.userId, role: socket.data.role }, requestId)) return;
    io.to(`chat:${requestId}`).to(`doctor:${req.doctorId}`).emit('call:accepted', { requestId });
  });

  socket.on('call:reject', ({ requestId }) => {
    const req = getState().requests.find((r) => r.id === requestId);
    if (!req || !canUserAccessRequest({ id: socket.data.userId, role: socket.data.role }, requestId)) return;
    io.to(`chat:${requestId}`).to(`doctor:${req.doctorId}`).emit('call:rejected', { requestId });
  });

  socket.on('call:offer', ({ requestId, offer }) => {
    if (!canUserAccessRequest({ id: socket.data.userId, role: socket.data.role }, requestId)) return;
    socket.to(`chat:${requestId}`).emit('call:offer', { requestId, offer });
  });

  socket.on('call:answer', ({ requestId, answer }) => {
    if (!canUserAccessRequest({ id: socket.data.userId, role: socket.data.role }, requestId)) return;
    socket.to(`chat:${requestId}`).emit('call:answer', { requestId, answer });
  });

  socket.on('call:ice', ({ requestId, candidate }) => {
    if (!canUserAccessRequest({ id: socket.data.userId, role: socket.data.role }, requestId)) return;
    socket.to(`chat:${requestId}`).emit('call:ice', { requestId, candidate });
  });

  socket.on('call:end', ({ requestId, reason }) => {
    const req = getState().requests.find((r) => r.id === requestId);
    if (!req || !canUserAccessRequest({ id: socket.data.userId, role: socket.data.role }, requestId)) return;
    io.to(`chat:${requestId}`)
      .to(`doctor:${req.doctorId}`)
      .to(`patient:${req.patientId}`)
      .emit('call:end', { requestId, reason: reason || 'hangup' });
  });
});

// Serve built frontend in production
const DIST_DIR = path.join(__dirname, '..', 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/uploads') ||
      req.path.startsWith('/socket.io')
    ) {
      return next();
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

server.listen(PORT, () => {
  console.log(`MediPlus server running on http://localhost:${PORT}`);
});
