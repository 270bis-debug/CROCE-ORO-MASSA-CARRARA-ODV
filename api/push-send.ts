// Vercel Serverless Function: POST /api/push-send
// Inoltra notifiche Web Push autenticate ad alta priorità (Missioni, Emergenza, Radio, Bacheca, Turni)
import type { IncomingMessage, ServerResponse } from 'http';
import webpush from 'web-push';
import { applyStrictCors, readJsonBody, verifyApiCaller } from '../server-lib/apiAuth.js';
import { listServerPushSubscriptions, removeExpiredServerPushSubscriptions } from '../server-lib/pinSyncStore.js';

function configureWebPush(): { ok: boolean; error?: string } {
  const pub = (
    process.env.VAPID_PUBLIC_KEY ||
    process.env.VITE_VAPID_PUBLIC_KEY ||
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    ''
  ).trim();
  const priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (!pub || !priv) {
    return {
      ok: false,
      error: 'Chiavi VAPID non configurate sul server (imposta VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY su Vercel).',
    };
  }
  try {
    webpush.setVapidDetails('mailto:centrale@croceoromassacarrara.it', pub, priv);
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: `Configurazione chiavi VAPID non valida sul server (${err?.message || 'formato errato'}).`,
    };
  }
}

export default async function handler(
  req: IncomingMessage & { method?: string; body?: any },
  res: ServerResponse & { status?: (code: number) => any; json?: (data: any) => any }
) {
  const sendJson = (status: number, data: any) => {
    if (typeof res.status === 'function' && typeof res.json === 'function') {
      return res.status(status).json(data);
    }
    res.statusCode = status;
    return res.end(JSON.stringify(data));
  };

  try {
    if (!applyStrictCors(req, res, 'POST, OPTIONS')) {
      return sendJson(403, { success: false, error: 'Origine non autorizzata.' });
    }

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      return res.end();
    }
    if (req.method !== 'POST') {
      return sendJson(405, { success: false, error: 'Metodo non consentito' });
    }

    const caller = await verifyApiCaller(req);
    if (!caller.authorized) {
      return sendJson(401, { success: false, error: caller.reason || 'Non autorizzato' });
    }

    const vapidStatus = configureWebPush();
    if (!vapidStatus.ok) {
      return sendJson(503, { success: false, error: vapidStatus.error });
    }

    const body = await readJsonBody(req, 512_000);
    const notifPayload = body?.payload && typeof body.payload === 'object' ? body.payload : null;
    if (!notifPayload) {
      return sendJson(200, { success: true, sent: 0, expiredEndpoints: [] });
    }

    const rawSubsInput = Array.isArray(body?.subscriptions) ? body.subscriptions.slice(0, 300) : [];
    const useServerSubs = Boolean(body?.useServerSubscriptions) || rawSubsInput.length === 0;
    const excludeEndpoint = typeof body?.excludeEndpoint === 'string' ? body.excludeEndpoint.trim() : '';
    const targetAll = Boolean(body?.targetAll);
    const includeAdminRoles = Boolean(body?.includeAdminRoles);
    const excludeVolSet =
      Array.isArray(body?.excludeVolontariIds) && body.excludeVolontariIds.length > 0
        ? new Set<string>(body.excludeVolontariIds.map((x: any) => String(x || '').trim()).filter(Boolean))
        : null;
    const targetVolSet =
      Array.isArray(body?.targetVolontariIds) && body.targetVolontariIds.length > 0
        ? new Set<string>(body.targetVolontariIds.map((x: any) => String(x || '').trim()).filter(Boolean))
        : null;

    const mergedByEndpoint = new Map<string, { endpoint: string; p256dh: string; auth: string }>();
    for (const entry of rawSubsInput) {
      const endpoint = typeof entry?.endpoint === 'string' ? entry.endpoint.trim() : '';
      const p256dh = typeof entry?.p256dh === 'string' ? entry.p256dh.trim() : '';
      const auth = typeof entry?.auth === 'string' ? entry.auth.trim() : '';
      if (!endpoint.startsWith('https://') || !p256dh || !auth) continue;
      if (excludeEndpoint && endpoint === excludeEndpoint) continue;
      const entryVolId = typeof entry?.volontarioId === 'string' ? entry.volontarioId.trim() : '';
      if (excludeVolSet && entryVolId && excludeVolSet.has(entryVolId)) continue;
      mergedByEndpoint.set(endpoint, { endpoint, p256dh, auth });
    }

    if (useServerSubs && (targetAll || targetVolSet || includeAdminRoles)) {
      const serverSubs = await listServerPushSubscriptions().catch(() => []);
      for (const s of serverSubs) {
        if (!s.endpoint.startsWith('https://') || !s.p256dh || !s.auth) continue;
        if (excludeEndpoint && s.endpoint === excludeEndpoint) continue;
        if (excludeVolSet && s.volontarioId && excludeVolSet.has(s.volontarioId)) continue;
        if (!targetAll) {
          const isRoleAdmin = s.role === 'admin' || s.role === 'centrale';
          const matchesAdmin = includeAdminRoles && isRoleAdmin;
          const matchesVol = Boolean(targetVolSet && s.volontarioId && targetVolSet.has(s.volontarioId));
          if (!matchesAdmin && !matchesVol) continue;
        }
        if (!mergedByEndpoint.has(s.endpoint)) {
          mergedByEndpoint.set(s.endpoint, {
            endpoint: s.endpoint,
            p256dh: s.p256dh,
            auth: s.auth,
          });
        }
      }
    }

    const rawSubs = Array.from(mergedByEndpoint.values()).slice(0, 350);
    if (rawSubs.length === 0) {
      return sendJson(200, { success: true, sent: 0, expiredEndpoints: [] });
    }

  const isBachecaNotif =
    notifPayload.tipo === 'bacheca_post' ||
    notifPayload.tipo === 'bacheca_corso' ||
    notifPayload.tipo === 'bacheca_commento';
  const isAssembleaSondaggioNotif =
    notifPayload.tipo === 'sondaggio' ||
    notifPayload.tipo === 'convocazione' ||
    notifPayload.tipo === 'modifica_movimento_magazzino';
  const isMissionAutonomousNotif = notifPayload.tipo === 'mission_autonomous';
  const isMissionNotif =
    notifPayload.tipo === 'mission_dispatch' ||
    notifPayload.tipo === 'mission_ring';
  const isTurnoNotif = notifPayload.tipo === 'turno_update';

  const rawPreview =
    isBachecaNotif && notifPayload.postPreview && typeof notifPayload.postPreview === 'object'
      ? notifPayload.postPreview
      : null;
  const postPreview =
    rawPreview && rawPreview.id && rawPreview.titolo
      ? {
          id: String(rawPreview.id).slice(0, 128),
          titolo: String(rawPreview.titolo).slice(0, 200),
          contenuto: String(rawPreview.contenuto || '').slice(0, 600),
          sezioneTargetId: String(rawPreview.sezioneTargetId || 'tutte').slice(0, 128),
          sezioneTargetNome: String(rawPreview.sezioneTargetNome || 'Tutte le Sezioni Territoriali').slice(0, 140),
          priorita: String(rawPreview.priorita || 'Ordinaria').slice(0, 32),
          categoria: String(rawPreview.categoria || 'Comunicazione Generale').slice(0, 64),
          dataPubblicazione: String(rawPreview.dataPubblicazione || '').slice(0, 24),
          oraPubblicazione: String(rawPreview.oraPubblicazione || '').slice(0, 16),
          autore: String(rawPreview.autore || 'Direzione').slice(0, 100),
          attiva: true,
          evidenziata: Boolean(rawPreview.evidenziata),
          richiedePresaVisione: Boolean(rawPreview.richiedePresaVisione),
          updatedAt: typeof rawPreview.updatedAt === 'number' ? rawPreview.updatedAt : Date.now(),
        }
      : undefined;

  const serializedPayload = JSON.stringify({
    title: String(notifPayload.title || '📻 RADIO CROCE ORO').slice(0, 140),
    body: String(notifPayload.body || 'Comunicazione operativa in arrivo.').slice(0, 260),
    tag: String(notifPayload.tag || `croce-oro-${Date.now()}`).slice(0, 80),
    urgenza: String(notifPayload.urgenza || (notifPayload.isEmergency || isMissionNotif ? 'ROSSO' : 'GIALLO')),
    soundType: String(notifPayload.soundType || (isMissionNotif ? 'sirena' : 'cicalino')),
    tipo: String(notifPayload.tipo || 'radio_ptt'),
    codice: String(notifPayload.codice || '').slice(0, 64),
    postId: String(notifPayload.postId || '').slice(0, 128),
    ...(postPreview ? { postPreview } : {}),
    channelId: String(notifPayload.channelId || 'general').slice(0, 96),
    transmissionId: String(notifPayload.transmissionId || '').slice(0, 96),
    speakerName: String(notifPayload.speakerName || '').slice(0, 120),
    source: String(notifPayload.source || 'Centrale Operativa').slice(0, 120),
    isEmergency: Boolean(notifPayload.isEmergency || isMissionNotif),
    requireInteraction: Boolean(notifPayload.requireInteraction ?? (notifPayload.isEmergency || isMissionNotif)),
    timestamp: Date.now(),
  });

  let sent = 0;
  const expiredEndpoints: string[] = [];

  await Promise.all(
    rawSubs.map(async (entry) => {
      try {
        await webpush.sendNotification(
          { endpoint: entry.endpoint, keys: { p256dh: entry.p256dh, auth: entry.auth } },
          serializedPayload,
          {
            urgency: 'high',
            TTL: isBachecaNotif || isAssembleaSondaggioNotif || isTurnoNotif ? 86400 : isMissionNotif || isMissionAutonomousNotif ? 600 : notifPayload.isEmergency ? 120 : 60,
            headers: { Urgency: 'high' },
          }
        );
        sent++;
      } catch (err: any) {
        if (err?.statusCode === 410 || err?.statusCode === 404) {
          expiredEndpoints.push(entry.endpoint);
        }
      }
    })
  );

  if (expiredEndpoints.length > 0) {
    removeExpiredServerPushSubscriptions(expiredEndpoints).catch(() => {});
  }

    return sendJson(200, { success: true, sent, expiredEndpoints });
  } catch (err: any) {
    return sendJson(500, {
      success: false,
      error: `Errore interno inoltro Push (${err?.message || 'imprevisto'}).`,
    });
  }
}
