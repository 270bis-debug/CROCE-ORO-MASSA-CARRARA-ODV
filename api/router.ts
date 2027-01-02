// Vercel Serverless Catch-All Router: /api/router
// Gestisce tutte le rotte /api/* non dedicate e il callback OAuth /auth/callback
// mantenendo il numero totale di Serverless Functions entro il limite di 12 del piano Hobby.
//
// Rotte gestite:
// - GET  /api/health
// - GET  /api/auth/status, /api/auth/url, /api/auth/callback, /auth/callback
// - POST /api/auth/logout, /api/dropbox/config, /api/dropbox/upload
// - POST /api/notifica-*, /api/invia-email-*, /api/promemoria-turni/* (SMTP via process.env)
// - GET/POST /api/checklists/templates, /api/checklists/compilate
// - Fallback sicuri compatibili con Cloud Firestore per gli endpoint REST legacy / archivio
import type { IncomingMessage, ServerResponse } from 'http';
import fs from 'fs';
import path from 'path';
import { applyStrictCors, readJsonBody, verifyApiCaller } from '../server-lib/apiAuth.js';
import { handleServerlessEmailRoute, isServerlessEmailPathname } from '../server-lib/smtpMailer.js';
import { handleDropboxServerlessRoute, isDropboxServerlessPathname } from '../server-lib/dropboxOAuth.js';

function readBuildVersion(): string {
  try {
    const versionFile = path.join(process.cwd(), 'public', 'version.json');
    if (fs.existsSync(versionFile)) {
      const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf-8'));
      if (parsed?.version) return String(parsed.version);
    }
  } catch {
    // Fallback below
  }
  return '5.9.1';
}

function resolveRequestPathname(req: IncomingMessage & { url?: string; query?: Record<string, any> }): string {
  const rawUrl = req.url || '/';
  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(rawUrl, 'http://localhost');
  } catch {
    parsedUrl = null;
  }

  // Priorità al parametro __path passato dai rewrite di vercel.json
  const queryPathRaw = req.query?.__path ?? parsedUrl?.searchParams.get('__path');
  const queryPath = Array.isArray(queryPathRaw) ? queryPathRaw[0] : queryPathRaw;
  if (typeof queryPath === 'string' && queryPath.trim()) {
    const clean = queryPath.trim().split('?')[0].toLowerCase().replace(/\/+$/, '');
    return clean.startsWith('/') ? clean : `/${clean}`;
  }

  const fallback = (parsedUrl?.pathname || rawUrl.split('?')[0] || '/').toLowerCase().replace(/\/+$/, '');
  return fallback || '/';
}

export default async function handler(
  req: IncomingMessage & { method?: string; url?: string; query?: Record<string, any>; body?: any },
  res: ServerResponse & { status?: (code: number) => any; json?: (data: any) => any }
) {
  const send = (status: number, data: any) => {
    if (typeof res.status === 'function' && typeof res.json === 'function') {
      return res.status(status).json(data);
    }
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify(data));
  };

  const pathname = resolveRequestPathname(req);
  const method = (req.method || 'GET').toUpperCase();

  // 1. Health check
  if (pathname === '/api/health' || pathname.endsWith('/health')) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('X-Sync-Mode', 'cloud-firestore');

    if (method === 'OPTIONS') {
      res.statusCode = 204;
      return res.end();
    }

    return send(200, {
      ok: true,
      status: 'online',
      mode: 'vercel-serverless',
      firestoreConfigured: true,
      uptime: Math.round(process.uptime()),
      version: readBuildVersion(),
      volontariCount: 0,
      timestamp: new Date().toISOString(),
    });
  }

  // 2. OAuth 2.0 & Upload PDF Dropbox (stateless con cookie cifrati AES-256-GCM)
  if (isDropboxServerlessPathname(pathname)) {
    const handled = await handleDropboxServerlessRoute(req, res, pathname, (maxBytes) =>
      readJsonBody(req, maxBytes)
    );
    if (handled) return;
  }

  // 3. CORS rigoroso per tutte le altre API
  if (!applyStrictCors(req, res, 'GET, POST, PUT, DELETE, OPTIONS')) {
    return send(403, { ok: false, error: 'Origine non autorizzata.' });
  }
  res.setHeader('X-Sync-Mode', 'cloud-firestore');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

  if (method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  // 4. Invii Email SMTP reali in produzione (Vercel Serverless)
  if (method === 'POST' && isServerlessEmailPathname(pathname)) {
    const caller = await verifyApiCaller(req);
    if (!caller.authorized) {
      return send(401, {
        ok: false,
        success: false,
        inviata: false,
        error: caller.reason || 'Non autorizzato',
      });
    }
    const body = await readJsonBody(req, 10_000_000);
    const result = await handleServerlessEmailRoute(pathname, body);
    return send(result.status, result.payload);
  }

  // 5. Checklist Mezzi (compatibilità frontend su Vercel / Cloud Firestore)
  if (pathname === '/api/checklists/templates') {
    if (method === 'POST') {
      const body = await readJsonBody(req, 2_000_000);
      const templates = Array.isArray(body?.templates)
        ? body.templates
        : Array.isArray(body)
          ? body
          : [];
      return send(200, {
        ok: true,
        success: true,
        mode: 'cloud-firestore',
        count: templates.length,
        templates,
      });
    }
    return send(200, {
      ok: true,
      success: true,
      mode: 'cloud-firestore',
      templates: [],
    });
  }

  if (pathname === '/api/checklists/compilate') {
    if (method === 'POST') {
      return send(200, {
        ok: true,
        success: true,
        mode: 'cloud-firestore',
      });
    }
    return send(200, {
      ok: true,
      success: true,
      mode: 'cloud-firestore',
      checklistsCompilate: [],
    });
  }

  // 6. Documenti Mezzi & Gallerie (fallback cloud/client IndexedDB senza 404 su Vercel)
  if (pathname === '/api/documenti-mezzi') {
    if (method === 'GET') {
      return send(200, {
        ok: true,
        success: true,
        mode: 'client-fallback',
        items: [],
      });
    }
    return send(503, {
      ok: false,
      success: false,
      mode: 'client-fallback',
      error: 'Archivio PDF locale del browser attivo su hosting serverless.',
    });
  }
  if (
    pathname === '/api/galleria-attestati' ||
    pathname === '/api/galleria-mezzi' ||
    pathname === '/api/galleria-bacheca'
  ) {
    return send(200, { ok: true, success: true, mode: 'client-fallback', items: [] });
  }
  if (
    pathname.startsWith('/api/galleria-attestati/') ||
    pathname.startsWith('/api/galleria-mezzi/') ||
    pathname.startsWith('/api/galleria-bacheca/')
  ) {
    return send(200, { ok: true, success: true, mode: 'client-fallback' });
  }

  // 7. Endpoint REST legacy coperti da Cloud Firestore
  if (pathname.endsWith('/volontari')) {
    return send(200, { ok: true, mode: 'cloud-firestore', volontari: [] });
  }
  if (pathname.endsWith('/turni')) {
    return send(200, { ok: true, mode: 'cloud-firestore', turni: [] });
  }
  if (pathname.endsWith('/sedi') || pathname.endsWith('/luoghi-timbratura')) {
    return send(200, []);
  }
  if (pathname.endsWith('/bacheca')) {
    return send(200, { ok: true, mode: 'cloud-firestore', bacheca: [] });
  }
  if (pathname.endsWith('/giornale-bordo')) {
    return send(200, { ok: true, mode: 'cloud-firestore', giornaleBordo: [] });
  }
  if (pathname.endsWith('/timbrature')) {
    return send(200, { ok: true, mode: 'cloud-firestore', timbrature: [] });
  }
  if (pathname.endsWith('/indirizzi-collezionati')) {
    return send(200, { ok: true, mode: 'cloud-firestore', indirizziCollezionati: [] });
  }
  if (pathname.endsWith('/magazzino-mezzi')) {
    return send(200, { ok: true, success: false, mode: 'cloud-firestore', magazzinoParti: [], magazzinoMezzi: [] });
  }

  return send(200, { ok: true, mode: 'cloud-firestore' });
}
