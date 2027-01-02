import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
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

const globalStore = globalThis as typeof globalThis & {
  __croceOroDropboxPendingStates?: Map<string, PendingStateEntry>;
  __croceOroDropboxSessions?: Map<string, DropboxSessionEntry>;
};

const pendingStates = (globalStore.__croceOroDropboxPendingStates ??= new Map());
const sessions = (globalStore.__croceOroDropboxSessions ??= new Map());

function getAppUrl(): string {
  const raw = (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(raw)) {
    try {
      new URL(raw);
      return raw;
    } catch {
      // fallback below
    }
  }
  return 'http://localhost:3000';
}

function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return new URL(originHeader).origin === getExpectedOrigin();
  } catch {
    return false;
  }
}

function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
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

// Dropbox-API-Arg richiede escape ASCII-safe per caratteri non ASCII
function httpHeaderSafeJson(v: unknown): string {
  return JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => {
    return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
  });
}

function getPrefsFilePath(dataDir: string): string {
  return path.join(dataDir, 'dropbox_prefs.json');
}

function loadDropboxPrefs(dataDir: string): DropboxPrefs {
  try {
    const file = getPrefsFilePath(dataDir);
    if (!fs.existsSync(file)) return { ...DEFAULT_DROPBOX_PREFS };
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      enabled: typeof parsed?.enabled === 'boolean' ? parsed.enabled : DEFAULT_DROPBOX_PREFS.enabled,
      folderNote: normalizeDropboxFolder(parsed?.folderNote, DEFAULT_DROPBOX_PREFS.folderNote),
      folderRicevute: normalizeDropboxFolder(parsed?.folderRicevute, DEFAULT_DROPBOX_PREFS.folderRicevute),
      dividiPerAnno:
        typeof parsed?.dividiPerAnno === 'boolean'
          ? parsed.dividiPerAnno
          : DEFAULT_DROPBOX_PREFS.dividiPerAnno,
    };
  } catch {
    return { ...DEFAULT_DROPBOX_PREFS };
  }
}

function saveDropboxPrefs(dataDir: string, prefs: DropboxPrefs): DropboxPrefs {
  const safe: DropboxPrefs = {
    enabled: Boolean(prefs.enabled),
    folderNote: normalizeDropboxFolder(prefs.folderNote, DEFAULT_DROPBOX_PREFS.folderNote),
    folderRicevute: normalizeDropboxFolder(prefs.folderRicevute, DEFAULT_DROPBOX_PREFS.folderRicevute),
    dividiPerAnno: Boolean(prefs.dividiPerAnno),
  };
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(getPrefsFilePath(dataDir), JSON.stringify(safe, null, 2), 'utf8');
  } catch (err) {
    console.error('[Dropbox] Impossibile salvare preferenze cartelle:', err);
  }
  return safe;
}

async function fetchValidDropboxAccessToken(session: DropboxSessionEntry): Promise<string> {
  const now = Date.now();
  if (session.accessToken && session.accessTokenExpiresAt > now + 60_000) {
    return session.accessToken;
  }
  if (!session.refreshToken) {
    throw new Error('Sessione Dropbox scaduta. Riconnetti il tuo account Dropbox.');
  }
  const clientId = (process.env['DROPBOX_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['DROPBOX_CLIENT_SECRET'] || '').trim();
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
  return session.accessToken;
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

export function registerDropboxRoutes(app: Express, dataDir: string): void {
  // 1. Restituisce l'URL di autorizzazione Dropbox e imposta il cookie di binding CSRF
  app.get('/api/auth/url', (_req: Request, res: Response) => {
    const clientId = (process.env['DROPBOX_CLIENT_ID'] || '').trim();
    if (!clientId) {
      res.status(500).json({
        error: 'DROPBOX_CLIENT_ID non configurato in Settings > Secrets.',
      });
      return;
    }
    const { state, nonce, codeChallenge } = createOAuthState();
    res.cookie(DROPBOX_STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_OPTIONS,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri('/auth/callback'),
      response_type: 'code',
      token_access_type: 'offline',
      scope: DROPBOX_SCOPE,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.json({ url: `${DROPBOX_AUTHORIZE_URL}?${params.toString()}` });
  });

  // 2. Callback OAuth (registrata sia con che senza trailing slash)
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

    const clientId = (process.env['DROPBOX_CLIENT_ID'] || '').trim();
    const clientSecret = (process.env['DROPBOX_CLIENT_SECRET'] || '').trim();
    if (!clientId || !clientSecret) {
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Credenziali Dropbox mancanti sul server'));
      return;
    }

    try {
      const tokenResp = await fetch(DROPBOX_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: getRedirectUri('/auth/callback'),
          code_verifier: stateResult.codeVerifier,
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
        // Non bloccante: il collegamento resta valido anche senza display_name
      }

      const now = Date.now();
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSession(sessionId, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        accessTokenExpiresAt: now + (Number(tokenData.expires_in) || 14400) * 1000,
        accountEmail,
        accountName,
        expiresAt: now + SESSION_TTL_MS,
      });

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

  // 3. Stato connessione e preferenze cartelle
  app.get('/api/auth/status', (req: Request, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    const sid = cookies[DROPBOX_SESSION_COOKIE_NAME];
    const session = getSession(sid);
    const configured = Boolean(
      (process.env['DROPBOX_CLIENT_ID'] || '').trim() &&
        (process.env['DROPBOX_CLIENT_SECRET'] || '').trim()
    );
    res.json({
      configured,
      connected: Boolean(session),
      accountEmail: session?.accountEmail || null,
      accountName: session?.accountName || null,
      config: loadDropboxPrefs(dataDir),
    });
  });

  // 4. Disconnessione account Dropbox (verifica Origin per CSRF)
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Origine non autorizzata' });
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    deleteSession(cookies[DROPBOX_SESSION_COOKIE_NAME]);
    res.clearCookie(DROPBOX_SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  // 5. Aggiornamento preferenze cartelle (nessun segreto/token coinvolto)
  app.post('/api/dropbox/config', (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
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
    res.json({ success: true, config: saved });
  });

  // 6. Upload PDF di Ricevuta o Nota di Debito direttamente su Dropbox
  app.post('/api/dropbox/upload', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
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

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const tipo = body.tipo === 'nota' ? 'nota' : body.tipo === 'ricevuta' ? 'ricevuta' : null;
    if (!tipo) {
      res.status(400).json({ success: false, error: 'Tipologia documento non valida.' });
      return;
    }
    const pdfBase64 = typeof body.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';
    if (!pdfBase64) {
      res.status(400).json({ success: false, error: 'Contenuto PDF mancante.' });
      return;
    }

    let pdfBuffer: Buffer;
    try {
      const cleanB64 = pdfBase64.includes(',') ? pdfBase64.split(',').pop() || '' : pdfBase64;
      pdfBuffer = Buffer.from(cleanB64, 'base64');
    } catch {
      res.status(400).json({ success: false, error: 'Codifica PDF non valida.' });
      return;
    }

    if (pdfBuffer.length < 10 || pdfBuffer.length > MAX_PDF_BYTES) {
      res.status(400).json({
        success: false,
        error: 'Dimensione PDF non valida (massimo 15 MB).',
      });
      return;
    }
    if (pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      res.status(400).json({
        success: false,
        error: 'Il file inviato non è un documento PDF valido.',
      });
      return;
    }

    const prefs = loadDropboxPrefs(dataDir);
    const baseFolder = tipo === 'nota' ? prefs.folderNote : prefs.folderRicevute;
    const rawYear = typeof body.anno === 'string' || typeof body.anno === 'number' ? String(body.anno) : '';
    const validYear = /^\d{4}$/.test(rawYear) ? rawYear : '';
    const targetFolder = prefs.dividiPerAnno && validYear ? `${baseFolder}/${validYear}` : baseFolder;
    const safeFilename = sanitizePdfFilename(
      body.filename,
      tipo === 'nota' ? 'Nota_Di_Debito' : 'Ricevuta'
    );
    const dropboxPath = `${targetFolder}/${safeFilename}`;

    const shouldOverwrite = Boolean(body.overwrite);
    try {
      const accessToken = await fetchValidDropboxAccessToken(session);
      const uploadResp = await fetch(DROPBOX_UPLOAD_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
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
        res.status(500).json({ success: false, error: msg });
        return;
      }

      res.json({
        success: true,
        pathDisplay: uploadData?.path_display || dropboxPath,
        name: uploadData?.name || safeFilename,
      });
    } catch (err: any) {
      console.error('[Dropbox] Errore upload PDF:', err);
      res.status(500).json({
        success: false,
        error: err?.message || 'Errore di connessione con Dropbox.',
      });
    }
  });
}
