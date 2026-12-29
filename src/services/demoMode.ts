/**
 * Modalità Demo Locale Completamente Isolata (PIN dedicato: 9999)
 *
 * - Quando attivata tramite PIN 9999, ricarica l'app in una sandbox 100% locale in memoria:
 *   • Non legge né scrive sul `localStorage` reale né su IndexedDB (nessuna traccia residua).
 *   • Non si collega a Firebase Firestore, PIN Sync, WebSocket, Push Notification, Email o WhatsApp.
 *   • Carica esclusivamente dati fittizi dimostrativi (zero dati personali reali dell'associazione).
 *   • Fornisce pieni privilegi di prova (Centrale Operativa, Terminale Bordo Mezzo, tutti i Database).
 * - Alla chiusura della scheda/app (sessionStorage azzerato dal browser), al logout o con "Azzera Demo",
 *   tutte le modifiche effettuate vengono cancellate istantaneamente.
 */

export const DEMO_PIN = '9999';
export const DEMO_SESSION_KEY = 'CROCE_ORO_DEMO_SESSION';
export const DEMO_ADMIN_ID = 'demo-admin-root';

const DEMO_GLOBAL_FLAG = '__CROCE_ORO_DEMO_MODE__';

let demoInstalled = false;
const demoMemoryStore = new Map<string, string>();
let originalLocalStorageRef: Storage | null = null;
let originalFetchRef: typeof window.fetch | null = null;

function readDemoSessionFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if ((window as any)[DEMO_GLOBAL_FLAG] === true) return true;
    return window.sessionStorage?.getItem(DEMO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function isDemoModeActive(): boolean {
  return readDemoSessionFlag();
}

export function isDemoPin(pin?: string | null): boolean {
  return String(pin ?? '').trim() === DEMO_PIN;
}

export function enterDemoMode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.setItem(DEMO_SESSION_KEY, '1');
    (window as any)[DEMO_GLOBAL_FLAG] = true;
  } catch {}
  demoMemoryStore.clear();
  window.location.reload();
}

export function resetDemoMode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.setItem(DEMO_SESSION_KEY, '1');
    (window as any)[DEMO_GLOBAL_FLAG] = true;
  } catch {}
  demoMemoryStore.clear();
  window.location.reload();
}

export function exitDemoMode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.removeItem(DEMO_SESSION_KEY);
    (window as any)[DEMO_GLOBAL_FLAG] = false;
  } catch {}
  demoMemoryStore.clear();
  window.location.reload();
}

// Firma SVG dimostrativa leggera (nessuna firma reale)
const DEMO_SIGNATURE_SVG =
  'data:image/svg+xml;base64,' +
  (typeof btoa === 'function'
    ? btoa(
        `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="72" viewBox="0 0 240 72"><rect width="240" height="72" fill="#ffffff"/><path d="M18 52 C 42 18, 62 56, 86 30 C 100 14, 114 54, 138 36 C 156 22, 172 48, 218 28" fill="none" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/><text x="120" y="66" text-anchor="middle" font-family="Arial, sans-serif" font-size="9" fill="#64748b">FIRMA DIMOSTRATIVA</text></svg>`
      )
    : '');

function buildTodayItalian(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function buildTodayIso(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function seedDemoDataIntoMemory(): void {
  demoMemoryStore.clear();
  const todayIt = buildTodayItalian();
  const todayIso = buildTodayIso();
  const currentYear = new Date().getFullYear();

  const demoAdminUser = {
    id: DEMO_ADMIN_ID,
    nome: 'Account',
    cognome: 'Demo',
    matricola: 'DEMO-01',
    pin: DEMO_PIN,
    isAdmin: true,
    isDemo: true,
    profiloCentrale: true,
    qualifica: 'Operatore Centrale',
    caricaConsiglioDirettivo: 'Presidente / Legale Rappresentante',
    firmaBase64: DEMO_SIGNATURE_SVG,
    macroCategorieAbilitate: [],
  };

  const demoSedi = [
    {
      id: 'sede-demo-1',
      nome: 'Sede Demo Centrale',
      tipologia: 'Sede Legale e Operativa',
      indirizzo: 'Via Esempio 1, 54100 Massa (Demo)',
      comune: 'Massa',
      provincia: 'MS',
      cap: '54100',
      telefono: '0000 000000',
      lat: 44.0367,
      lng: 10.1394,
      raggioMetri: 200,
      attiva: true,
    },
  ];

  const demoVolontari = [
    {
      id: 'demo-vol-1',
      nome: 'Mario',
      cognome: 'Rossi (Demo)',
      codiceFiscale: 'RSSMRA80A01E506X',
      indirizzoResidenza: 'Via Prova 10, 54100 Massa',
      dataNascita: '1980-01-01',
      sesso: 'M',
      matricola: 'DEMO-101',
      qualifica: 'Autista',
      mansione: 'Autista Soccorritore',
      mansioni: ['Autista', 'Soccorritore'],
      caricaConsiglioDirettivo: 'Nessuna',
      telefono: '300 0000001',
      email: 'mario.rossi@demo.invalid',
      pin: '1111',
      dataRegistrazione: `${currentYear}-01-10`,
      inTurno: false,
      loggato: false,
      approvato: true,
      profiloCentrale: false,
      firmaBase64: DEMO_SIGNATURE_SVG,
      sezioneAppartenenzaId: 'sede-demo-1',
      sezioneAppartenenzaNome: 'Sede Demo Centrale',
      vestiario: {
        capiConsegnati: [
          {
            id: 'demo-capo-1',
            nomeCapo: 'Polo Soccorso Alta Visibilità',
            taglia: 'L',
            quantita: 2,
            dataConsegna: todayIso,
            cauzionePrevista: 0,
            stato: 'consegnato',
          },
          {
            id: 'demo-capo-2',
            nomeCapo: 'Giacca Invernale DPI',
            taglia: 'L',
            quantita: 1,
            dataConsegna: todayIso,
            cauzionePrevista: 25,
            cauzionePagata: true,
            stato: 'consegnato',
          },
        ],
        storicoRiconsegne: [],
      },
    },
    {
      id: 'demo-vol-2',
      nome: 'Giulia',
      cognome: 'Bianchi (Demo)',
      codiceFiscale: 'BNCGLI88D41E506X',
      indirizzoResidenza: 'Piazza Esempio 4, 54100 Massa',
      dataNascita: '1988-04-01',
      sesso: 'F',
      matricola: 'DEMO-102',
      qualifica: 'Soccorritore',
      mansione: 'Soccorritore Avanzato',
      mansioni: ['Soccorritore'],
      caricaConsiglioDirettivo: 'Segretario',
      telefono: '300 0000002',
      email: 'giulia.bianchi@demo.invalid',
      pin: '2222',
      dataRegistrazione: `${currentYear}-02-15`,
      inTurno: false,
      loggato: false,
      approvato: true,
      profiloCentrale: true,
      firmaBase64: DEMO_SIGNATURE_SVG,
      sezioneAppartenenzaId: 'sede-demo-1',
      sezioneAppartenenzaNome: 'Sede Demo Centrale',
    },
    {
      id: 'demo-vol-3',
      nome: 'Luca',
      cognome: 'Verdi (Demo)',
      codiceFiscale: 'VRDLCA92M10E506X',
      indirizzoResidenza: 'Viale Dimostrativo 22, 54100 Massa',
      dataNascita: '1992-08-10',
      sesso: 'M',
      matricola: 'DEMO-103',
      qualifica: 'Autista',
      mansione: 'Volontario Protezione Civile',
      mansioni: ['Autista', 'Protezione Civile'],
      caricaConsiglioDirettivo: 'Tesoriere',
      telefono: '300 0000003',
      email: 'luca.verdi@demo.invalid',
      pin: '3333',
      dataRegistrazione: `${currentYear}-03-05`,
      inTurno: false,
      loggato: false,
      approvato: true,
      profiloCentrale: true,
      firmaBase64: DEMO_SIGNATURE_SVG,
      sezioneAppartenenzaId: 'sede-demo-1',
      sezioneAppartenenzaNome: 'Sede Demo Centrale',
    },
    {
      id: 'demo-vol-4',
      nome: 'Elena',
      cognome: 'Neri (Demo)',
      codiceFiscale: 'NRELNE95C52E506X',
      indirizzoResidenza: 'Via Test 7, 54100 Massa',
      dataNascita: '1995-03-12',
      sesso: 'F',
      matricola: 'DEMO-104',
      qualifica: 'Operatore Centrale',
      mansione: 'Operatore Radio',
      mansioni: ['Operatore Centrale'],
      caricaConsiglioDirettivo: 'Nessuna',
      telefono: '300 0000004',
      email: 'elena.neri@demo.invalid',
      pin: '5555',
      dataRegistrazione: `${currentYear}-04-20`,
      inTurno: false,
      loggato: false,
      approvato: true,
      profiloCentrale: true,
      firmaBase64: DEMO_SIGNATURE_SVG,
      sezioneAppartenenzaId: 'sede-demo-1',
      sezioneAppartenenzaNome: 'Sede Demo Centrale',
    },
  ];

  const demoMezzi = [
    {
      id: 'demo-mezzo-1',
      sigla: 'DEMO-01',
      targa: 'XX000AA',
      modello: 'Fiat Ducato Ambulanza (Demo)',
      tipologia: 'Ambulanza',
      stato: 'Operativo',
      kmAttuali: 42500,
      annoImmatricolazione: 2022,
      carburante: 'Diesel',
      sezioneId: 'sede-demo-1',
    },
    {
      id: 'demo-mezzo-2',
      sigla: 'DEMO-02',
      targa: 'XX001BB',
      modello: 'Fiat Doblò Trasporto Sociale (Demo)',
      tipologia: 'Autovettura Sociale',
      stato: 'Operativo',
      kmAttuali: 28120,
      annoImmatricolazione: 2023,
      carburante: 'Diesel',
      sezioneId: 'sede-demo-1',
    },
    {
      id: 'demo-mezzo-3',
      sigla: 'DEMO-PC1',
      targa: 'XX002CC',
      modello: 'Pickup 4x4 Protezione Civile (Demo)',
      tipologia: 'Mezzo Protezione Civile',
      stato: 'Operativo',
      kmAttuali: 19400,
      annoImmatricolazione: 2024,
      carburante: 'Diesel',
      sezioneId: 'sede-demo-1',
    },
  ];

  const demoServizi = [
    {
      id: `DEMO-VERDE-${currentYear}-001`,
      codice: `DEMO-VERDE-${currentYear}-001`,
      anno: currentYear,
      mezzo: 'DEMO-01',
      data: `${todayIt}, 08:15`,
      kmInizio: 42480,
      kmFine: 42500,
      kmTotali: 20,
      inAttesaKm: false,
      inAttesaInizio: false,
      indirizzoIntervento: 'Via Esempio 15, Massa (Demo)',
      destinazione: 'Ospedale Civico (Demo)',
      volontarioNome: 'Mario Rossi (Demo)',
      firmaVolontario: DEMO_SIGNATURE_SVG,
      firmaOperatoreCentrale: DEMO_SIGNATURE_SVG,
      operatoreCentraleNome: 'Account Demo',
      dataFirmaCentrale: `${todayIt}, 09:30`,
      visionatoDaCentrale: true,
      testoCompleto: `SCHEDA DIMOSTRATIVA\nCODICE: DEMO-VERDE-${currentYear}-001\nMEZZO: DEMO-01\nTIPO: Trasporto sanitario programmato di esempio\nESITO: Completato e firmato`,
    },
    {
      id: `DEMO-BIANCO-${currentYear}-002`,
      codice: `DEMO-BIANCO-${currentYear}-002`,
      anno: currentYear,
      mezzo: 'DEMO-02',
      data: `${todayIt}, 10:00`,
      kmInizio: 28105,
      kmFine: 28120,
      kmTotali: 15,
      inAttesaKm: false,
      inAttesaInizio: false,
      indirizzoIntervento: 'Piazza Prova 3, Massa (Demo)',
      destinazione: 'Ambulatorio Territoriale (Demo)',
      volontarioNome: 'Giulia Bianchi (Demo)',
      firmaVolontario: DEMO_SIGNATURE_SVG,
      visionatoDaCentrale: false,
      testoCompleto: `SCHEDA DIMOSTRATIVA\nCODICE: DEMO-BIANCO-${currentYear}-002\nMEZZO: DEMO-02\nTIPO: Servizio sociale dimostrativo in attesa di firma Centrale\nNOTE: Prova qui la funzione "Visiona & Firma"`,
    },
    {
      id: `DEMO-PC-BIANCO-${currentYear}-003`,
      codice: `DEMO-PC-BIANCO-${currentYear}-003`,
      anno: currentYear,
      mezzo: 'DEMO-PC1',
      data: `${todayIt}, 11:20`,
      kmInizio: 19370,
      kmFine: 19400,
      kmTotali: 30,
      inAttesaKm: false,
      inAttesaInizio: false,
      indirizzoIntervento: 'Zona Collinare Demo',
      destinazione: 'Sede Demo Centrale',
      volontarioNome: 'Luca Verdi (Demo)',
      firmaVolontario: DEMO_SIGNATURE_SVG,
      visionatoDaCentrale: false,
      testoCompleto: `SCHEDA DIMOSTRATIVA\nCODICE: DEMO-PC-BIANCO-${currentYear}-003\nMEZZO: DEMO-PC1\nTIPO: Sopralluogo Protezione Civile di esempio\nNOTE: Prova qui la firma singola o simultanea`,
    },
  ];

  const demoBacheca = [
    {
      id: 'demo-bacheca-1',
      titolo: 'Benvenuto nella Modalità Demo Locale',
      testo:
        'Puoi provare liberamente tutte le funzioni dell’app (invio missioni, archivio fogli di viaggio, gestione volontari, vestiario, contabilità, turni e report PDF). Tutte le modifiche restano esclusivamente su questo dispositivo e si azzerano uscendo o chiudendo l’app.',
      categoria: 'Avviso',
      priorita: 'normale',
      autore: 'Account Demo',
      dataOra: `${todayIt}, 08:00`,
      createdAt: Date.now() - 3600_000,
      destinatariIds: [],
    },
    {
      id: 'demo-bacheca-2',
      titolo: 'Dati Fittizi e Isolamento Cloud',
      testo:
        'I nominativi, i mezzi, i documenti e le ricevute visibili in questa modalità sono puramente dimostrativi. Nessuna email, notifica push o modifica verrà inviata ai server reali.',
      categoria: 'Informativa',
      priorita: 'normale',
      autore: 'Account Demo',
      dataOra: `${todayIt}, 08:05`,
      createdAt: Date.now() - 1800_000,
      destinatariIds: [],
    },
  ];

  const demoMagVestiario = [
    { id: 'demo-v-1', nome: 'Polo Soccorso Alta Visibilità', categoria: 'Vestiario', taglia: 'L', quantita: 12, giacenzaMinima: 4, cauzione: 0 },
    { id: 'demo-v-2', nome: 'Pantaloni Operativi DPI', categoria: 'DPI', taglia: 'M', quantita: 8, giacenzaMinima: 3, cauzione: 15 },
    { id: 'demo-v-3', nome: 'Giacca Invernale Impermeabile', categoria: 'DPI', taglia: 'L', quantita: 5, giacenzaMinima: 2, cauzione: 25 },
  ];

  const demoContatti = [
    { id: 'demo-cont-1', nome: 'Ente Convenzionato Demo', tipo: 'Ente', telefono: '0000 111111', email: 'ente@demo.invalid', note: 'Contatto di esempio' },
    { id: 'demo-cont-2', nome: 'Officina Meccanica Demo', tipo: 'Fornitore', telefono: '0000 222222', email: 'officina@demo.invalid', note: 'Fornitore di esempio' },
  ];

  demoMemoryStore.set('CROCE_ORO_PROFILO_SCELTO', 'admin');
  demoMemoryStore.set('CROCE_ORO_ADMIN_SECTION', 'dashboard');
  demoMemoryStore.set('CROCE_ORO_UTENTE_CENTRALE', JSON.stringify(demoAdminUser));
  demoMemoryStore.set('CROCE_ORO_SEDI_COMPLETE', JSON.stringify(demoSedi));
  demoMemoryStore.set('CROCE_ORO_VOLONTARI', JSON.stringify(demoVolontari));
  demoMemoryStore.set('CROCE_ORO_MEZZI_FLOTTA', JSON.stringify(demoMezzi));
  demoMemoryStore.set('CROCE_ORO_SERVIZI_ARCHIVIO', JSON.stringify(demoServizi));
  demoMemoryStore.set('CROCE_ORO_BACHECA_COMUNICAZIONI', JSON.stringify(demoBacheca));
  demoMemoryStore.set('CROCE_ORO_MAG_VESTIARIO', JSON.stringify(demoMagVestiario));
  demoMemoryStore.set('CROCE_ORO_CONTATTI_ESTERNI', JSON.stringify(demoContatti));
  demoMemoryStore.set('CROCE_ORO_RICEVUTE_CONTABILITA', JSON.stringify([]));
  demoMemoryStore.set('CROCE_ORO_NOTE_DEBITO', JSON.stringify([]));
  demoMemoryStore.set('CROCE_ORO_ALTRE_ENTRATE_USCITE', JSON.stringify([]));
  demoMemoryStore.set('CROCE_ORO_COSTI_GESTIONE', JSON.stringify([]));
  demoMemoryStore.set('CROCE_ORO_MANUTENZIONI', JSON.stringify([]));
  demoMemoryStore.set('CROCE_ORO_TIMBRATURE', JSON.stringify([]));
  demoMemoryStore.set('CROCE_ORO_GIORNALE_BORDO', JSON.stringify([]));
  demoMemoryStore.set('CROCE_ORO_SERVIZI_CESTINO', JSON.stringify([]));
  demoMemoryStore.set('CROCE_ORO_OFFLINE_SYNC_QUEUE_V1', JSON.stringify([]));
  demoMemoryStore.set('CROCE_ORO_DIRTY_SHARDS_V1', JSON.stringify({}));
  demoMemoryStore.set('CROCE_ORO_RESTORE_2026_12_20_BIANCO_008_DONE', '1');
}

function createMemoryStorageShim(): Storage {
  const shim = {
    get length(): number {
      return demoMemoryStore.size;
    },
    clear(): void {
      demoMemoryStore.clear();
    },
    getItem(key: string): string | null {
      const k = String(key);
      return demoMemoryStore.has(k) ? demoMemoryStore.get(k)! : null;
    },
    key(index: number): string | null {
      const keys = Array.from(demoMemoryStore.keys());
      return index >= 0 && index < keys.length ? keys[index] : null;
    },
    removeItem(key: string): void {
      demoMemoryStore.delete(String(key));
    },
    setItem(key: string, value: string): void {
      demoMemoryStore.set(String(key), String(value));
    },
  };
  return shim as Storage;
}

function shouldBlockFetchInDemo(input: RequestInfo | URL, init?: RequestInit): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url;
    if (!rawUrl) return false;
    const parsed = new URL(rawUrl, window.location.origin);
    const host = parsed.hostname.toLowerCase();
    const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();

    // Blocca sempre backend Firebase/Google Cloud e notifiche push
    if (
      host.includes('firestore.googleapis.com') ||
      host.includes('firebaseio.com') ||
      host.includes('identitytoolkit.googleapis.com') ||
      host.includes('securetoken.googleapis.com') ||
      host.includes('fcm.googleapis.com') ||
      host.includes('firebaseinstallations.googleapis.com') ||
      host.includes('firebasestorage.googleapis.com')
    ) {
      return true;
    }

    // Blocca tutte le chiamate /api/* same-origin e qualsiasi scrittura HTTP
    if (parsed.origin === window.location.origin) {
      if (parsed.pathname.startsWith('/api/')) return true;
      if (method !== 'GET' && method !== 'HEAD') return true;
    }

    return false;
  } catch {
    return false;
  }
}

export function installDemoSandboxIfActive(): boolean {
  if (typeof window === 'undefined') return false;
  if (!readDemoSessionFlag()) return false;
  if (demoInstalled) return true;
  demoInstalled = true;
  (window as any)[DEMO_GLOBAL_FLAG] = true;

  // 1. Popola i dati fittizi dimostrativi in memoria (zero dati reali)
  seedDemoDataIntoMemory();

  // 2. Isola completamente window.localStorage in memoria (non legge né scrive il localStorage reale)
  try {
    originalLocalStorageRef = window.localStorage;
    const shim = createMemoryStorageShim();
    let replaced = false;
    try {
      Object.defineProperty(window, 'localStorage', {
        value: shim,
        configurable: true,
        writable: false,
      });
      replaced = window.localStorage === shim;
    } catch {}
    if (!replaced && originalLocalStorageRef && typeof Storage !== 'undefined') {
      const origGet = Storage.prototype.getItem;
      const origSet = Storage.prototype.setItem;
      const origRemove = Storage.prototype.removeItem;
      const origClear = Storage.prototype.clear;
      const origKey = Storage.prototype.key;
      Storage.prototype.getItem = function (k: string) {
        if (this === originalLocalStorageRef && isDemoModeActive()) {
          return shim.getItem(k);
        }
        return origGet.call(this, k);
      };
      Storage.prototype.setItem = function (k: string, v: string) {
        if (this === originalLocalStorageRef && isDemoModeActive()) {
          shim.setItem(k, v);
          return;
        }
        return origSet.call(this, k, v);
      };
      Storage.prototype.removeItem = function (k: string) {
        if (this === originalLocalStorageRef && isDemoModeActive()) {
          shim.removeItem(k);
          return;
        }
        return origRemove.call(this, k);
      };
      Storage.prototype.clear = function () {
        if (this === originalLocalStorageRef && isDemoModeActive()) {
          shim.clear();
          return;
        }
        return origClear.call(this);
      };
      Storage.prototype.key = function (i: number) {
        if (this === originalLocalStorageRef && isDemoModeActive()) {
          return shim.key(i);
        }
        return origKey.call(this, i);
      };
    }
  } catch {}

  // 3. Intercetta fetch verso /api/* e servizi cloud/push/email/WhatsApp
  try {
    if (typeof window.fetch === 'function') {
      originalFetchRef = window.fetch.bind(window);
      const demoFetch: typeof window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        if (isDemoModeActive() && shouldBlockFetchInDemo(input, init)) {
          return new Response(
            JSON.stringify({
              ok: true,
              demo: true,
              simulated: true,
              storageMode: 'demo-local',
              message: 'Modalità Demo locale: operazione simulata senza salvataggio sul cloud.',
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }
          );
        }
        return originalFetchRef!(input, init);
      };
      try {
        Object.defineProperty(window, 'fetch', {
          value: demoFetch,
          configurable: true,
          writable: true,
        });
      } catch {
        window.fetch = demoFetch;
      }
    }
  } catch {}

  return true;
}

// Attivazione immediata al primo import (prima che App / Firebase / realtime leggano localStorage)
installDemoSandboxIfActive();
