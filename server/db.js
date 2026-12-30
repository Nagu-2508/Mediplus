import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Supports custom mount path via DATA_DIR (e.g. /var/data on a Render Persistent Disk)
export const DATA_DIR = path.resolve(
  (process.env.DATA_DIR || '').trim() || path.join(__dirname, 'data')
);
export const UPLOADS_DIR = path.join(__dirname, 'uploads');
const LEGACY_DB_PATH = path.join(__dirname, 'data', 'db.json');
const SQLITE_PATH = path.join(DATA_DIR, 'mediplus.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

let pool = null;
let sqliteDb = null;
let mode = 'sqlite'; // 'postgres' | 'sqlite'
let writeQueue = Promise.resolve();

function buildPoolConfig(connectionString) {
  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1') ||
    process.env.PGSSLMODE === 'disable';

  return {
    connectionString,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  };
}

function guessMimeType(filename) {
  const ext = path.extname(filename).toLowerCase();
  const map = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.heic': 'image/heic',
  };
  return map[ext] || 'image/jpeg';
}

export function getDbMode() {
  return mode;
}

export function getDbPath() {
  return mode === 'sqlite' ? SQLITE_PATH : null;
}

export async function initDatabase() {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (databaseUrl) {
    pool = new Pool(buildPoolConfig(databaseUrl));

    await pool.query(`
      CREATE TABLE IF NOT EXISTS mediplus_state (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS mediplus_images (
        filename TEXT PRIMARY KEY,
        mime_type TEXT NOT NULL,
        data BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    mode = 'postgres';
    console.log('[DB] Connected to PostgreSQL.');
    return mode;
  }

  // Default: zero-config local SQLite database file via Node's built-in node:sqlite
  const { DatabaseSync } = await import('node:sqlite');
  sqliteDb = new DatabaseSync(SQLITE_PATH);
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA busy_timeout = 5000;');
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS mediplus_state (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS mediplus_images (
      filename TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL,
      data BLOB NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // One-time migration from legacy db.json & uploads/ if SQLite DB is brand new
  const existingRow = sqliteDb
    .prepare('SELECT id FROM mediplus_state WHERE id = ?')
    .get('main');

  if (!existingRow && fs.existsSync(LEGACY_DB_PATH)) {
    try {
      const legacyRaw = fs.readFileSync(LEGACY_DB_PATH, 'utf8');
      JSON.parse(legacyRaw); // validate JSON before migrating
      sqliteDb
        .prepare(
          `INSERT INTO mediplus_state (id, data, updated_at)
           VALUES ('main', ?, ?)`
        )
        .run(legacyRaw, new Date().toISOString());
      console.log(`[DB] Migrated legacy db.json into SQLite (${SQLITE_PATH}).`);
    } catch (err) {
      console.warn('[DB] Could not migrate legacy db.json:', err.message);
    }
  }

  // One-time copy of any existing disk uploads into SQLite BLOB table
  if (fs.existsSync(UPLOADS_DIR)) {
    const insertImg = sqliteDb.prepare(
      `INSERT OR IGNORE INTO mediplus_images (filename, mime_type, data, created_at)
       VALUES (?, ?, ?, ?)`
    );
    for (const file of fs.readdirSync(UPLOADS_DIR)) {
      const fullPath = path.join(UPLOADS_DIR, file);
      if (fs.statSync(fullPath).isFile()) {
        const buf = fs.readFileSync(fullPath);
        insertImg.run(file, guessMimeType(file), buf, new Date().toISOString());
      }
    }
  }

  mode = 'sqlite';
  console.log(`[DB] Using local SQLite database: ${SQLITE_PATH}`);
  return mode;
}

export async function loadRawState() {
  if (mode === 'postgres' && pool) {
    const res = await pool.query('SELECT data FROM mediplus_state WHERE id = $1', ['main']);
    return res.rows[0]?.data || null;
  }

  if (mode === 'sqlite' && sqliteDb) {
    const row = sqliteDb
      .prepare('SELECT data FROM mediplus_state WHERE id = ?')
      .get('main');
    if (!row?.data) return null;
    try {
      return JSON.parse(row.data);
    } catch (err) {
      console.error('[DB] Failed to parse SQLite state JSON:', err.message);
      return null;
    }
  }

  return null;
}

export function persistRawState(stateSnapshot) {
  const payload = JSON.stringify(stateSnapshot);

  if (mode === 'postgres' && pool) {
    writeQueue = writeQueue
      .then(() =>
        pool.query(
          `INSERT INTO mediplus_state (id, data, updated_at)
           VALUES ('main', $1::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
          [payload]
        )
      )
      .catch((err) => {
        console.error('[DB] Failed to persist state to PostgreSQL:', err.message);
      });
    return writeQueue;
  }

  if (mode === 'sqlite' && sqliteDb) {
    try {
      sqliteDb
        .prepare(
          `INSERT INTO mediplus_state (id, data, updated_at)
           VALUES ('main', ?, ?)
           ON CONFLICT (id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
        )
        .run(payload, new Date().toISOString());
    } catch (err) {
      console.error('[DB] Failed to persist state to SQLite:', err.message);
    }
  }

  return Promise.resolve();
}

export async function savePrescriptionImage(filename, mimeType, buffer) {
  const safeName = path.basename(filename);
  const type = mimeType || guessMimeType(safeName);

  if (mode === 'postgres' && pool) {
    await pool.query(
      `INSERT INTO mediplus_images (filename, mime_type, data)
       VALUES ($1, $2, $3)
       ON CONFLICT (filename) DO UPDATE SET mime_type = EXCLUDED.mime_type, data = EXCLUDED.data`,
      [safeName, type, buffer]
    );
    return `/uploads/${safeName}`;
  }

  if (mode === 'sqlite' && sqliteDb) {
    sqliteDb
      .prepare(
        `INSERT INTO mediplus_images (filename, mime_type, data, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (filename) DO UPDATE SET mime_type = excluded.mime_type, data = excluded.data`
      )
      .run(safeName, type, buffer, new Date().toISOString());
    return `/uploads/${safeName}`;
  }

  fs.writeFileSync(path.join(UPLOADS_DIR, safeName), buffer);
  return `/uploads/${safeName}`;
}

export async function getPrescriptionImage(filename) {
  const safeName = path.basename(filename);

  if (mode === 'postgres' && pool) {
    const res = await pool.query(
      'SELECT mime_type, data FROM mediplus_images WHERE filename = $1',
      [safeName]
    );
    if (!res.rows[0]) return null;
    return { mimeType: res.rows[0].mime_type, data: res.rows[0].data };
  }

  if (mode === 'sqlite' && sqliteDb) {
    const row = sqliteDb
      .prepare('SELECT mime_type, data FROM mediplus_images WHERE filename = ?')
      .get(safeName);
    if (!row) return null;
    return {
      mimeType: row.mime_type,
      data: Buffer.from(row.data),
    };
  }

  const fullPath = path.join(UPLOADS_DIR, safeName);
  if (!fs.existsSync(fullPath)) return null;
  return {
    mimeType: guessMimeType(safeName),
    data: fs.readFileSync(fullPath),
  };
}

export async function flushDatabase() {
  await writeQueue;
}

export async function closeDatabase() {
  await writeQueue;
  if (sqliteDb) {
    try {
      sqliteDb.close();
    } catch {
      // ignore close errors
    }
    sqliteDb = null;
  }
  if (pool) {
    await pool.end();
    pool = null;
  }
}
