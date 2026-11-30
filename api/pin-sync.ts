// Vercel Serverless Function: /api/pin-sync
// Sincronizzazione multi-dispositivo sicura solo con PIN (senza Google e senza Email/Password)
// Utilizza PostgreSQL lato server (POSTGRES_URL / DATABASE_URL) con autenticazione PIN verificata sul server.
import type { IncomingMessage, ServerResponse } from 'http';
import { handlePinSyncHttpRequest } from '../server-lib/pinSyncStore.js';

export default async function handler(
  req: IncomingMessage & { method?: string; url?: string; body?: any },
  res: ServerResponse & { status?: (code: number) => any; json?: (data: any) => any }
) {
  return handlePinSyncHttpRequest(req, res);
}
