// Server-side PIN-Authenticated Cloud Sync Engine (No Google / No Email-Password required)
// Supports:
//  1. PostgreSQL (Vercel Storage Neon/Postgres, Supabase, Cloud SQL via POSTGRES_URL / DATABASE_URL)
//  2. Persistent local JSON storage on Node/Express (server.ts) when no Postgres URL is set
// Security:
//  - Verifies caller server-side via HMAC-SHA256 Bearer session token, Firebase ID token, or timing-safe PIN hash
//  - Strict per-(IP, volunteerId) brute-force rate limiting (5 failed attempts / 15 min -> 429)
//  - Server-enforced RBAC: sensitive accounting/archive shards restricted to authorized operators/dirigenti/admin
//  - Parameterized SQL queries only, strict shard ID whitelist, non-destructive merge semantics

import type { IncomingMessage, ServerResponse } from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import {
  applyStrictCors,
  getFirebaseConfig,
  issuePinSyncSessionToken,
  readJsonBody,
  verifyAdminPinHashOnServer,
  verifyApiCaller,
  verifyPinSyncSessionToken,
} from './apiAuth.js';

export const ALLOWED_PIN_SYNC_SHARDS = [
  'mission',
  'volontari',
  'servizi',
  'turni',
  'bacheca',
  'magazzino',
  'timbrature',
  'indirizzi',
  'checklists',
  'config',
] as const;

export type PinSyncShardId = (typeof ALLOWED_PIN_SYNC_SHARDS)[number];

const ALLOWED_SHARD_SET = new Set<string>(ALLOWED_PIN_SYNC_SHARDS);
const VOLUNTEER_SAFE_SHARD_SET = new Set<string>(['mission', 'turni', 'bacheca', 'indirizzi']);

export type PinSyncStorageMode = 'postgres' | 'file' | 'unconfigured';
export type PinSyncAccessLevel = 'operator' | 'volunteer' | 'none';

export interface PinSyncAuthContext {
  authorized: boolean;
  accessLevel: PinSyncAccessLevel;
  actorId: string;
  actorName: string;
  method: 'session_token' | 'firebase' | 'pin_volunteer' | 'admin_pin' | 'none';
  reason?: string;
  rateLimited?: boolean;
}

interface StoredShardRecord {
  shardId: PinSyncShardId;
  version: number;
  payload: Record<string, any>;
  updatedBy: string;
  updatedAt: string;
}

interface RosterIdentity {
  id: string;
  nome: string;
  cognome: string;
  qualifica: string;
  pinHash: string;
  approvato: boolean;
  profiloCentrale: boolean;
  caricaConsiglioDirettivo: string;
  hasMacroAccess: boolean;
  bloccatoPerTentativi: boolean;
}

const MAX_PAYLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

function getPostgresConnectionString(): string {
  return (
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.NEON_DATABASE_URL ||
    process.env.NEON_URL ||
    process.env.STORAGE_URL ||
    ''
  ).trim();
}

export function getPinSyncStorageMode(): PinSyncStorageMode {
  if (getPostgresConnectionString()) return 'postgres';
  if (process.env.VERCEL === '1' || process.env.VERCEL === 'true') return 'unconfigured';
  return 'file';
}

// ============================================================================
// Rate Limiting (Brute-force guard for 4-digit PIN verification)
// ============================================================================
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_FAILURES = 5;
const failedAttemptTracker = new Map<string, { count: number; resetAtMs: number }>();

function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return String(req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function isRateLimited(ip: string, actorKey: string): boolean {
  const key = `${ip}|${actorKey}`;
  const rec = failedAttemptTracker.get(key);
  if (!rec) return false;
  if (Date.now() > rec.resetAtMs) {
    failedAttemptTracker.delete(key);
    return false;
  }
  return rec.count >= RATE_LIMIT_MAX_FAILURES;
}

function recordFailedAttempt(ip: string, actorKey: string): void {
  const key = `${ip}|${actorKey}`;
  const now = Date.now();
  const existing = failedAttemptTracker.get(key);
  if (!existing || now > existing.resetAtMs) {
    failedAttemptTracker.set(key, { count: 1, resetAtMs: now + RATE_LIMIT_WINDOW_MS });
  } else {
    existing.count += 1;
  }
  if (failedAttemptTracker.size > 1000) {
    const oldest = failedAttemptTracker.keys().next().value;
    if (oldest) failedAttemptTracker.delete(oldest);
  }
}

function clearFailedAttempts(ip: string, actorKey: string): void {
  failedAttemptTracker.delete(`${ip}|${actorKey}`);
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function buildPinHashServer(volunteerId: string, pin: string): string {
  const cleanId = String(volunteerId || '').trim();
  const cleanPin = String(pin || '').trim();
  if (!cleanId || !cleanPin) return '';
  return crypto
    .createHash('sha256')
    .update(`pin:${cleanId}:${cleanPin}`)
    .digest('hex');
}

// ============================================================================
// HMAC-SHA256 Signed Bearer Session Token (shared via ./apiAuth.js)
// ============================================================================
function verifySessionToken(rawToken: string): PinSyncAuthContext | null {
  return verifyPinSyncSessionToken(rawToken);
}

// ============================================================================
// Persistent Storage Layer (PostgreSQL + Local File Fallback for Node/Express)
// ============================================================================
let pgPool: Pool | null = null;
let pgSchemaReady: Promise<void> | null = null;

function buildPgPoolConfig(connStr: string, maxPool = 5) {
  const isLocal =
    connStr.includes('localhost') ||
    connStr.includes('127.0.0.1') ||
    connStr.includes('sslmode=disable');
  const requireStrictSsl =
    process.env.POSTGRES_SSL_STRICT === 'true' ||
    connStr.includes('sslmode=verify-full') ||
    connStr.includes('sslmode=verify-ca');

  let cleanConnStr = connStr;
  if (!isLocal && !requireStrictSsl) {
    try {
      const u = new URL(connStr);
      const sm = (u.searchParams.get('sslmode') || '').toLowerCase();
      if (sm === 'require' || sm === 'prefer' || sm === 'allow') {
        u.searchParams.delete('sslmode');
        cleanConnStr = u.toString();
      }
    } catch {}
  }

  return {
    connectionString: cleanConnStr,
    max: maxPool,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 15_000,
    ...(isLocal
      ? {}
      : { ssl: requireStrictSsl ? true : { rejectUnauthorized: false } }),
  };
}

function isTransientPgError(err: any): boolean {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'ETIMEDOUT' ||
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    code === '57P01' ||
    code === '57P03' ||
    msg.includes('timeout') ||
    msg.includes('connection terminated') ||
    msg.includes('the database system is starting up')
  );
}

async function queryPgWithRetry<T = any>(pool: Pool, sql: string, params: any[] = []): Promise<T> {
  try {
    return (await pool.query(sql, params)) as T;
  } catch (err: any) {
    if (isTransientPgError(err)) {
      await new Promise((r) => setTimeout(r, 450));
      return (await pool.query(sql, params)) as T;
    }
    throw err;
  }
}

function getPgPool(): Pool | null {
  const connStr = getPostgresConnectionString();
  if (!connStr) return null;
  if (!pgPool) {
    const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';
    pgPool = new Pool(buildPgPoolConfig(connStr, isVercel ? 2 : 5));
    pgPool.on('error', (err) => {
      console.warn('[PinSync] Postgres idle pool error:', err?.message || err);
    });
  }
  return pgPool;
}

async function ensurePgSchema(pool: Pool): Promise<void> {
  if (!pgSchemaReady) {
    pgSchemaReady = queryPgWithRetry(
      pool,
      `CREATE TABLE IF NOT EXISTS croce_oro_sync_shards (
        shard_id TEXT PRIMARY KEY,
        version BIGINT NOT NULL DEFAULT 1,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_by TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`
    )
      .then(() => undefined)
      .catch((err) => {
        pgSchemaReady = null;
        throw err;
      });
  }
  return pgSchemaReady;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LOCAL_SHARDS_FILE = path.resolve(DATA_DIR, 'pin_sync_shards.json');

function readLocalShardsFile(): Record<string, StoredShardRecord> {
  try {
    if (!LOCAL_SHARDS_FILE.startsWith(DATA_DIR + path.sep)) return {};
    if (!fs.existsSync(LOCAL_SHARDS_FILE)) return {};
    const raw = fs.readFileSync(LOCAL_SHARDS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalShardsFile(all: Record<string, StoredShardRecord>): void {
  if (!LOCAL_SHARDS_FILE.startsWith(DATA_DIR + path.sep)) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${LOCAL_SHARDS_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(all), 'utf8');
  fs.renameSync(tmpPath, LOCAL_SHARDS_FILE);
}

async function readShardVersionsFromStore(): Promise<
  Record<string, { shardId: PinSyncShardId; version: number; updatedAt: string }>
> {
  const mode = getPinSyncStorageMode();
  if (mode === 'unconfigured') return {};
  if (mode === 'postgres') {
    const pool = getPgPool();
    if (!pool) return {};
    await ensurePgSchema(pool);
    const res = await queryPgWithRetry(
      pool,
      'SELECT shard_id, version, updated_at FROM croce_oro_sync_shards'
    );
    const out: Record<string, { shardId: PinSyncShardId; version: number; updatedAt: string }> = {};
    for (const row of res.rows) {
      const sid = String(row.shard_id || '');
      if (!ALLOWED_SHARD_SET.has(sid)) continue;
      out[sid] = {
        shardId: sid as PinSyncShardId,
        version: Number(row.version) || 1,
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
      };
    }
    return out;
  }
  const local = readLocalShardsFile();
  const out: Record<string, { shardId: PinSyncShardId; version: number; updatedAt: string }> = {};
  for (const [sid, rec] of Object.entries(local)) {
    if (!ALLOWED_SHARD_SET.has(sid) || !rec) continue;
    out[sid] = {
      shardId: sid as PinSyncShardId,
      version: Number(rec.version) || 1,
      updatedAt: String(rec.updatedAt || new Date().toISOString()),
    };
  }
  return out;
}

async function readSpecificShardsFromStore(
  shardIds: PinSyncShardId[]
): Promise<Record<string, StoredShardRecord>> {
  const validIds = shardIds.filter((sid) => ALLOWED_SHARD_SET.has(sid));
  if (validIds.length === 0) return {};
  const mode = getPinSyncStorageMode();
  if (mode === 'unconfigured') return {};
  if (mode === 'postgres') {
    const pool = getPgPool();
    if (!pool) return {};
    await ensurePgSchema(pool);
    const res = await queryPgWithRetry(
      pool,
      'SELECT shard_id, version, payload, updated_by, updated_at FROM croce_oro_sync_shards WHERE shard_id = ANY($1::text[])',
      [validIds]
    );
    const out: Record<string, StoredShardRecord> = {};
    for (const row of res.rows) {
      const sid = String(row.shard_id || '');
      if (!ALLOWED_SHARD_SET.has(sid)) continue;
      out[sid] = {
        shardId: sid as PinSyncShardId,
        version: Number(row.version) || 1,
        payload: row.payload && typeof row.payload === 'object' ? row.payload : {},
        updatedBy: String(row.updated_by || ''),
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
      };
    }
    return out;
  }
  const local = readLocalShardsFile();
  const out: Record<string, StoredShardRecord> = {};
  for (const sid of validIds) {
    if (local[sid]) out[sid] = local[sid];
  }
  return out;
}

async function readSingleShardFromStore(shardId: PinSyncShardId): Promise<StoredShardRecord | null> {
  const mode = getPinSyncStorageMode();
  if (mode === 'unconfigured') return null;
  if (mode === 'postgres') {
    const pool = getPgPool();
    if (!pool) return null;
    await ensurePgSchema(pool);
    const res = await queryPgWithRetry(
      pool,
      'SELECT shard_id, version, payload, updated_by, updated_at FROM croce_oro_sync_shards WHERE shard_id = $1',
      [shardId]
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      shardId,
      version: Number(row.version) || 1,
      payload: row.payload && typeof row.payload === 'object' ? row.payload : {},
      updatedBy: String(row.updated_by || ''),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
    };
  }
  const all = readLocalShardsFile();
  return all[shardId] || null;
}

async function writeSingleShardToStore(record: StoredShardRecord): Promise<StoredShardRecord> {
  const mode = getPinSyncStorageMode();
  if (mode === 'unconfigured') {
    throw new Error('Database Postgres non configurato sul server Vercel.');
  }
  if (mode === 'postgres') {
    const pool = getPgPool();
    if (!pool) throw new Error('Pool Postgres non disponibile.');
    await ensurePgSchema(pool);
    const res = await queryPgWithRetry(
      pool,
      `INSERT INTO croce_oro_sync_shards (shard_id, version, payload, updated_by, updated_at)
       VALUES ($1, $2, $3::jsonb, $4, NOW())
       ON CONFLICT (shard_id) DO UPDATE SET
         version = GREATEST(croce_oro_sync_shards.version + 1, EXCLUDED.version),
         payload = EXCLUDED.payload,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING shard_id, version, payload, updated_by, updated_at`,
      [record.shardId, record.version, JSON.stringify(record.payload || {}), record.updatedBy.slice(0, 120)]
    );
    const row = res.rows[0];
    return {
      shardId: record.shardId,
      version: Number(row?.version) || record.version,
      payload: row?.payload && typeof row.payload === 'object' ? row.payload : record.payload,
      updatedBy: String(row?.updated_by || record.updatedBy),
      updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
    };
  }

  const all = readLocalShardsFile();
  const prevVer = Number(all[record.shardId]?.version || 0);
  const nextRec: StoredShardRecord = {
    ...record,
    version: Math.max(prevVer + 1, record.version),
    updatedAt: new Date().toISOString(),
  };
  all[record.shardId] = nextRec;
  writeLocalShardsFile(all);
  return nextRec;
}

// ============================================================================
// Non-Destructive Shard Payload Merge (protects existing services & debit notes)
// ============================================================================
function mergeArrayByKey(
  existingArr: any[],
  incomingArr: any[],
  getKey: (item: any) => string,
  deletedSet?: Set<string>
): any[] {
  const map = new Map<string, any>();
  const order: string[] = [];

  const upsert = (item: any, preferIncoming: boolean) => {
    if (!item || typeof item !== 'object') return;
    const key = getKey(item);
    if (!key) return;
    if (deletedSet && deletedSet.has(key)) return;
    if (!map.has(key)) {
      map.set(key, item);
      order.push(key);
    } else if (preferIncoming) {
      map.set(key, { ...map.get(key), ...item });
    }
  };

  if (Array.isArray(incomingArr)) incomingArr.forEach((x) => upsert(x, true));
  if (Array.isArray(existingArr)) existingArr.forEach((x) => upsert(x, false));
  return order.map((k) => map.get(k)).filter(Boolean);
}

function mergeShardPayloadNonDestructive(
  shardId: PinSyncShardId,
  existingPayload: Record<string, any> | null,
  incomingPayload: Record<string, any>,
  isSeedMode: boolean
): Record<string, any> {
  const prev = existingPayload && typeof existingPayload === 'object' ? existingPayload : {};
  const next = incomingPayload && typeof incomingPayload === 'object' ? incomingPayload : {};

  if (!existingPayload || Object.keys(prev).length === 0) {
    return next;
  }

  // On live operator updates (isSeedMode === false), incoming is authoritative for edits/deletions
  // except we still guard against accidental empty overwrites when no explicit deletion occurred.
  if (!isSeedMode) {
    const merged: Record<string, any> = { ...prev, ...next };
    if (shardId === 'servizi') {
      const codiciElim = new Set<string>(
        [
          ...(Array.isArray(prev.codiciEliminati) ? prev.codiciEliminati : []),
          ...(Array.isArray(next.codiciEliminati) ? next.codiciEliminati : []),
        ]
          .map((c) => String(c || '').trim())
          .filter(Boolean)
      );
      if (Array.isArray(next.serviziArchivio)) {
        for (const s of next.serviziArchivio) {
          const c = String(s?.codice || '').trim();
          if (c) codiciElim.delete(c);
        }
      }
      merged.codiciEliminati = Array.from(codiciElim);
      if (Array.isArray(prev.serviziArchivio) && prev.serviziArchivio.length > 0) {
        if (!Array.isArray(next.serviziArchivio) || (next.serviziArchivio.length === 0 && codiciElim.size === 0)) {
          merged.serviziArchivio = prev.serviziArchivio;
        }
      }
    }
    if (shardId === 'volontari') {
      const deletedIds = new Set<string>(
        [
          ...(Array.isArray(prev.volontariEliminatiIds) ? prev.volontariEliminatiIds : []),
          ...(Array.isArray(next.volontariEliminatiIds) ? next.volontariEliminatiIds : []),
        ]
          .map((c) => String(c || '').trim())
          .filter(Boolean)
      );
      merged.volontariEliminatiIds = Array.from(deletedIds);
      if (Array.isArray(prev.volontari) && prev.volontari.length > 0 && (!Array.isArray(next.volontari) || next.volontari.length === 0)) {
        merged.volontari = prev.volontari;
      }
    }
    return merged;
  }

  // Seed / initial reconciliation mode: strictly additive merge so neither side ever loses data
  const out: Record<string, any> = { ...prev };
  if (shardId === 'servizi') {
    const codiciElim = new Set<string>(
      [
        ...(Array.isArray(prev.codiciEliminati) ? prev.codiciEliminati : []),
        ...(Array.isArray(next.codiciEliminati) ? next.codiciEliminati : []),
      ]
        .map((c) => String(c || '').trim())
        .filter(Boolean)
    );
    out.codiciEliminati = Array.from(codiciElim);
    out.serviziArchivio = mergeArrayByKey(
      Array.isArray(prev.serviziArchivio) ? prev.serviziArchivio : [],
      Array.isArray(next.serviziArchivio) ? next.serviziArchivio : [],
      (s) => String(s?.codice || s?.id || '').trim(),
      codiciElim
    );
    out.noteDiDebito = mergeArrayByKey(
      Array.isArray(prev.noteDiDebito) ? prev.noteDiDebito : [],
      Array.isArray(next.noteDiDebito) ? next.noteDiDebito : [],
      (n) => String(n?.id || n?.numero || '').trim()
    );
    out.ricevuteContabilita = mergeArrayByKey(
      Array.isArray(prev.ricevuteContabilita) ? prev.ricevuteContabilita : [],
      Array.isArray(next.ricevuteContabilita) ? next.ricevuteContabilita : [],
      (r) => String(r?.id || r?.numero || '').trim()
    );
    out.tessereAssociative = mergeArrayByKey(
      Array.isArray(prev.tessereAssociative) ? prev.tessereAssociative : [],
      Array.isArray(next.tessereAssociative) ? next.tessereAssociative : [],
      (t) => String(t?.id || t?.numeroTessera || '').trim()
    );
    out.corsiFormazione = mergeArrayByKey(
      Array.isArray(prev.corsiFormazione) ? prev.corsiFormazione : [],
      Array.isArray(next.corsiFormazione) ? next.corsiFormazione : [],
      (c) => String(c?.id || '').trim()
    );
    out.altreEntrateUscite = mergeArrayByKey(
      Array.isArray(prev.altreEntrateUscite) ? prev.altreEntrateUscite : [],
      Array.isArray(next.altreEntrateUscite) ? next.altreEntrateUscite : [],
      (e) => String(e?.id || '').trim()
    );
    out.costiGestione = mergeArrayByKey(
      Array.isArray(prev.costiGestione) ? prev.costiGestione : [],
      Array.isArray(next.costiGestione) ? next.costiGestione : [],
      (c) => String(c?.id || '').trim()
    );
    return out;
  }

  if (shardId === 'volontari') {
    const deletedIds = new Set<string>(
      [
        ...(Array.isArray(prev.volontariEliminatiIds) ? prev.volontariEliminatiIds : []),
        ...(Array.isArray(next.volontariEliminatiIds) ? next.volontariEliminatiIds : []),
      ]
        .map((c) => String(c || '').trim())
        .filter(Boolean)
    );
    out.volontariEliminatiIds = Array.from(deletedIds);
    const prevVolById = new Map<string, any>();
    for (const pv of Array.isArray(prev.volontari) ? prev.volontari : []) {
      const pid = String(pv?.id || '').trim();
      if (pid) prevVolById.set(pid, pv);
    }
    const mergedVols = mergeArrayByKey(
      Array.isArray(prev.volontari) ? prev.volontari : [],
      Array.isArray(next.volontari) ? next.volontari : [],
      (v) => String(v?.id || '').trim(),
      deletedIds
    ).map((v: any) => {
      const vid = String(v?.id || '').trim();
      const prevV = vid ? prevVolById.get(vid) : null;
      if (!prevV || typeof prevV !== 'object') return v;
      const mergedV: any = { ...v };
      const prevFoto = typeof prevV.fotoBase64 === 'string' ? prevV.fotoBase64.trim() : '';
      const incFoto = typeof v.fotoBase64 === 'string' ? v.fotoBase64.trim() : '';
      const prevFotoTs = Number(prevV.fotoUpdatedAtMs || 0);
      const incFotoTs = Number(v.fotoUpdatedAtMs || 0);
      if (prevFoto.startsWith('data:image/') && (!incFoto.startsWith('data:image/') || prevFotoTs > incFotoTs)) {
        mergedV.fotoBase64 = prevFoto;
        if (prevFotoTs > 0) mergedV.fotoUpdatedAtMs = prevFotoTs;
      }
      const prevFirma = typeof prevV.firmaBase64 === 'string' ? prevV.firmaBase64.trim() : '';
      const incFirma = typeof v.firmaBase64 === 'string' ? v.firmaBase64.trim() : '';
      const prevFirmaTs = Number(prevV.firmaUpdatedAtMs || 0);
      const incFirmaTs = Number(v.firmaUpdatedAtMs || 0);
      if (prevFirma.startsWith('data:image/') && (!incFirma.startsWith('data:image/') || prevFirmaTs > incFirmaTs)) {
        mergedV.firmaBase64 = prevFirma;
        mergedV.hasFirma = true;
        if (prevFirmaTs > 0) mergedV.firmaUpdatedAtMs = prevFirmaTs;
      } else if (prevV.hasFirma === true && mergedV.hasFirma !== true) {
        mergedV.hasFirma = true;
      }
      return mergedV;
    });
    out.volontari = mergedVols;
    if (next.sollecitoFirmaPin && !prev.sollecitoFirmaPin) {
      out.sollecitoFirmaPin = next.sollecitoFirmaPin;
    }
    return out;
  }

  for (const [k, v] of Object.entries(next)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      const existingList = Array.isArray(prev[k]) ? prev[k] : [];
      if (existingList.length === 0 && v.length > 0) {
        out[k] = v;
      } else if (existingList.length > 0 && v.length > 0) {
        out[k] = mergeArrayByKey(existingList, v, (x) => String(x?.id || x?.codice || x?.nome || '').trim());
      }
    } else if (prev[k] === undefined || prev[k] === null || prev[k] === '') {
      out[k] = v;
    }
  }
  return out;
}

// ============================================================================
// Volunteer Identity Lookup (Server DB `volontari` shard + Firestore public_roster)
// ============================================================================
let publicRosterDetailCache: { entries: Map<string, RosterIdentity>; expMs: number } | null = null;

function isOperatorRole(identity: RosterIdentity): boolean {
  if (identity.bloccatoPerTentativi) return false;
  const q = identity.qualifica.toLowerCase();
  const c = identity.caricaConsiglioDirettivo.toLowerCase();
  if (identity.profiloCentrale && identity.approvato !== false) return true;
  if (q.includes('operatore centrale') && identity.approvato !== false) return true;
  if (c.length > 0) return true; // Presidente, Vicepresidente, Tesoriere, Segretario, Consigliere
  if (q.includes('presidente') || q.includes('amministratore') || q.includes('tesorier') || q.includes('segretar')) {
    return true;
  }
  if (identity.hasMacroAccess) return true;
  return false;
}

function getFirebaseProjectInfo(): { projectId?: string; dbId?: string } {
  const cfg = getFirebaseConfig();
  return {
    projectId: cfg.projectId || undefined,
    dbId: cfg.firestoreDatabaseId || '(default)',
  };
}

async function fetchPublicRosterIdentities(bypassCache = false): Promise<Map<string, RosterIdentity>> {
  if (!bypassCache && publicRosterDetailCache && publicRosterDetailCache.expMs > Date.now()) {
    return publicRosterDetailCache.entries;
  }
  const map = new Map<string, RosterIdentity>();
  const { projectId, dbId } = getFirebaseProjectInfo();
  if (!projectId) return map;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(dbId || '(default)')}/documents/public_roster/volunteers_v1`;
    const resp = await fetch(url, { cache: 'no-store' });
    if (!resp.ok) return map;
    const doc: any = await resp.json().catch(() => null);
    const values = doc?.fields?.entries?.arrayValue?.values;
    if (Array.isArray(values)) {
      for (const item of values) {
        const f = item?.mapValue?.fields;
        const id = typeof f?.id?.stringValue === 'string' ? f.id.trim() : '';
        const pinHash = typeof f?.pinHash?.stringValue === 'string' ? f.pinHash.trim().toLowerCase() : '';
        if (!id || !/^[0-9a-f]{64}$/.test(pinHash)) continue;
        const macroVals = f?.macroCategorieAbilitate?.arrayValue?.values;
        const subFields = f?.sottosezioniAbilitate?.mapValue?.fields;
        const hasMacro =
          (Array.isArray(macroVals) && macroVals.length > 0) ||
          Boolean(subFields && Object.keys(subFields).length > 0);
        map.set(id, {
          id,
          nome: String(f?.nome?.stringValue || '').trim(),
          cognome: String(f?.cognome?.stringValue || '').trim(),
          qualifica: String(f?.qualifica?.stringValue || '').trim(),
          pinHash,
          approvato: f?.approvato?.booleanValue !== false,
          profiloCentrale: f?.profiloCentrale?.booleanValue === true,
          caricaConsiglioDirettivo: String(f?.caricaConsiglioDirettivo?.stringValue || '').trim(),
          hasMacroAccess: hasMacro,
          bloccatoPerTentativi: f?.bloccatoPerTentativi?.booleanValue === true,
        });
      }
    }
    publicRosterDetailCache = { entries: map, expMs: Date.now() + 45_000 };
  } catch {}
  return map;
}

async function resolveVolunteerCandidatesOnServer(
  volId: string,
  bypassRosterCache = false
): Promise<RosterIdentity[]> {
  const candidates: RosterIdentity[] = [];

  // 1. Check server-persisted volontari shard first (reflects latest PIN/role edits immediately)
  try {
    const volShard = await readSingleShardFromStore('volontari');
    const list = Array.isArray(volShard?.payload?.volontari) ? volShard.payload.volontari : [];
    const found = list.find((v: any) => v && String(v.id || '').trim() === volId);
    if (found) {
      const cleanPin = String(found.pin || '').trim();
      const computedFromPin = /^\d{4}$/.test(cleanPin) ? buildPinHashServer(volId, cleanPin) : '';
      const storedHash =
        typeof found.pinHash === 'string' && /^[0-9a-f]{64}$/.test(found.pinHash.trim().toLowerCase())
          ? found.pinHash.trim().toLowerCase()
          : '';
      const primaryHash = computedFromPin || storedHash;
      if (/^[0-9a-f]{64}$/.test(primaryHash)) {
        const hasSubs = Boolean(
          found.sottosezioniAbilitate &&
            typeof found.sottosezioniAbilitate === 'object' &&
            Object.values(found.sottosezioniAbilitate).some((a: any) => Array.isArray(a) && a.length > 0)
        );
        const base: Omit<RosterIdentity, 'pinHash'> = {
          id: volId,
          nome: String(found.nome || '').trim(),
          cognome: String(found.cognome || '').trim(),
          qualifica: String(found.qualifica || '').trim(),
          approvato: found.approvato !== false,
          profiloCentrale: Boolean(found.profiloCentrale),
          caricaConsiglioDirettivo: String(found.caricaConsiglioDirettivo || '').trim(),
          hasMacroAccess:
            (Array.isArray(found.macroCategorieAbilitate) && found.macroCategorieAbilitate.length > 0) || hasSubs,
          bloccatoPerTentativi: Boolean(found.bloccatoPerTentativi),
        };
        candidates.push({ ...base, pinHash: primaryHash });
        if (storedHash && storedHash !== primaryHash) {
          candidates.push({ ...base, pinHash: storedHash });
        }
      }
    }
  } catch {}

  // 2. Also include Firebase public_roster/volunteers_v1 (Zero-PII roster synced from app)
  const roster = await fetchPublicRosterIdentities(bypassRosterCache);
  const rosterEntry = roster.get(volId);
  if (rosterEntry) {
    candidates.push(rosterEntry);
  }
  return candidates;
}

const FIREBASE_OPERATOR_CACHE = new Map<string, { approved: boolean; expMs: number }>();

async function isApprovedFirebaseOperatorOnServer(
  idToken: string,
  uid: string,
  email: string
): Promise<boolean> {
  const lowerEmail = String(email || '').trim().toLowerCase();
  if (lowerEmail === '270bis@live.it') return true;
  if (!uid || !idToken) return false;

  const cached = FIREBASE_OPERATOR_CACHE.get(uid);
  if (cached && cached.expMs > Date.now()) {
    return cached.approved;
  }

  const { projectId, dbId } = getFirebaseProjectInfo();
  if (!projectId) return false;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(dbId || '(default)')}/documents/operators/${encodeURIComponent(uid)}`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (!resp.ok) {
      FIREBASE_OPERATOR_CACHE.set(uid, { approved: false, expMs: Date.now() + 30_000 });
      return false;
    }
    const doc: any = await resp.json().catch(() => null);
    const active = doc?.fields?.active?.booleanValue === true;
    FIREBASE_OPERATOR_CACHE.set(uid, { approved: active, expMs: Date.now() + 60_000 });
    return active;
  } catch {
    return false;
  }
}

// ============================================================================
// Unified Request Authentication (Bearer Session / Firebase / PIN-Verified Staff)
// ============================================================================
export async function authenticatePinSyncRequest(
  req: IncomingMessage,
  bodyOverride?: any
): Promise<PinSyncAuthContext> {
  const ip = getClientIp(req);

  // 1. Fast path: Server-signed HMAC Bearer Session Token (held in client JS memory)
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const rawToken = authHeader.slice(7).trim();
    if (rawToken.startsWith('pinsync.')) {
      const sessionCtx = verifySessionToken(rawToken);
      if (sessionCtx) return sessionCtx;
    } else {
      // 2. Firebase Auth ID Token (ONLY if verified as an approved operator in Firestore; otherwise fall through to PIN!)
      const fbCaller = await verifyApiCaller(req);
      if (fbCaller.authorized && fbCaller.kind === 'firebase_operator' && fbCaller.uid) {
        const approvedOp = await isApprovedFirebaseOperatorOnServer(
          rawToken,
          fbCaller.uid,
          fbCaller.email || ''
        );
        if (approvedOp) {
          return {
            authorized: true,
            accessLevel: 'operator',
            actorId: fbCaller.uid,
            actorName: fbCaller.email || 'Operatore Cloud',
            method: 'firebase',
          };
        }
      }
    }
  }

  // 3. Admin Centrale PIN verification (checks process.env.ADMIN_SYNC_PIN or stored vol-admin shard record)
  const configuredAdminPin = (process.env.ADMIN_SYNC_PIN || '').trim();
  const providedAdminHash = String(
    req.headers['x-croce-oro-admin-pin-hash'] || bodyOverride?.adminPinHash || ''
  )
    .trim()
    .toLowerCase();
  let adminHashSourceExists = Boolean(configuredAdminPin);
  if (/^[0-9a-f]{64}$/.test(providedAdminHash)) {
    if (isRateLimited(ip, 'vol-admin')) {
      return {
        authorized: false,
        accessLevel: 'none',
        actorId: '',
        actorName: '',
        method: 'none',
        rateLimited: true,
        reason: 'Troppi tentativi errati. Riprova tra 15 minuti.',
      };
    }
    const okAdmin = await verifyAdminPinHashOnServer(providedAdminHash);
    if (okAdmin) {
      clearFailedAttempts(ip, 'vol-admin');
      return {
        authorized: true,
        accessLevel: 'operator',
        actorId: 'vol-admin',
        actorName: 'Amministratore Centrale',
        method: 'admin_pin',
      };
    }
    // Check stored volontari shard directly (supports file mode in local Node dev too)
    try {
      const volShard = await readSingleShardFromStore('volontari');
      const list = Array.isArray(volShard?.payload?.volontari) ? volShard.payload.volontari : [];
      const storedAdminHashes: string[] = [];
      for (const v of list) {
        if (!v || typeof v !== 'object') continue;
        const vid = String(v.id || '').trim();
        if (vid !== 'vol-admin' && vid !== 'admin-centrale-root') continue;
        const vpin = String(v.pin || '').trim();
        if (/^\d{4,16}$/.test(vpin)) {
          storedAdminHashes.push(buildPinHashServer('vol-admin', vpin));
          storedAdminHashes.push(buildPinHashServer('admin-centrale-root', vpin));
        }
        const sh = typeof v.pinHash === 'string' ? v.pinHash.trim().toLowerCase() : '';
        if (/^[0-9a-f]{64}$/.test(sh)) storedAdminHashes.push(sh);
      }
      if (storedAdminHashes.length > 0) {
        adminHashSourceExists = true;
        if (storedAdminHashes.some((h) => timingSafeHexEqual(providedAdminHash, h))) {
          clearFailedAttempts(ip, 'vol-admin');
          return {
            authorized: true,
            accessLevel: 'operator',
            actorId: 'vol-admin',
            actorName: 'Amministratore Centrale',
            method: 'admin_pin',
          };
        }
      }
    } catch {}
    if (adminHashSourceExists) {
      recordFailedAttempt(ip, 'vol-admin');
    }
  }

  // 4. Individual Volunteer / Operator / Dirigente PIN verification (No Google required!)
  const volId = String(req.headers['x-croce-oro-vol-id'] || bodyOverride?.volontarioId || '').trim();
  const primaryPinHash = String(req.headers['x-croce-oro-pin-hash'] || bodyOverride?.pinHash || '')
    .trim()
    .toLowerCase();
  const altPinHashesRaw = String(req.headers['x-croce-oro-pin-hash-alt'] || '').trim();
  const providedPinHashes: string[] = [];
  if (/^[0-9a-f]{64}$/.test(primaryPinHash)) {
    providedPinHashes.push(primaryPinHash);
  }
  if (altPinHashesRaw) {
    for (const part of altPinHashesRaw.split(',')) {
      const clean = part.trim().toLowerCase();
      if (/^[0-9a-f]{64}$/.test(clean) && !providedPinHashes.includes(clean) && providedPinHashes.length < 3) {
        providedPinHashes.push(clean);
      }
    }
  }

  if (volId && /^[a-zA-Z0-9_\-]{1,128}$/.test(volId) && providedPinHashes.length > 0) {
    if (isRateLimited(ip, volId)) {
      return {
        authorized: false,
        accessLevel: 'none',
        actorId: '',
        actorName: '',
        method: 'none',
        rateLimited: true,
        reason: 'Troppi tentativi errati per questo profilo. Riprova tra 15 minuti.',
      };
    }

    const findMatchingCandidate = <T extends { pinHash: string; bloccatoPerTentativi?: boolean }>(list: T[]) =>
      list.find(
        (c) =>
          !c.bloccatoPerTentativi &&
          providedPinHashes.some((h) => timingSafeHexEqual(h, c.pinHash))
      );

    let candidates = await resolveVolunteerCandidatesOnServer(volId, false);
    let matched = findMatchingCandidate(candidates);
    if (!matched) {
      // Bypass 45s roster cache once in case the volunteer just changed their PIN or roster was just published
      candidates = await resolveVolunteerCandidatesOnServer(volId, true);
      matched = findMatchingCandidate(candidates);
    }

    if (matched) {
      clearFailedAttempts(ip, volId);
      // Merge highest verified role across shard + roster entries for this volunteer
      const anyBlocked = candidates.some((c) => c.bloccatoPerTentativi);
      if (!anyBlocked) {
        const isOp = candidates.some((c) => isOperatorRole(c));
        const accessLevel: PinSyncAccessLevel = isOp ? 'operator' : 'volunteer';
        return {
          authorized: true,
          accessLevel,
          actorId: matched.id,
          actorName: `${matched.nome} ${matched.cognome}`.trim() || matched.id,
          method: 'pin_volunteer',
        };
      }
    }

    recordFailedAttempt(ip, volId);
    const blocked = candidates.some((c) => c.bloccatoPerTentativi);
    return {
      authorized: false,
      accessLevel: 'none',
      actorId: '',
      actorName: '',
      method: 'none',
      reason: blocked
        ? 'Profilo bloccato: contatta l’Amministratore per lo sblocco.'
        : 'PIN non riconosciuto sul server.',
    };
  }

  if (/^[0-9a-f]{64}$/.test(providedAdminHash) && !adminHashSourceExists) {
    return {
      authorized: false,
      accessLevel: 'none',
      actorId: '',
      actorName: '',
      method: 'none',
      reason:
        'Account Amministratore Centrale: per sincronizzare solo con PIN imposta ADMIN_SYNC_PIN su Vercel oppure clicca "Connetti con Google" (o accedi con un profilo personale).',
    };
  }

  return {
    authorized: false,
    accessLevel: 'none',
    actorId: '',
    actorName: '',
    method: 'none',
    reason: 'Accesso PIN o sessione operatore richiesto.',
  };
}

function canAccessShard(accessLevel: PinSyncAccessLevel, shardId: string): boolean {
  if (!ALLOWED_SHARD_SET.has(shardId)) return false;
  if (accessLevel === 'operator') return true;
  if (accessLevel === 'volunteer') return VOLUNTEER_SAFE_SHARD_SET.has(shardId);
  return false;
}

// ============================================================================
// HTTP Route Handler shared by Vercel (/api/pin-sync.ts) and Express (server.ts)
// ============================================================================
export async function handlePinSyncHttpRequest(
  req: IncomingMessage & { method?: string; url?: string; body?: any },
  res: ServerResponse & { status?: (code: number) => any; json?: (data: any) => any }
): Promise<void> {
  const send = (status: number, data: any) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    if (typeof res.status === 'function' && typeof res.json === 'function') {
      res.status(status).json(data);
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = status;
    res.end(JSON.stringify(data));
  };

  if (!applyStrictCors(req, res, 'GET, POST, OPTIONS')) {
    send(403, { ok: false, error: 'Origine non autorizzata.' });
    return;
  }
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Croce-Oro-Vol-Id, X-Croce-Oro-Pin-Hash, X-Croce-Oro-Pin-Hash-Alt, X-Croce-Oro-Admin-Pin-Hash, X-Requested-With'
  );

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const storageMode = getPinSyncStorageMode();
  const parsedUrl = new URL(req.url || '/api/pin-sync', 'http://localhost');
  const queryAction = (parsedUrl.searchParams.get('action') || '').trim().toLowerCase();

  // Lightweight non-sensitive capability probe (never exposes any database content)
  if (req.method === 'GET' && queryAction === 'status') {
    send(200, {
      ok: true,
      storageMode,
      storageConfigured: storageMode !== 'unconfigured',
    });
    return;
  }

  const body = req.method === 'POST' ? await readJsonBody(req, MAX_PAYLOAD_BYTES) : undefined;
  const authCtx = await authenticatePinSyncRequest(req, body);

  if (!authCtx.authorized) {
    send(authCtx.rateLimited ? 429 : 401, {
      ok: false,
      storageMode,
      error: authCtx.reason || 'Non autorizzato.',
    });
    return;
  }

  // Issue or refresh server-signed Bearer token for in-memory client reuse
  const freshSession =
    authCtx.method === 'session_token'
      ? null
      : issuePinSyncSessionToken({
          actorId: authCtx.actorId,
          actorName: authCtx.actorName,
          accessLevel: authCtx.accessLevel === 'operator' ? 'operator' : 'volunteer',
        });

  if (storageMode === 'unconfigured') {
    send(200, {
      ok: false,
      needsDatabaseSetup: true,
      storageMode: 'unconfigured',
      accessLevel: authCtx.accessLevel,
      actorName: authCtx.actorName,
      ...(freshSession ? { sessionToken: freshSession.token, expiresAtMs: freshSession.expiresAtMs } : {}),
      error:
        'Database Postgres non ancora collegato su Vercel. Aggiungi Vercel Storage (Neon Postgres) nelle impostazioni del progetto Vercel per attivare la sincronizzazione solo PIN.',
    });
    return;
  }

  try {
    // GET /api/pin-sync?versions=servizi:2,volontari:5
    if (req.method === 'GET') {
      const versionsParam = (parsedUrl.searchParams.get('versions') || '').trim();
      const clientVersions: Record<string, number> = {};
      if (versionsParam) {
        for (const pair of versionsParam.split(',')) {
          const [k, v] = pair.split(':');
          if (k && ALLOWED_SHARD_SET.has(k.trim())) {
            clientVersions[k.trim()] = Number(v) || 0;
          }
        }
      }

      const versionMeta = await readShardVersionsFromStore();
      const shardsOut: Record<string, { version: number; payload: Record<string, any>; updatedAt: string }> = {};
      const versionsSummary: Record<string, number> = {};
      const neededShardIds: PinSyncShardId[] = [];

      for (const sid of ALLOWED_PIN_SYNC_SHARDS) {
        if (!canAccessShard(authCtx.accessLevel, sid)) continue;
        const meta = versionMeta[sid];
        if (!meta) continue;
        versionsSummary[sid] = meta.version;
        const knownVer = clientVersions[sid] || 0;
        if (meta.version > knownVer) {
          neededShardIds.push(sid);
        }
      }

      if (neededShardIds.length > 0) {
        const fetchedShards = await readSpecificShardsFromStore(neededShardIds);
        for (const sid of neededShardIds) {
          const rec = fetchedShards[sid];
          if (!rec) continue;
          shardsOut[sid] = {
            version: rec.version,
            payload: rec.payload,
            updatedAt: rec.updatedAt,
          };
        }
      }

      send(200, {
        ok: true,
        storageMode,
        accessLevel: authCtx.accessLevel,
        actorName: authCtx.actorName,
        versions: versionsSummary,
        shards: shardsOut,
        ...(freshSession ? { sessionToken: freshSession.token, expiresAtMs: freshSession.expiresAtMs } : {}),
      });
      return;
    }

    // POST /api/pin-sync
    if (req.method === 'POST') {
      const action = String(body?.action || 'write').trim().toLowerCase();

      // Action 1: Authenticate only & return current shard versions + Bearer token (zero JSONB payload egress)
      if (action === 'auth') {
        const versionMeta = await readShardVersionsFromStore();
        const versionsSummary: Record<string, number> = {};
        for (const sid of ALLOWED_PIN_SYNC_SHARDS) {
          if (canAccessShard(authCtx.accessLevel, sid) && versionMeta[sid]) {
            versionsSummary[sid] = versionMeta[sid].version;
          }
        }
        send(200, {
          ok: true,
          storageMode,
          accessLevel: authCtx.accessLevel,
          actorId: authCtx.actorId,
          actorName: authCtx.actorName,
          versions: versionsSummary,
          ...(freshSession ? { sessionToken: freshSession.token, expiresAtMs: freshSession.expiresAtMs } : {}),
        });
        return;
      }

      // Action 2: Bulk non-destructive seed / mirror (e.g. from Firebase or Admin local browser -> Postgres)
      if (action === 'seed' && body?.shards && typeof body.shards === 'object') {
        if (authCtx.accessLevel !== 'operator') {
          send(403, { ok: false, error: 'Solo Operatori/Dirigenti abilitati possono pubblicare i database.' });
          return;
        }
        const updatedVersions: Record<string, number> = {};
        for (const [sidRaw, shardPayload] of Object.entries<any>(body.shards)) {
          if (!ALLOWED_SHARD_SET.has(sidRaw) || !shardPayload || typeof shardPayload !== 'object') continue;
          const sid = sidRaw as PinSyncShardId;
          const existing = await readSingleShardFromStore(sid);
          const merged = mergeShardPayloadNonDestructive(sid, existing?.payload || null, shardPayload, true);
          const saved = await writeSingleShardToStore({
            shardId: sid,
            version: (existing?.version || 0) + 1,
            payload: merged,
            updatedBy: authCtx.actorName || authCtx.actorId,
            updatedAt: new Date().toISOString(),
          });
          updatedVersions[sid] = saved.version;
        }
        send(200, {
          ok: true,
          storageMode,
          versions: updatedVersions,
          ...(freshSession ? { sessionToken: freshSession.token, expiresAtMs: freshSession.expiresAtMs } : {}),
        });
        return;
      }

      // Action 2b: Server-validated additive append for PIN-verified volunteers
      // Persists operational records (timbratura, checklist, servizio_archivio, rifornimento, guasto)
      // directly into Cloud Postgres immediately, without ever allowing deletion or overwrite of admin/accounting data.
      if (action === 'volunteer_append') {
        const kind = String(body?.kind || '').trim().toLowerCase();
        const rec = body?.record && typeof body.record === 'object' && !Array.isArray(body.record) ? body.record : null;
        if (!rec) {
          send(400, { ok: false, error: 'Record mancante.' });
          return;
        }
        const recBytes = Buffer.byteLength(JSON.stringify(rec), 'utf8');
        if (recBytes > 900 * 1024) {
          send(413, { ok: false, error: 'Record troppo grande.' });
          return;
        }

        let targetShard: PinSyncShardId | null = null;
        let nextPayload: Record<string, any> | null = null;

        if (kind === 'timbratura') {
          const recId = String(rec.id || '').trim();
          if (!recId) {
            send(400, { ok: false, error: 'ID timbratura mancante.' });
            return;
          }
          // Enforce ownership for non-operator volunteers when volontarioId is specified
          if (
            authCtx.accessLevel === 'volunteer' &&
            rec.volontarioId &&
            String(rec.volontarioId).trim() !== authCtx.actorId
          ) {
            send(403, { ok: false, error: 'Puoi registrare timbrature solo per il tuo profilo.' });
            return;
          }
          targetShard = 'timbrature';
          const existing = await readSingleShardFromStore(targetShard);
          const prevPayload = existing?.payload && typeof existing.payload === 'object' ? existing.payload : {};
          const prevList = Array.isArray(prevPayload.timbrature) ? prevPayload.timbrature : [];
          const mergedList = mergeArrayByKey(prevList, [rec], (x) => String(x?.id || '').trim());
          nextPayload = { ...prevPayload, timbrature: mergedList };
        } else if (kind === 'checklist') {
          const recId = String(rec.id || '').trim();
          if (!recId) {
            send(400, { ok: false, error: 'ID checklist mancante.' });
            return;
          }
          targetShard = 'checklists';
          const existing = await readSingleShardFromStore(targetShard);
          const prevPayload = existing?.payload && typeof existing.payload === 'object' ? existing.payload : {};
          const prevList = Array.isArray(prevPayload.checklistsCompilate) ? prevPayload.checklistsCompilate : [];
          const mergedList = mergeArrayByKey(prevList, [rec], (x) => String(x?.id || '').trim()).slice(0, 200);
          nextPayload = { ...prevPayload, checklistsCompilate: mergedList };
        } else if (kind === 'servizio_archivio') {
          const recKey = String(rec.codice || rec.id || '').trim();
          if (!recKey) {
            send(400, { ok: false, error: 'Codice servizio mancante.' });
            return;
          }
          targetShard = 'servizi';
          const existing = await readSingleShardFromStore(targetShard);
          const prevPayload = existing?.payload && typeof existing.payload === 'object' ? existing.payload : {};
          const codiciElim = new Set<string>(
            (Array.isArray(prevPayload.codiciEliminati) ? prevPayload.codiciEliminati : [])
              .map((c: any) => String(c || '').trim())
              .filter(Boolean)
          );
          if (codiciElim.has(recKey)) {
            send(200, {
              ok: true,
              storageMode,
              shardId: targetShard,
              skippedDeleted: true,
              ...(freshSession ? { sessionToken: freshSession.token, expiresAtMs: freshSession.expiresAtMs } : {}),
            });
            return;
          }
          const prevList = Array.isArray(prevPayload.serviziArchivio) ? prevPayload.serviziArchivio : [];
          const mergedList = mergeArrayByKey(
            prevList,
            [rec],
            (s) => String(s?.codice || s?.id || '').trim(),
            codiciElim
          );
          nextPayload = { ...prevPayload, serviziArchivio: mergedList };
        } else if (kind === 'rifornimento') {
          const recId = String(rec.id || '').trim();
          if (!recId) {
            send(400, { ok: false, error: 'ID rifornimento mancante.' });
            return;
          }
          targetShard = 'config';
          const existing = await readSingleShardFromStore(targetShard);
          const prevPayload = existing?.payload && typeof existing.payload === 'object' ? existing.payload : {};
          const prevList = Array.isArray(prevPayload.rifornimentiMezzi) ? prevPayload.rifornimentiMezzi : [];
          const mergedList = mergeArrayByKey(prevList, [rec], (x) => String(x?.id || '').trim()).slice(0, 180);
          nextPayload = { ...prevPayload, rifornimentiMezzi: mergedList, rifornimentiUpdatedAt: Date.now() };
        } else if (kind === 'guasto') {
          const recId = String(rec.id || '').trim();
          if (!recId) {
            send(400, { ok: false, error: 'ID segnalazione guasto mancante.' });
            return;
          }
          targetShard = 'magazzino';
          const existing = await readSingleShardFromStore(targetShard);
          const prevPayload = existing?.payload && typeof existing.payload === 'object' ? existing.payload : {};
          const prevList = Array.isArray(prevPayload.segnalazioniGuastiMezzi) ? prevPayload.segnalazioniGuastiMezzi : [];
          const mergedList = mergeArrayByKey(prevList, [rec], (x) => String(x?.id || '').trim()).slice(0, 80);
          nextPayload = { ...prevPayload, segnalazioniGuastiMezzi: mergedList, segnalazioniGuastiUpdatedAt: Date.now() };
        } else if (kind === 'volontario_profilo') {
          const targetVolId = String(rec.volontarioId || rec.id || '').trim();
          const fotoBase64 = typeof rec.fotoBase64 === 'string' ? rec.fotoBase64.trim() : '';
          const firmaBase64 = typeof rec.firmaBase64 === 'string' ? rec.firmaBase64.trim() : '';
          const hasValidFoto = fotoBase64.startsWith('data:image/') && fotoBase64.length >= 20 && fotoBase64.length <= 260_000;
          const hasValidFirma = firmaBase64.startsWith('data:image/') && firmaBase64.length >= 20 && firmaBase64.length <= 260_000;
          if (!targetVolId || !/^[a-zA-Z0-9_\-]{1,128}$/.test(targetVolId)) {
            send(400, { ok: false, error: 'ID volontario mancante.' });
            return;
          }
          if (authCtx.accessLevel === 'volunteer' && targetVolId !== authCtx.actorId) {
            send(403, { ok: false, error: 'Puoi aggiornare i dati profilo solo per il tuo profilo.' });
            return;
          }
          if (!hasValidFoto && !hasValidFirma) {
            send(400, { ok: false, error: 'Immagine profilo o firma non valida o troppo grande.' });
            return;
          }
          targetShard = 'volontari';
          const existing = await readSingleShardFromStore(targetShard);
          const prevPayload = existing?.payload && typeof existing.payload === 'object' ? existing.payload : {};
          const prevList = Array.isArray(prevPayload.volontari) ? prevPayload.volontari : [];
          const idxFound = prevList.findIndex((v: any) => String(v?.id || '').trim() === targetVolId);
          if (idxFound < 0) {
            send(404, { ok: false, error: 'Profilo volontario non trovato nello shard.' });
            return;
          }
          const updatedAtIso = String(rec.updatedAt || new Date().toISOString());
          const nowMs = Date.now();
          const fotoTs = Number(rec.fotoUpdatedAtMs || nowMs);
          const firmaTs = Number(rec.firmaUpdatedAtMs || nowMs);
          const updatedList = prevList.map((v: any, idx: number) => {
            if (idx !== idxFound) return v;
            const nextVol: any = { ...v, updatedAt: updatedAtIso };
            if (hasValidFoto && fotoTs >= Number(v?.fotoUpdatedAtMs || 0)) {
              nextVol.fotoBase64 = fotoBase64;
              nextVol.fotoUpdatedAtMs = fotoTs;
            }
            if (hasValidFirma && firmaTs >= Number(v?.firmaUpdatedAtMs || 0)) {
              nextVol.firmaBase64 = firmaBase64;
              nextVol.hasFirma = true;
              nextVol.firmaUpdatedAtMs = firmaTs;
            }
            return nextVol;
          });
          nextPayload = { ...prevPayload, volontari: updatedList };
        } else {
          send(400, { ok: false, error: 'Tipo operazione volontario non supportato.' });
          return;
        }

        const existingRec = await readSingleShardFromStore(targetShard);
        const saved = await writeSingleShardToStore({
          shardId: targetShard,
          version: (existingRec?.version || 0) + 1,
          payload: nextPayload,
          updatedBy: authCtx.actorName || authCtx.actorId,
          updatedAt: new Date().toISOString(),
        });

        send(200, {
          ok: true,
          storageMode,
          shardId: targetShard,
          version: saved.version,
          updatedAt: saved.updatedAt,
          ...(freshSession ? { sessionToken: freshSession.token, expiresAtMs: freshSession.expiresAtMs } : {}),
        });
        return;
      }

      // Action 3: Single shard live write
      const shardIdRaw = String(body?.shardId || '').trim();
      if (!canAccessShard(authCtx.accessLevel, shardIdRaw)) {
        send(403, { ok: false, error: 'Permessi insufficienti per questo archivio.' });
        return;
      }
      const shardId = shardIdRaw as PinSyncShardId;
      const incomingPayload = body?.payload && typeof body.payload === 'object' ? body.payload : null;
      if (!incomingPayload) {
        send(400, { ok: false, error: 'Payload mancante.' });
        return;
      }

      const existing = await readSingleShardFromStore(shardId);
      const merged = mergeShardPayloadNonDestructive(
        shardId,
        existing?.payload || null,
        incomingPayload,
        Boolean(body?.seedOnly)
      );
      const saved = await writeSingleShardToStore({
        shardId,
        version: Math.max((existing?.version || 0) + 1, Number(body?.version) || 1),
        payload: merged,
        updatedBy: authCtx.actorName || authCtx.actorId,
        updatedAt: new Date().toISOString(),
      });

      send(200, {
        ok: true,
        storageMode,
        shardId,
        version: saved.version,
        updatedAt: saved.updatedAt,
        ...(freshSession ? { sessionToken: freshSession.token, expiresAtMs: freshSession.expiresAtMs } : {}),
      });
      return;
    }

    send(405, { ok: false, error: 'Metodo non supportato.' });
  } catch (err: any) {
    console.error('[PinSync] Errore server:', err?.code || '', err?.message || err);
    const errCode = typeof err?.code === 'string' ? err.code.trim() : '';
    const cleanMsg = String(err?.message || '')
      .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[db-url]')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 160);
    const rawDetail =
      errCode && cleanMsg && cleanMsg !== errCode
        ? `${errCode}: ${cleanMsg}`
        : errCode || cleanMsg || 'Errore sconosciuto';
    const isResourceLimit = errCode.startsWith('53');
    send(500, {
      ok: false,
      storageMode,
      errorCode: errCode || undefined,
      error: isResourceLimit
        ? `Limite risorse/quota del database Postgres raggiunto (${rawDetail}). Verifica Vercel → Storage → Neon Postgres.`
        : `Errore di comunicazione con il database di sincronizzazione PIN (${rawDetail}).`,
    });
  }
}

// ============================================================================
// Server-Side Web Push Subscriptions Store (PostgreSQL + Local File Fallback)
// Consente l'invio sicuro di Push da Bacheca, Sondaggi e Convocazioni anche
// quando chi pubblica è autenticato tramite PIN senza login Google/Firebase.
// ============================================================================
export interface ServerPushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
  role: string;
  volontarioId: string;
  volontarioNome: string;
  updatedAt: string;
}

let pgPushSchemaReady: Promise<void> | null = null;
const LOCAL_PUSH_SUBS_FILE = path.resolve(DATA_DIR, 'push_subscriptions_server.json');

async function ensurePgPushSchema(pool: Pool): Promise<void> {
  if (!pgPushSchemaReady) {
    pgPushSchemaReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS croce_oro_push_subscriptions (
          endpoint TEXT PRIMARY KEY,
          p256dh TEXT NOT NULL,
          auth TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'volontario',
          volontario_id TEXT NOT NULL DEFAULT '',
          volontario_nome TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`
      )
      .then(() => undefined)
      .catch((err) => {
        pgPushSchemaReady = null;
        throw err;
      });
  }
  return pgPushSchemaReady;
}

function readLocalPushSubsFile(): Record<string, ServerPushSubscriptionRecord> {
  try {
    if (!LOCAL_PUSH_SUBS_FILE.startsWith(DATA_DIR + path.sep)) return {};
    if (!fs.existsSync(LOCAL_PUSH_SUBS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(LOCAL_PUSH_SUBS_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalPushSubsFile(map: Record<string, ServerPushSubscriptionRecord>): void {
  try {
    if (!LOCAL_PUSH_SUBS_FILE.startsWith(DATA_DIR + path.sep)) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${LOCAL_PUSH_SUBS_FILE}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(map), 'utf8');
    fs.renameSync(tmpPath, LOCAL_PUSH_SUBS_FILE);
  } catch {}
}

export async function saveServerPushSubscription(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  role?: string;
  volontarioId?: string;
  volontarioNome?: string;
}): Promise<boolean> {
  const endpoint = String(input?.endpoint || '').trim();
  const p256dh = String(input?.p256dh || '').trim();
  const auth = String(input?.auth || '').trim();
  if (!endpoint.startsWith('https://') || endpoint.length > 2048 || !p256dh || !auth) {
    return false;
  }
  const role = String(input?.role || 'volontario').trim().slice(0, 32);
  const volontarioId = String(input?.volontarioId || '').trim().slice(0, 128);
  const volontarioNome = String(input?.volontarioNome || '').trim().slice(0, 120);
  const mode = getPinSyncStorageMode();

  try {
    if (mode === 'postgres') {
      const pool = getPgPool();
      if (!pool) return false;
      await ensurePgPushSchema(pool);
      await pool.query(
        `INSERT INTO croce_oro_push_subscriptions (endpoint, p256dh, auth, role, volontario_id, volontario_nome, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())
         ON CONFLICT (endpoint) DO UPDATE SET
           p256dh = EXCLUDED.p256dh,
           auth = EXCLUDED.auth,
           role = EXCLUDED.role,
           volontario_id = CASE WHEN EXCLUDED.volontario_id <> '' THEN EXCLUDED.volontario_id ELSE croce_oro_push_subscriptions.volontario_id END,
           volontario_nome = CASE WHEN EXCLUDED.volontario_nome <> '' THEN EXCLUDED.volontario_nome ELSE croce_oro_push_subscriptions.volontario_nome END,
           updated_at = NOW()`,
        [endpoint, p256dh, auth, role, volontarioId, volontarioNome]
      );
      return true;
    }
    if (mode === 'file') {
      const all = readLocalPushSubsFile();
      const prev = all[endpoint];
      all[endpoint] = {
        endpoint,
        p256dh,
        auth,
        role,
        volontarioId: volontarioId || prev?.volontarioId || '',
        volontarioNome: volontarioNome || prev?.volontarioNome || '',
        updatedAt: new Date().toISOString(),
      };
      writeLocalPushSubsFile(all);
      return true;
    }
  } catch {}
  return false;
}

export async function listServerPushSubscriptions(): Promise<ServerPushSubscriptionRecord[]> {
  const mode = getPinSyncStorageMode();
  try {
    if (mode === 'postgres') {
      const pool = getPgPool();
      if (!pool) return [];
      await ensurePgPushSchema(pool);
      const res = await pool.query(
        'SELECT endpoint, p256dh, auth, role, volontario_id, volontario_nome, updated_at FROM croce_oro_push_subscriptions ORDER BY updated_at DESC LIMIT 400'
      );
      return res.rows.map((r: any) => ({
        endpoint: String(r.endpoint || ''),
        p256dh: String(r.p256dh || ''),
        auth: String(r.auth || ''),
        role: String(r.role || 'volontario'),
        volontarioId: String(r.volontario_id || ''),
        volontarioNome: String(r.volontario_nome || ''),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
      }));
    }
    if (mode === 'file') {
      return Object.values(readLocalPushSubsFile());
    }
  } catch {}
  return [];
}

export async function removeExpiredServerPushSubscriptions(endpoints: string[]): Promise<void> {
  if (!Array.isArray(endpoints) || endpoints.length === 0) return;
  const clean = endpoints.map((e) => String(e || '').trim()).filter((e) => e.startsWith('https://'));
  if (clean.length === 0) return;
  const mode = getPinSyncStorageMode();
  try {
    if (mode === 'postgres') {
      const pool = getPgPool();
      if (!pool) return;
      await ensurePgPushSchema(pool);
      await pool.query(
        'DELETE FROM croce_oro_push_subscriptions WHERE endpoint = ANY($1::text[])',
        [clean]
      );
    } else if (mode === 'file') {
      const all = readLocalPushSubsFile();
      let changed = false;
      for (const ep of clean) {
        if (all[ep]) {
          delete all[ep];
          changed = true;
        }
      }
      if (changed) writeLocalPushSubsFile(all);
    }
  } catch {}
}

