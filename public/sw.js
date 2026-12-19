// Service Worker per Croce Oro Massa Carrara
// Gestisce:
// 1. Auto-aggiornamento immediato PWA (Google Play Console / Android TWA & Apple iOS Home Screen WebClip)
// 2. Strategia Network-First su navigazione per caricare SEMPRE l'ultima release pubblicata
// 3. Notifiche Push in Background ad Alta Priorità e Risveglio Schermo Bloccato

const CACHE_NAME = 'croce-oro-cache-v5.9.01';
const MANDATORY_PERMS_REVISION = 'radio-bg-audio-push-v1';
const MANDATORY_PERMS_META_CACHE = 'croce-oro-perm-revisions-v1';

const PRECACHE_ASSETS = [
  '/',
  '/manifest.json',
  '/favicon.png',
  '/apple-touch-icon.png',
  '/icon-192-v2.png',
  '/icon-512-v2.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
  '/logo_croce_oro_v2.png',
  '/annuncio_emergenza.wav'
];

// Installazione: scarica gli asset minimi e forza l'attivazione immediata (skipWaiting)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[SW] Precache parziale asset completata con avviso:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// Attivazione: elimina le vecchie cache obsolete e qualsiasi file sorgente/dev eventualmente memorizzato
// PRESERVA tassativamente: localStorage, indexedDB, dati missioni, impostazioni, permessi e credenziali
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key.startsWith('croce-oro-cache-') && key !== CACHE_NAME)
          .map((key) => {
            console.log(`[SW] Rimozione vecchia cache Croce Oro: ${key}`);
            return caches.delete(key);
          })
      );
    }).then(async () => {
      try {
        const currentCache = await caches.open(CACHE_NAME);
        const cachedReqs = await currentCache.keys();
        await Promise.all(
          cachedReqs
            .filter((r) => {
              const p = new URL(r.url).pathname;
              return (
                p.startsWith('/src/') ||
                p.startsWith('/@') ||
                p.startsWith('/node_modules/') ||
                p.endsWith('.ts') ||
                p.endsWith('.tsx') ||
                p.endsWith('.jsx')
              );
            })
            .map((r) => currentCache.delete(r))
        );
      } catch {}
    }).then(() => {
      return self.clients.claim();
    }).then(() => {
      // Invia un broadcast a tutte le finestre aperte per notificare l'aggiornamento
      return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    }).then((clients) => {
      clients.forEach((client) => {
        client.postMessage({
          type: 'SW_VERSION_ACTIVATED',
          version: CACHE_NAME,
          timestamp: Date.now()
        });
      });
    })
  );
});

// Messaggi tra Client e Service Worker
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'CHECK_VERSION') {
    event.source?.postMessage({
      type: 'VERSION_INFO',
      version: CACHE_NAME
    });
  } else if (event.data.type === 'MARK_MANDATORY_PERMS_ACCEPTED') {
    caches.open(MANDATORY_PERMS_META_CACHE).then((metaCache) => {
      metaCache.put(`/__accepted_${MANDATORY_PERMS_REVISION}`, new Response(String(Date.now())));
      metaCache.put(`/__notified_${MANDATORY_PERMS_REVISION}`, new Response(String(Date.now())));
    }).catch(() => {});
  }
});

// Gestione Richieste HTTP (Fetch)
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Intercetta solo richieste GET
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Non intercettare schemi speciali (chrome-extension, blob, etc.)
  if (!url.protocol.startsWith('http')) return;

  // 1. Bypass totale per chiamate API, version endpoint, WebSocket, SSE, moduli sorgente Vite dev e domini esterni
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/version.json' ||
    url.pathname === '/sw.js' ||
    url.pathname.startsWith('/socket.io/') ||
    url.pathname.includes('/sse') ||
    url.pathname.includes('/realtime') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.endsWith('.ts') ||
    url.pathname.endsWith('.tsx') ||
    url.pathname.endsWith('.jsx') ||
    url.pathname.endsWith('.map') ||
    url.search.includes('t=') ||
    url.hostname !== self.location.hostname
  ) {
    return; // Passa direttamente alla rete senza cache
  }

  // 2. Richieste di navigazione HTML: Network-First con fallback a cache
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(req, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          console.log('[SW] Dispositivo offline, caricamento shell da cache');
          const cachedResponse = await caches.match(req);
          if (cachedResponse) return cachedResponse;
          const rootFallback = await caches.match('/');
          if (rootFallback) return rootFallback;
          return new Response('Croce Oro Massa Carrara - Modalità Offline', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        })
    );
    return;
  }

  // 3. Asset statici di build con hash univoco (/assets/*): Stale-While-Revalidate (esclude sempre risposte HTML errate)
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cachedResponse) => {
        const fetchPromise = fetch(req).then((networkResponse) => {
          const ct = (networkResponse.headers.get('content-type') || '').toLowerCase();
          if (networkResponse && networkResponse.status === 200 && !ct.includes('text/html')) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(req, responseClone);
            });
          }
          return networkResponse;
        }).catch(() => cachedResponse);

        return cachedResponse || fetchPromise;
      })
    );
    return;
  }

  // 4. Solo file multimediali, icone e font statici: Cache-First con fallback a rete
  if (/\.(png|jpg|jpeg|gif|svg|ico|webp|woff2?|ttf|mp3|wav)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;

        return fetch(req).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(req, responseClone);
            });
          }
          return networkResponse;
        });
      })
    );
  }
});

// ============================================================================
// GESTIONE NOTIFICHE PUSH AD ALTA PRIORITÀ E RISVEGLIO SCHERMO BLOCCATO
// ============================================================================

self.addEventListener('push', (event) => {
  let data = {
    title: '🚨 ALLERTA SOCCORSO - CROCE ORO',
    body: 'Nuova missione o allarme ricevuto dalla Centrale Operativa.',
    tag: 'croce-oro-emergency',
    urgenza: 'ROSSO',
    source: 'Centrale Operativa',
    soundType: 'telefono',
    codice: '',
    tipo: '',
    channelId: 'general',
    transmissionId: '',
    speakerName: '',
    isEmergency: false,
    timestamp: Date.now()
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    }
  } catch (err) {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  const isMandatoryPermsUpdate = data.tipo === 'mandatory_permissions_update';
  const isBacheca =
    data.tipo === 'bacheca_post' ||
    data.tipo === 'bacheca_corso' ||
    data.tipo === 'bacheca_commento';
  const isSondaggio =
    data.tipo === 'sondaggio' ||
    data.tipo === 'convocazione';
  const isTurno = data.tipo === 'turno_update';
  const isMissionAutonomous = data.tipo === 'mission_autonomous';
  const isMissionDispatch = data.tipo === 'mission_dispatch';
  const isMissionRing = data.tipo === 'mission_ring';
  const isRadioEmergency =
    data.tipo === 'radio_emergency' ||
    (!isMissionAutonomous && !isMissionDispatch && !isMissionRing && !isBacheca && !isSondaggio && !isTurno && Boolean(data.isEmergency));
  const isRadioChannelOn = data.tipo === 'radio_channel_on';
  const isRadioPtt = data.tipo === 'radio_ptt' || data.tipo === 'radio_message' || isRadioChannelOn;

  // Schema di vibrazione distinto per Bacheca, Sondaggi/Assemblee, Turni, Emergenza Radio, Attivazione Canale, PTT, Aggiornamento Permessi, Servizio Autonomo o Missione
  const vibrationPattern = isRadioEmergency
    ? [900, 180, 900, 180, 1200, 250, 1200, 250, 1600]
    : isBacheca || isSondaggio || isTurno
    ? [250, 100, 250]
    : isMissionAutonomous
    ? [300, 120, 300]
    : isMandatoryPermsUpdate
    ? [400, 150, 400, 150, 600]
    : isRadioChannelOn
    ? [360, 110, 360, 110, 520]
    : isRadioPtt
    ? [260, 90, 320, 90, 260]
    : data.urgenza === 'ROSSO' || isMissionRing
    ? [1000, 300, 1000, 300, 1500, 400, 1500, 400, 2000]
    : [600, 200, 600, 200, 1000, 300, 1000];

  const targetUrl = isMandatoryPermsUpdate
    ? '/?permessiObbligatori=radio_bg'
    : isBacheca
      ? `/?apriBacheca=1&postId=${encodeURIComponent(data.postId || '')}`
      : isSondaggio
        ? '/?apriSondaggi=1'
        : isTurno
          ? '/?apriTurni=1'
          : isMissionAutonomous
            ? `/?codice=${encodeURIComponent(data.codice || '')}`
            : isRadioEmergency || isRadioPtt
              ? `/?radioWake=1&radioTipo=${encodeURIComponent(data.tipo || (isRadioEmergency ? 'radio_emergency' : 'radio_ptt'))}&channelId=${encodeURIComponent(data.channelId || 'general')}&transmissionId=${encodeURIComponent(data.transmissionId || '')}&source=${encodeURIComponent(data.speakerName || data.source || 'Radio')}`
              : `/?ring=1&soundType=${data.soundType || 'telefono'}&source=${encodeURIComponent(data.source || 'Centrale')}&codice=${data.codice || ''}`;

  const actions = isMandatoryPermsUpdate
    ? [
        { action: 'open_mandatory_perms', title: '✅ ACCETTA AUTORIZZAZIONI' }
      ]
    : isBacheca
    ? [
        { action: 'open_bacheca', title: data.tipo === 'bacheca_commento' ? '💬 APRI POST E COMMENTI' : '📢 APRI AVVISO' }
      ]
    : isSondaggio
    ? [
        { action: 'open_sondaggi', title: data.tipo === 'convocazione' ? '📜 APRI CONVOCAZIONE' : '🗳️ PARTECIPA AL SONDAGGIO' }
      ]
    : isTurno
    ? [
        { action: 'open_turni', title: '📅 APRI TABELLONE TURNI' }
      ]
    : isMissionAutonomous
    ? [
        { action: 'open_mission', title: '🚑 APRI SERVIZIO AUTONOMO' },
        { action: 'silence_alarm', title: '🔕 Chiudi' }
      ]
    : isRadioEmergency
    ? [
        { action: 'open_radio', title: '🚨 ASCOLTA EMERGENZA RADIO' },
        { action: 'silence_alarm', title: '🔕 Silenzia' }
      ]
    : isRadioPtt
    ? [
        { action: 'open_radio', title: '📻 APRI E ASCOLTA RADIO' },
        { action: 'silence_alarm', title: '🔕 Chiudi' }
      ]
    : [
        { action: 'open_mission', title: '🚨 APRI SCHEDA E SQUILLO' },
        { action: 'silence_alarm', title: '🔕 Silenzia' }
      ];

  const options = {
    body: data.body,
    icon: '/icon-192-v2.png',
    badge: '/icon-192-v2.png',
    ...(data.image ? { image: data.image } : {}),
    vibrate: vibrationPattern,
    tag: isBacheca
      ? (data.tag || `bacheca-${data.postId || Date.now()}`)
      : isSondaggio
      ? (data.tag || `sondaggio-${data.postId || Date.now()}`)
      : isTurno
      ? (data.tag || `turno-${data.turnoId || Date.now()}`)
      : isMissionAutonomous
      ? (data.tag || `auto-${data.codice || 'mission'}`)
      : isRadioPtt && data.channelId
      ? `radio-ch-${data.channelId}`
      : isMissionDispatch
      ? (data.tag || `mission-${data.codice || 'dispatch'}`)
      : (data.tag || 'dispatch') + '-' + Date.now(),
    renotify: true,
    requireInteraction: isBacheca
      ? data.urgenza === 'ROSSO'
      : isSondaggio || isTurno || isMissionAutonomous
      ? false
      : (isRadioEmergency || isRadioChannelOn || isMissionRing || isMissionDispatch || !isRadioPtt),
    silent: false,
    data: {
      url: targetUrl,
      timestamp: Date.now(),
      ...data
    },
    actions
  };

  // Deduplica anti-doppione conforme allo standard Web Push (userVisibleOnly: true):
  // Su Apple iPhone/iPad (iOS 16.4+) e macOS Safari, completare un evento 'push' senza chiamare
  // showNotification() porta WebKit/APNs a revocare la sottoscrizione Push dopo 3 eventi!
  // Quando l'utente è già in primo piano sull'app, mostriamo quindi una notifica silenziosa effimera
  // che si auto-chiude subito dopo ~120ms, mantenendo la sottoscrizione 100% valida su iOS/Mac/Chrome.
  const handlePushPromise = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((clients) => {
      let hasFocusedVisibleClient = false;
      clients.forEach((client) => {
        if (client.visibilityState === 'visible' && client.focused === true) {
          hasFocusedVisibleClient = true;
        }
        client.postMessage({
          type: 'REMOTE_PUSH_RECEIVED',
          data: data
        });
        if (isRadioEmergency || isRadioPtt) {
          client.postMessage({
            type: 'RADIO_BACKGROUND_TRIGGER',
            data: data
          });
        }
      });

      const suppressOsBanner =
        hasFocusedVisibleClient &&
        !isMandatoryPermsUpdate &&
        !isRadioEmergency &&
        !isMissionRing;

      if (suppressOsBanner) {
        const fgTag = 'croce-oro-fg-ack';
        return self.registration
          .showNotification(data.title, {
            body: data.body,
            icon: '/icon-192-v2.png',
            badge: '/icon-192-v2.png',
            tag: fgTag,
            silent: true,
            requireInteraction: false,
            data: options.data
          })
          .then(() => new Promise((resolve) => setTimeout(resolve, 120)))
          .then(() => self.registration.getNotifications({ tag: fgTag }))
          .then((list) => {
            list.forEach((n) => {
              try {
                n.close();
              } catch {}
            });
          })
          .catch(() => {});
      }
      return self.registration.showNotification(data.title, options);
    });

  event.waitUntil(handlePushPromise);
});

// Click sulla notifica da blocco schermo o tendina notifiche
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'silence_alarm') {
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      clients.forEach((client) => {
        client.postMessage({ type: 'STOP_RING' });
      });
    });
    return;
  }

  const notifData = event.notification.data || {};
  const isMandatoryPermsNotif =
    event.action === 'open_mandatory_perms' ||
    notifData.tipo === 'mandatory_permissions_update';
  const isBachecaNotif =
    event.action === 'open_bacheca' ||
    notifData.tipo === 'bacheca_post' ||
    notifData.tipo === 'bacheca_corso' ||
    notifData.tipo === 'bacheca_commento';
  const isSondaggioNotif =
    event.action === 'open_sondaggi' ||
    notifData.tipo === 'sondaggio' ||
    notifData.tipo === 'convocazione';
  const isTurnoNotif =
    event.action === 'open_turni' ||
    notifData.tipo === 'turno_update';
  const isMissionNotif =
    event.action === 'open_mission' ||
    notifData.tipo === 'mission_dispatch' ||
    notifData.tipo === 'mission_ring';
  const isRadioNotif =
    event.action === 'open_radio' ||
    notifData.tipo === 'radio_emergency' ||
    notifData.tipo === 'radio_ptt' ||
    notifData.tipo === 'radio_message' ||
    notifData.tipo === 'radio_channel_on' ||
    (!isMissionNotif && !isBachecaNotif && !isSondaggioNotif && !isTurnoNotif && Boolean(notifData.isEmergency));
  const targetUrl =
    notifData.url ||
    (isMandatoryPermsNotif
      ? '/?permessiObbligatori=radio_bg'
      : isBachecaNotif
      ? `/?apriBacheca=1&postId=${encodeURIComponent(notifData.postId || '')}`
      : isSondaggioNotif
      ? '/?apriSondaggi=1'
      : isTurnoNotif
      ? '/?apriTurni=1'
      : isRadioNotif
      ? '/?radioWake=1'
      : '/?ring=1');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          client.postMessage({
            type: isMandatoryPermsNotif
              ? 'OPEN_MANDATORY_PERMISSIONS_UPDATE'
              : isBachecaNotif
              ? 'OPEN_BACHECA_POST'
              : isSondaggioNotif
              ? 'OPEN_ASSEMBLEE_SONDAGGI'
              : isTurnoNotif
              ? 'OPEN_TURNI'
              : isRadioNotif
              ? 'RADIO_NOTIFICATION_CLICKED'
              : 'FOCUS_WITH_RING',
            data: notifData
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
