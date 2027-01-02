import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express, Request, Response } from 'express';

const DROPBOX_AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize';
const DROPBOX_TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
const DROPBOX_UPLOAD_URL = 'https://content.dropboxapi.com/2/files/upload';
const DROPBOX_ACCOUNT_URL = 'https://api.dropboxapi.com/2/users/get_current_account';
const DROPBOX_SCOPE = 'files.content.write files.content.read account_info.read';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minuti
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 giorni (con refresh token automatico)
const MAX_SESSIONS = 2000;
const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB

export const DROPBOX_STATE_COOKIE_NAME = 'oauth_state_nonce';
export const DROPBOX_SESSION_COOKIE_NAME = 'oauth_session';
export const DROPBOX_PREFS_COOKIE_NAME = 'dropbox_prefs';

export interface DropboxPrefs {
  enabled: boolean;
  folderNote: string;
  folderRicevute: string;
  dividiPerAnno: boolean;
}

const DEFAULT_DROPBOX_PREFS: DropboxPrefs = {
  enabled: true,
  folderNote: '/CroceOro_Contabilita/Note_Di_Debito',
  folderRicevute: '/CroceOro_Contabilita/Ricevute',
  dividiPerAnno: true,
};

interface PendingStateEntry {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

interface DropboxSessionEntry {
  accessToken: string;
  refreshToken?: string;
  accessTokenExpiresAt: number;
  accountEmail?: string;
  accountName?: string;
  expiresAt: number;
}

interface StatelessStatePayload {
  state: string;
  nonce: string;
  codeVerifier: string;
  exp: number;
}

const globalStore = globalThis as typeof globalThis & {
  __croceOroDropboxPendingStates?: Map<string, PendingStateEntry>;
  __croceOroDropboxSessions?: Map<string, DropboxSessionEntry>;
};

const pendingStates = (globalStore.__croceOroDropboxPendingStates ??= new Map());
const sessions = (globalStore.__croceOroDropboxSessions ??= new Map());

/**
 * Legge le credenziali Dropbox dal server supportando:
 * 1) Variabile singola combinata DROPBOX_CONFIG (formato "APP_KEY:APP_SECRET" oppure JSON {"clientId":"...","clientSecret":"..."})
 * 2) Oppure le due variabili separate DROPBOX_CLIENT_ID e DROPBOX_CLIENT_SECRET (compatibilità completa).
 */
export function getDropboxCredentials(): { clientId: string; clientSecret: string } {
  const separateId = (process.env['DROPBOX_CLIENT_ID'] || '').trim();
  const separateSecret = (process.env['DROPBOX_CLIENT_SECRET'] || '').trim();
  if (separateId && separateSecret) {
    return { clientId: separateId, clientSecret: separateSecret };
  }

  const combined = (process.env['DROPBOX_CONFIG'] || '').trim();
  if (combined) {
    if (combined.startsWith('{')) {
      try {
        const parsed = JSON.parse(combined) as Record<string, unknown>;
        const cid = String(
          parsed['clientId'] ?? parsed['client_id'] ?? parsed['appKey'] ?? parsed['id'] ?? ''
        ).trim();
        const csec = String(
          parsed['clientSecret'] ??
            parsed['client_secret'] ??
            parsed['appSecret'] ??
            parsed['secret'] ??
            ''
        ).trim();
        if (cid && csec) {
          return { clientId: cid, clientSecret: csec };
        }
      } catch {
        // Fallback al formato separato da ":"
      }
    }
    const sepIdx = combined.indexOf(':');
    if (sepIdx > 0 && sepIdx < combined.length - 1) {
      const cid = combined.slice(0, sepIdx).trim();
      const csec = combined.slice(sepIdx + 1).trim();
      if (cid && csec) {
        return { clientId: cid, clientSecret: csec };
      }
    }
  }

  return { clientId: separateId, clientSecret: separateSecret };
}

function getEncryptionKey(creds: { clientId: string; clientSecret: string }): Buffer {
  const seed = `croce-oro-dropbox-v1:${creds.clientSecret}:${creds.clientId}`;
  return crypto.createHash('sha256').update(seed, 'utf8').digest();
}

function encryptCookiePayload(payload: unknown, creds: { clientId: string; clientSecret: string }): string {
  const key = getEncryptionKey(creds);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function decryptCookiePayload<T>(
  raw: string | undefined,
  creds: { clientId: string; clientSecret: string }
): T | null {
  if (!raw || !creds.clientId || !creds.clientSecret) return null;
  try {
    const buf = Buffer.from(raw, 'base64url');
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const key = getEncryptionKey(creds);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return null;
  }
}

function getStaticAppUrl(): string | null {
  const raw = (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(raw)) {
    try {
      new URL(raw);
      return raw;
    } catch {
      return null;
    }
  }
  return null;
}

function isVercelRuntime(): boolean {
  return process.env['VERCEL'] === '1' || process.env['VERCEL'] === 'true';
}

function getRequestOriginForVercel(headers: IncomingMessage['headers']): string | null {
  const rawHost = headers['x-forwarded-host'] || headers['host'];
  const host = (Array.isArray(rawHost) ? rawHost[0] : rawHost || '').split(',')[0].trim();
  if (!host || !/^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) return null;
  const rawProto = headers['x-forwarded-proto'];
  const proto = (Array.isArray(rawProto) ? rawProto[0] : rawProto || 'https').split(',')[0].trim();
  const safeProto = proto === 'http' || proto === 'https' ? proto : 'https';
  try {
    return new URL(`${safeProto}://${host}`).origin;
  } catch {
    return null;
  }
}

function getAppUrl(headers?: IncomingMessage['headers']): string {
  const staticUrl = getStaticAppUrl();
  if (staticUrl) return staticUrl;
  if (isVercelRuntime()) {
    if (headers) {
      const reqOrigin = getRequestOriginForVercel(headers);
      if (reqOrigin) return reqOrigin;
    }
    const prodHost = (process.env['VERCEL_PROJECT_PRODUCTION_URL'] || process.env['VERCEL_URL'] || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
    if (prodHost) return `https://${prodHost}`;
  }
  return 'http://localhost:3000';
}

function isAllowedRequestOrigin(
  originHeader: string | undefined,
  headers?: IncomingMessage['headers']
): boolean {
  if (!originHeader) return false;
  let parsedOrigin: string;
  try {
    parsedOrigin = new URL(originHeader).origin;
  } catch {
    return false;
  }
  const staticUrl = getStaticAppUrl();
  if (staticUrl) {
    try {
      if (parsedOrigin === new URL(staticUrl).origin) return true;
    } catch {
      // ignora
    }
  }
  if (isVercelRuntime() && headers) {
    const reqOrigin = getRequestOriginForVercel(headers);
    if (reqOrigin && parsedOrigin === reqOrigin) return true;
  }
  if (!staticUrl && !isVercelRuntime()) {
    return parsedOrigin === 'http://localhost:3000';
  }
  return false;
}

function getRedirectUri(headers?: IncomingMessage['headers'], callbackPath = '/auth/callback'): string {
  return `${getAppUrl(headers)}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function appendSetCookie(res: ServerResponse, cookieValue: string): void {
  const prev = res.getHeader('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', cookieValue);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev.map(String), cookieValue]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookieValue]);
  }
}

function buildCookieHeader(
  name: string,
  value: string,
  opts: { path: string; maxAge?: number; expiresEpoch0?: boolean }
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${opts.path}`, 'HttpOnly', 'Secure', 'SameSite=None'];
  if (opts.expiresEpoch0) {
    parts.push('Max-Age=0');
    parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  } else if (typeof opts.maxAge === 'number') {
    parts.push(`Max-Age=${Math.floor(opts.maxAge)}`);
  }
  return parts.join('; ');
}

function createOAuthState(): { state: string; nonce: string; codeVerifier: string; codeChallenge: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const { codeVerifier, codeChallenge } = createPkcePair();
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce, codeVerifier, codeChallenge };
}

function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: boolean; codeVerifier?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const ok =
    expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
  if (!ok) return { valid: false };
  return { valid: true, codeVerifier: entry.codeVerifier };
}

function saveSession(sessionId: string, entry: DropboxSessionEntry): void {
  const now = Date.now();
  for (const [key, existing] of sessions.entries()) {
    if (existing.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, entry);
}

function getSession(sessionId: string | undefined): DropboxSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

function deleteSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Autenticazione Dropbox non riuscita' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Dropbox collegato con successo. Questa finestra si chiuderà automaticamente.'
    : 'Collegamento Dropbox non riuscito. Puoi chiudere questa finestra e riprovare.';

  return `<!doctype html>
<html lang="it">
  <head><meta charset="utf-8" /><title>Collegamento Dropbox</title></head>
  <body style="font-family:sans-serif;background:#0f172a;color:#e2e8f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

export function normalizeDropboxFolder(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/\\/g, '/');
  if (!trimmed) return fallback;
  const segments = trimmed
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..')
    .map((s) => s.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_'));
  if (segments.length === 0) return fallback;
  return '/' + segments.join('/').slice(0, 240);
}

function sanitizePdfFilename(raw: unknown, fallbackPrefix: string): string {
  const base = typeof raw === 'string' ? raw.trim() : '';
  const withoutDirs = base.split(/[\\/]/).pop() || '';
  const cleaned = withoutDirs
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 140);
  const safeBase = cleaned || `${fallbackPrefix}_${Date.now()}.pdf`;
  return safeBase.toLowerCase().endsWith('.pdf') ? safeBase : `${safeBase}.pdf`;
}

function httpHeaderSafeJson(v: unknown): string {
  return JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => {
    return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
  });
}

function sanitizePrefsObject(raw: any): DropboxPrefs {
  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_DROPBOX_PREFS.enabled,
    folderNote: normalizeDropboxFolder(raw?.folderNote, DEFAULT_DROPBOX_PREFS.folderNote),
    folderRicevute: normalizeDropboxFolder(raw?.folderRicevute, DEFAULT_DROPBOX_PREFS.folderRicevute),
    dividiPerAnno:
      typeof raw?.dividiPerAnno === 'boolean'
        ? raw.dividiPerAnno
        : DEFAULT_DROPBOX_PREFS.dividiPerAnno,
  };
}

function getPrefsFilePath(dataDir: string): string {
  return path.join(dataDir, 'dropbox_prefs.json');
}

function loadDropboxPrefs(dataDir: string | null, cookies?: Record<string, string>): DropboxPrefs {
  if (dataDir) {
    try {
      const file = getPrefsFilePath(dataDir);
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        return sanitizePrefsObject(parsed);
      }
    } catch {
      // Fallback cookie/default
    }
  }
  const cookieRaw = cookies?.[DROPBOX_PREFS_COOKIE_NAME];
  if (cookieRaw) {
    try {
      return sanitizePrefsObject(JSON.parse(cookieRaw));
    } catch {
      // Fallback default
    }
  }
  return { ...DEFAULT_DROPBOX_PREFS };
}

function saveDropboxPrefs(dataDir: string | null, prefs: DropboxPrefs): DropboxPrefs {
  const safe: DropboxPrefs = {
    enabled: Boolean(prefs.enabled),
    folderNote: normalizeDropboxFolder(prefs.folderNote, DEFAULT_DROPBOX_PREFS.folderNote),
    folderRicevute: normalizeDropboxFolder(prefs.folderRicevute, DEFAULT_DROPBOX_PREFS.folderRicevute),
    dividiPerAnno: Boolean(prefs.dividiPerAnno),
  };
  if (dataDir) {
    try {
      if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(getPrefsFilePath(dataDir), JSON.stringify(safe, null, 2), 'utf8');
    } catch (err) {
      console.error('[Dropbox] Impossibile salvare preferenze cartelle:', err);
    }
  }
  return safe;
}

async function fetchValidDropboxAccessToken(session: DropboxSessionEntry): Promise<{
  accessToken: string;
  refreshed: boolean;
}> {
  const now = Date.now();
  if (session.accessToken && session.accessTokenExpiresAt > now + 60_000) {
    return { accessToken: session.accessToken, refreshed: false };
  }
  if (!session.refreshToken) {
    throw new Error('Sessione Dropbox scaduta. Riconnetti il tuo account Dropbox.');
  }
  const { clientId, clientSecret } = getDropboxCredentials();
  if (!clientId || !clientSecret) {
    throw new Error('Credenziali Dropbox non configurate sul server.');
  }

  const resp = await fetch(DROPBOX_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Impossibile rinnovare il token Dropbox.');
  }
  session.accessToken = data.access_token;
  session.accessTokenExpiresAt = now + (Number(data.expires_in) || 14400) * 1000;
  return { accessToken: session.accessToken, refreshed: true };
}

async function uploadPdfCore(
  session: DropboxSessionEntry,
  body: any,
  prefs: DropboxPrefs
): Promise<{
  status: number;
  payload: Record<string, unknown>;
  tokenRefreshed: boolean;
}> {
  const tipo = body?.tipo === 'nota' ? 'nota' : body?.tipo === 'ricevuta' ? 'ricevuta' : null;
  if (!tipo) {
    return {
      status: 400,
      payload: { success: false, error: 'Tipologia documento non valida.' },
      tokenRefreshed: false,
    };
  }
  const pdfBase64 = typeof body?.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';
  if (!pdfBase64) {
    return {
      status: 400,
      payload: { success: false, error: 'Contenuto PDF mancante.' },
      tokenRefreshed: false,
    };
  }

  let pdfBuffer: Buffer;
  try {
    const cleanB64 = pdfBase64.includes(',') ? pdfBase64.split(',').pop() || '' : pdfBase64;
    pdfBuffer = Buffer.from(cleanB64, 'base64');
  } catch {
    return {
      status: 400,
      payload: { success: false, error: 'Codifica PDF non valida.' },
      tokenRefreshed: false,
    };
  }

  if (pdfBuffer.length < 10 || pdfBuffer.length > MAX_PDF_BYTES) {
    return {
      status: 400,
      payload: { success: false, error: 'Dimensione PDF non valida (massimo 15 MB).' },
      tokenRefreshed: false,
    };
  }
  if (pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    return {
      status: 400,
      payload: { success: false, error: 'Il file inviato non è un documento PDF valido.' },
      tokenRefreshed: false,
    };
  }

  const baseFolder = tipo === 'nota' ? prefs.folderNote : prefs.folderRicevute;
  const rawYear =
    typeof body?.anno === 'string' || typeof body?.anno === 'number' ? String(body.anno) : '';
  const validYear = /^\d{4}$/.test(rawYear) ? rawYear : '';
  const targetFolder = prefs.dividiPerAnno && validYear ? `${baseFolder}/${validYear}` : baseFolder;
  const safeFilename = sanitizePdfFilename(
    body?.filename,
    tipo === 'nota' ? 'Nota_Di_Debito' : 'Ricevuta'
  );
  const dropboxPath = `${targetFolder}/${safeFilename}`;
  const shouldOverwrite = Boolean(body?.overwrite);

  let tokenRefreshed = false;
  try {
    const tokenInfo = await fetchValidDropboxAccessToken(session);
    tokenRefreshed = tokenInfo.refreshed;
    const uploadResp = await fetch(DROPBOX_UPLOAD_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenInfo.accessToken}`,
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': httpHeaderSafeJson({
          path: dropboxPath,
          mode: shouldOverwrite ? 'overwrite' : 'add',
          autorename: !shouldOverwrite,
          mute: false,
          strict_conflict: false,
        }),
      },
      body: new Uint8Array(pdfBuffer),
    });

    const uploadData = (await uploadResp.json().catch(() => ({}))) as any;
    if (!uploadResp.ok) {
      const msg =
        uploadData?.error_summary ||
        uploadData?.error?.['.tag'] ||
        'Errore durante il caricamento su Dropbox';
      return { status: 500, payload: { success: false, error: msg }, tokenRefreshed };
    }

    return {
      status: 200,
      payload: {
        success: true,
        pathDisplay: uploadData?.path_display || dropboxPath,
        name: uploadData?.name || safeFilename,
      },
      tokenRefreshed,
    };
  } catch (err: any) {
    console.error('[Dropbox] Errore upload PDF:', err);
    return {
      status: 500,
      payload: {
        success: false,
        error: err?.message || 'Errore di connessione con Dropbox.',
      },
      tokenRefreshed,
    };
  }
}

async function exchangeCodeForSession(
  code: string,
  codeVerifier: string,
  redirectUri: string,
  creds: { clientId: string; clientSecret: string }
): Promise<DropboxSessionEntry> {
  const tokenResp = await fetch(DROPBOX_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  });
  const tokenData = (await tokenResp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!tokenResp.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || 'Scambio token fallito');
  }

  let accountEmail: string | undefined;
  let accountName: string | undefined;
  try {
    const accResp = await fetch(DROPBOX_ACCOUNT_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (accResp.ok) {
      const accJson = (await accResp.json().catch(() => null)) as any;
      if (typeof accJson?.email === 'string') accountEmail = accJson.email;
      if (typeof accJson?.name?.display_name === 'string') {
        accountName = accJson.name.display_name;
      }
    }
  } catch {
    // Non bloccante
  }

  const now = Date.now();
  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    accessTokenExpiresAt: now + (Number(tokenData.expires_in) || 14400) * 1000,
    accountEmail,
    accountName,
    expiresAt: now + SESSION_TTL_MS,
  };
}

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

/**
 * Monta le rotte OAuth e Upload Dropbox sul server Express principale (AI Studio / Node.js).
 */
export function registerDropboxRoutes(app: Express, dataDir: string): void {
  app.get('/api/auth/url', (req: Request, res: Response) => {
    const creds = getDropboxCredentials();
    if (!creds.clientId || !creds.clientSecret) {
      res.status(500).json({
        error: 'DROPBOX_CONFIG (o DROPBOX_CLIENT_ID/DROPBOX_CLIENT_SECRET) non configurato.',
      });
      return;
    }
    const { state, nonce, codeChallenge } = createOAuthState();
    res.cookie(DROPBOX_STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_OPTIONS,
      maxAge: STATE_TTL_MS,
    });

    const params = new URLSearchParams({
      client_id: creds.clientId,
      redirect_uri: getRedirectUri(req.headers, '/auth/callback'),
      response_type: 'code',
      token_access_type: 'offline',
      scope: DROPBOX_SCOPE,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.json({ url: `${DROPBOX_AUTHORIZE_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const cookies = parseCookies(req.headers.cookie);
    const stateNonce = cookies[DROPBOX_STATE_COOKIE_NAME];

    res.clearCookie(DROPBOX_STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

    const stateResult = consumeOAuthState(state, stateNonce);
    if (error || !code || !stateResult.valid || !stateResult.codeVerifier) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Stato OAuth non valido o scaduto'));
      return;
    }

    const creds = getDropboxCredentials();
    if (!creds.clientId || !creds.clientSecret) {
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Credenziali Dropbox mancanti sul server'));
      return;
    }

    try {
      const sessionEntry = await exchangeCodeForSession(
        code,
        stateResult.codeVerifier,
        getRedirectUri(req.headers, '/auth/callback'),
        creds
      );
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSession(sessionId, sessionEntry);

      res.cookie(DROPBOX_SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: SESSION_TTL_MS,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('[Dropbox] Errore callback OAuth:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Errore durante la connessione a Dropbox'));
    }
  });

  app.get('/api/auth/status', (req: Request, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    const session = getSession(cookies[DROPBOX_SESSION_COOKIE_NAME]);
    const creds = getDropboxCredentials();
    const configured = Boolean(creds.clientId && creds.clientSecret);
    res.json({
      configured,
      connected: Boolean(session),
      accountEmail: session?.accountEmail || null,
      accountName: session?.accountName || null,
      config: loadDropboxPrefs(dataDir, cookies),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin, req.headers)) {
      res.status(403).json({ error: 'Origine non autorizzata' });
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    deleteSession(cookies[DROPBOX_SESSION_COOKIE_NAME]);
    res.clearCookie(DROPBOX_SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  app.post('/api/dropbox/config', (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin, req.headers)) {
      res.status(403).json({ error: 'Origine non autorizzata' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const saved = saveDropboxPrefs(dataDir, {
      enabled: Boolean(body.enabled),
      folderNote: body.folderNote,
      folderRicevute: body.folderRicevute,
      dividiPerAnno: Boolean(body.dividiPerAnno),
    });
    res.cookie(DROPBOX_PREFS_COOKIE_NAME, JSON.stringify(saved), {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 365 * 24 * 60 * 60 * 1000,
    });
    res.json({ success: true, config: saved });
  });

  app.post('/api/dropbox/upload', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin, req.headers)) {
      res.status(403).json({ success: false, error: 'Origine non autorizzata' });
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    const session = getSession(cookies[DROPBOX_SESSION_COOKIE_NAME]);
    if (!session) {
      res.status(401).json({
        success: false,
        error: 'Account Dropbox non collegato. Connetti Dropbox dalle impostazioni.',
      });
      return;
    }
    const prefs = loadDropboxPrefs(dataDir, cookies);
    const result = await uploadPdfCore(session, req.body, prefs);
    res.status(result.status).json(result.payload);
  });
}

export function isDropboxServerlessPathname(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '');
  return (
    clean === '/api/auth/url' ||
    clean === '/api/auth/status' ||
    clean === '/api/auth/logout' ||
    clean === '/api/auth/callback' ||
    clean === '/auth/callback' ||
    clean === '/api/dropbox/config' ||
    clean === '/api/dropbox/upload'
  );
}

/**
 * Gestore stateless per Vercel Serverless Functions (api/router.ts).
 * Usa cookie cifrati AES-256-GCM (HttpOnly; Secure; SameSite=None) per funzionare su qualsiasi
 * istanza serverless senza database né variabili d'ambiente extra.
 */
export async function handleDropboxServerlessRoute(
  req: IncomingMessage & { method?: string; url?: string },
  res: ServerResponse,
  pathname: string,
  readBodyFn: (maxBytes: number) => Promise<any>
): Promise<boolean> {
  const clean = pathname.replace(/\/+$/, '');
  if (!isDropboxServerlessPathname(clean)) return false;

  const sendJson = (status: number, data: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.end(JSON.stringify(data));
  };

  const sendHtml = (status: number, html: string) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.end(html);
  };

  const cookies = parseCookies(req.headers.cookie);
  const creds = getDropboxCredentials();
  const configured = Boolean(creds.clientId && creds.clientSecret);
  const method = (req.method || 'GET').toUpperCase();

  // 1. GET /api/auth/status
  if (clean === '/api/auth/status' && method === 'GET') {
    const session = configured
      ? decryptCookiePayload<DropboxSessionEntry>(cookies[DROPBOX_SESSION_COOKIE_NAME], creds)
      : null;
    const validSession = session && session.expiresAt > Date.now() ? session : null;
    sendJson(200, {
      configured,
      connected: Boolean(validSession),
      accountEmail: validSession?.accountEmail || null,
      accountName: validSession?.accountName || null,
      config: loadDropboxPrefs(null, cookies),
    });
    return true;
  }

  // 2. GET /api/auth/url
  if (clean === '/api/auth/url' && method === 'GET') {
    if (!configured) {
      sendJson(500, {
        error: 'Configura la variabile DROPBOX_CONFIG (APP_KEY:APP_SECRET) su Vercel.',
      });
      return true;
    }
    const state = crypto.randomBytes(24).toString('hex');
    const nonce = crypto.randomBytes(16).toString('hex');
    const { codeVerifier, codeChallenge } = createPkcePair();
    const statePayload: StatelessStatePayload = {
      state,
      nonce,
      codeVerifier,
      exp: Date.now() + STATE_TTL_MS,
    };
    const encryptedState = encryptCookiePayload(statePayload, creds);
    appendSetCookie(
      res,
      buildCookieHeader(DROPBOX_STATE_COOKIE_NAME, encryptedState, {
        path: '/auth/callback',
        maxAge: Math.floor(STATE_TTL_MS / 1000),
      })
    );

    const params = new URLSearchParams({
      client_id: creds.clientId,
      redirect_uri: getRedirectUri(req.headers, '/auth/callback'),
      response_type: 'code',
      token_access_type: 'offline',
      scope: DROPBOX_SCOPE,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });
    sendJson(200, { url: `${DROPBOX_AUTHORIZE_URL}?${params.toString()}` });
    return true;
  }

  // 3. GET /auth/callback o /api/auth/callback
  if ((clean === '/auth/callback' || clean === '/api/auth/callback') && method === 'GET') {
    const reqUrl = new URL(req.url || '/auth/callback', getAppUrl(req.headers));
    const error = reqUrl.searchParams.get('error') || undefined;
    const code = reqUrl.searchParams.get('code') || undefined;
    const incomingState = reqUrl.searchParams.get('state') || undefined;

    appendSetCookie(
      res,
      buildCookieHeader(DROPBOX_STATE_COOKIE_NAME, '', {
        path: '/auth/callback',
        expiresEpoch0: true,
      })
    );

    if (!configured) {
      sendHtml(500, renderOAuthCallbackHtml(false, 'Credenziali Dropbox mancanti sul server'));
      return true;
    }

    const statePayload = decryptCookiePayload<StatelessStatePayload>(
      cookies[DROPBOX_STATE_COOKIE_NAME],
      creds
    );
    const stateMatches = (() => {
      if (!incomingState || !statePayload?.state) return false;
      const a = Buffer.from(incomingState, 'utf8');
      const b = Buffer.from(statePayload.state, 'utf8');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    })();

    if (
      error ||
      !code ||
      !statePayload ||
      statePayload.exp <= Date.now() ||
      !stateMatches ||
      !statePayload.codeVerifier
    ) {
      sendHtml(400, renderOAuthCallbackHtml(false, error || 'Stato OAuth non valido o scaduto'));
      return true;
    }

    try {
      const sessionEntry = await exchangeCodeForSession(
        code,
        statePayload.codeVerifier,
        getRedirectUri(req.headers, '/auth/callback'),
        creds
      );
      const encryptedSession = encryptCookiePayload(sessionEntry, creds);
      appendSetCookie(
        res,
        buildCookieHeader(DROPBOX_SESSION_COOKIE_NAME, encryptedSession, {
          path: '/',
          maxAge: Math.floor(SESSION_TTL_MS / 1000),
        })
      );
      sendHtml(200, renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('[Dropbox Vercel] Errore callback OAuth:', err);
      sendHtml(500, renderOAuthCallbackHtml(false, 'Errore durante la connessione a Dropbox'));
    }
    return true;
  }

  // 4. POST /api/auth/logout
  if (clean === '/api/auth/logout' && method === 'POST') {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (!isAllowedRequestOrigin(originHeader, req.headers)) {
      sendJson(403, { error: 'Origine non autorizzata' });
      return true;
    }
    appendSetCookie(
      res,
      buildCookieHeader(DROPBOX_SESSION_COOKIE_NAME, '', {
        path: '/',
        expiresEpoch0: true,
      })
    );
    sendJson(200, { ok: true });
    return true;
  }

  // 5. POST /api/dropbox/config
  if (clean === '/api/dropbox/config' && method === 'POST') {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (!isAllowedRequestOrigin(originHeader, req.headers)) {
      sendJson(403, { error: 'Origine non autorizzata' });
      return true;
    }
    const body = await readBodyFn(32_000);
    const saved = saveDropboxPrefs(null, {
      enabled: Boolean(body?.enabled),
      folderNote: body?.folderNote,
      folderRicevute: body?.folderRicevute,
      dividiPerAnno: Boolean(body?.dividiPerAnno),
    });
    appendSetCookie(
      res,
      buildCookieHeader(DROPBOX_PREFS_COOKIE_NAME, JSON.stringify(saved), {
        path: '/',
        maxAge: 365 * 24 * 60 * 60,
      })
    );
    sendJson(200, { success: true, config: saved });
    return true;
  }

  // 6. POST /api/dropbox/upload
  if (clean === '/api/dropbox/upload' && method === 'POST') {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (!isAllowedRequestOrigin(originHeader, req.headers)) {
      sendJson(403, { success: false, error: 'Origine non autorizzata' });
      return true;
    }
    if (!configured) {
      sendJson(500, {
        success: false,
        error: 'Credenziali Dropbox non configurate sul server.',
      });
      return true;
    }
    const session = decryptCookiePayload<DropboxSessionEntry>(
      cookies[DROPBOX_SESSION_COOKIE_NAME],
      creds
    );
    if (!session || session.expiresAt <= Date.now()) {
      sendJson(401, {
        success: false,
        error: 'Account Dropbox non collegato. Connetti Dropbox dalle impostazioni.',
      });
      return true;
    }
    const body = await readBodyFn(22_000_000);
    const prefs = loadDropboxPrefs(null, cookies);
    const result = await uploadPdfCore(session, body, prefs);
    if (result.tokenRefreshed) {
      const updatedSession = encryptCookiePayload(session, creds);
      appendSetCookie(
        res,
        buildCookieHeader(DROPBOX_SESSION_COOKIE_NAME, updatedSession, {
          path: '/',
          maxAge: Math.floor(SESSION_TTL_MS / 1000),
        })
      );
    }
    sendJson(result.status, result.payload);
    return true;
  }

  sendJson(405, { error: 'Metodo non consentito' });
  return true;
}
