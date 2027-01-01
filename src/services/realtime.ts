// Servizio di comunicazione in tempo reale Multi-Trasporto:
// 1. Firebase Cloud Firestore Live (onSnapshot) -> Sincronizzazione globale reale su Vercel, Mobile PWA e Desktop
// 2. WebSocket & HTTP Polling -> Sincronizzazione locale/Express (tsx server.ts / Cloud Server dedicato)

import { authFetch, setApiAuthPinSyncToken } from '../utils/apiAuthFetch';
import { isDemoModeActive } from './demoMode';
import { isVolontarioInSezione } from '../utils/turniSezioniHelper';
import { hasProfiloCentraleOperativa } from '../constants/macroCategorie';
import {
  subscribeToFirebaseAuth,
  signInWithGoogleCloudSync,
  signOutCloudSync,
  richiediAbilitazioneOperatore,
  listenShardDoc,
  readShardDocFromServer,
  writeShardDoc,
  testFirestoreConnection,
  isFirebaseCurrentUserSignedIn,
  getLastFirebaseAuthError,
  FirebaseSessionState,
  fetchOperatorRequestsForAdmin,
  fetchApprovedOperatorsForAdmin,
  approvaOperatoreCloud,
  revocaOperatoreCloud,
  OperatorRequestRecord,
  ApprovedOperatorRecord,
  verificaTicketResetPinFirestore,
  segnaTicketResetApplicatoFirestore,
  syncPinResetProfilesFirestore,
  fetchCompletedPinResetProfilesFirestore,
  listenCompletedPinResetProfilesFirestore,
  segnaProfiloResetApplicatoFirestore,
  PinResetProfileRecord,
  ShiftSignupRecord,
  salvaCandidaturaTurnoFirestore,
  listenPendingShiftSignupsFirestore,
  segnaCandidaturaTurnoApplicataFirestore,
  RADIO_RING_SLOT_IDS,
  RadioSlotId,
  listenRadioSlotDoc,
  readRadioSlotDoc,
  writeRadioSlotDoc,
  fetchPushSubscriptionsFirestore,
  syncPublicVolunteerRosterFirestore,
  publishPublicVolunteerRosterNow,
  listenPublicVolunteerRosterFirestore,
  readPublicVolunteerRosterFromServer,
  convertPublicRosterEntriesToVolontari,
  PublicVolunteerRosterDoc,
  syncPublicBoardFirestore,
  listenPublicBoardFirestore,
  readPublicBoardFromServer,
  PublicBoardDoc,
  syncPublicRaspberryBoardFirestore,
  listenPublicRaspberryBoardFirestore,
  readPublicRaspberryBoardFromServer,
  PublicRaspberryBoardDoc,
  publishPublicCourseFirestore,
  readPublicCourseFromServer,
  submitCourseGuestCheckinFirestore,
  listenPendingCourseGuestCheckinsFirestore,
  markCourseGuestCheckinAppliedFirestore,
  PublicCourseDoc,
  CourseGuestCheckinRecord,
  VolunteerActivityRecord,
  publishVolunteerActivityFirestore,
  listenVolunteerActivitiesFirestore,
  segnaFirmaVolontarioApplicataFirestore,
  aggiornaPresenzaVolontarioDaOperatoreFirestore,
  BachecaAckRecord,
  submitBachecaAckFirestore,
  listenPendingBachecaAcksFirestore,
  markBachecaAckAppliedFirestore,
  BachecaInteractionRecord,
  BachecaInteractionActionType,
  submitBachecaInteractionFirestore,
  listenPendingBachecaInteractionsFirestore,
  markBachecaInteractionAppliedFirestore,
  VolunteerOpActionType,
  VolunteerOpRecord,
  submitVolunteerOpFirestore,
  listenPendingVolunteerOpsFirestore,
  markVolunteerOpAppliedFirestore,
  BachecaMediaRecord,
  syncBachecaMediaFirestore,
  fetchBachecaMediaFirestore,
  ServicePhoneDeviceRecord,
  readPublicServicePhoneDirectoryFromServer,
  listenPublicServicePhoneDirectoryFirestore,
  syncServicePhoneRegistryFirestore,
  syncServicePhoneMissionCopyFirestore,
  publishServicePhoneGpsFirestore,
  listenServicePhoneDeviceFirestore,
  listenAllServicePhonesFirestore,
  RaspberryNfcCheckinRecord,
  syncRaspberryDevicesFirestore,
  listenPendingRaspberryNfcCheckinsFirestore,
  markRaspberryNfcCheckinAppliedFirestore,
  writeAuditLogEntryFirestore,
  fetchRecentAuditLogsFirestore,
} from './firebase';
import {
  calcolaHashCodiceRaspberry,
  costruisciTimbraturaNfcDaSede,
  ensureSedeRaspberryConfig,
  maskCodiceRaspberry,
} from '../utils/raspberryNfc';
import {
  TelefonoServizioProfile,
  buildPinHashTelefonoServizio,
  getSessioneTelefonoServizio,
  getTelefoniServizio,
  getTelefoniServizioUpdatedAt,
  isTelefonoServizioId,
  normalizzaListaTelefoniServizio,
  salvaTelefoniServizio,
} from '../utils/telefoniServizioStore';
import { buildPinResetHash, sha256Hex } from '../utils/hashReset';
import {
  loadRaspberryDisplayConfig,
  saveRaspberryDisplayConfigLocal,
} from '../utils/raspberryDisplayConfig';
import { formatDateTimeItaly, formatTimeItaly } from '../utils/italianTime';
import { mergeLoggedSessionsSafe, mergeVolontariListsSafe, normalizeDeletedIds } from '../utils/volontariMerge';
import { mergeNotificheBachecaRecenti, NotificaBachecaRecord } from '../utils/bachecaCorsi';
import {
  costruisciListaAccountMenzionabili,
  estraiMenzioniDalTesto,
} from '../utils/bachecaMenzioni';
import { getRegoleBachecaInterazioni } from '../utils/impostazioniMacroCategorieStore';
import {
  normalizzaListaSediAssociative,
  mergeSediPubblicheConEsistenti,
  preservaLoghiSezioniLocali,
  normalizzaListaLuoghiTimbratura,
  normalizzaTurniSedi,
  normalizzaComunicazioniBacheca,
  mergeComunicazioniBachecaSafe,
} from '../utils/sediNormalize';
import {
  filtraTessereProvaRimosse,
  filtraTimbratureProvaRimosse,
} from '../utils/rimozioneDatiProva';
import {
  capturePublicUrlIfApplicable,
  getConfiguredPublicUrl,
  isProtectedAiStudioHost,
  saveConfiguredPublicUrlLocal,
} from '../utils/publicUrl';
import { LEGACY_MOCK_CORSI_IDS, SEDI_ASSOCIATIVE_INIZIALI } from '../data/adminMockData';
import { applicaMansioniConfigDaSync, getMansioniConfigUpdatedAt } from '../utils/mansioniVolontari';
import {
  applicaCustomEmojiIconsDaSync,
  getCustomEmojiIcons,
  getCustomEmojiIconsUpdatedAt,
} from '../utils/emojiIconsArchive';
import { applicaNomiDatabaseDaSync, getNomiDatabaseUpdatedAt } from '../constants/macroCategorie';
import { compressSignatureForCloudSync } from '../utils/signatureUtils';
import { applicaTipologieMezzoDaSync, getTipologieMezzoUpdatedAt } from '../utils/tipologieMezzo';
import { applicaTipologieSedeDaSync, getTipologieSedeUpdatedAt } from '../utils/tipologieSede';
import {
  LinkRisorsaEsterna,
  estraiLinkPubbliciZeroPii,
  getLinkRisorse,
  getLinkRisorseUpdatedAt,
  normalizzaListaLinkPubbliciZeroPii,
  normalizzaListaLinkRisorse,
  salvaLinkRisorse,
} from '../utils/linkRisorseStore';
import { applicaTipiTurnoDaSync, getTipiTurnoUpdatedAt } from '../utils/tipiTurno';
import { applicaMetodiPagamentoDaSync } from '../utils/metodiPagamentoStore';
import {
  applicaCategorieDotazioneMezziDaSync,
  getCategorieDotazioneMezziUpdatedAt,
} from '../utils/categorieDotazioneMezziStore';

const MAGAZZINO_MEZZI_UPDATED_AT_KEY = 'CROCE_ORO_MAGAZZINO_MEZZI_UPDATED_AT';
function getLocalMagazzinoMezziUpdatedAt(): number {
  try {
    const raw = localStorage.getItem(MAGAZZINO_MEZZI_UPDATED_AT_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}
function saveLocalMagazzinoMezziUpdatedAt(ts: number): void {
  try {
    if (Number.isFinite(ts) && ts > 0) {
      localStorage.setItem(MAGAZZINO_MEZZI_UPDATED_AT_KEY, String(ts));
    }
  } catch {}
}

const GHOST_DEMO_SERVICE_CODES = new Set(['CO-VET-ROSSO-2026-001']);

function getServizioKey(item: any): string {
  if (!item || typeof item !== 'object') return '';
  return String(item.codice || item.id || '').trim();
}

function scoreServizioRecord(item: any): number {
  if (!item || typeof item !== 'object') return 0;
  let score = 0;
  if (item.inAttesaInizio === false) score += 100;
  if (item.firmaOperatoreCentrale || (item.operatoreCentraleNome && item.dataFirmaCentrale)) score += 40;
  if (item.visionatoDaCentrale) score += 5;
  if (item.tempi && typeof item.tempi === 'object') {
    score += Object.values(item.tempi).filter(Boolean).length * 10;
  }
  if (Number(item.kmTotali) > 0 || Number(item.kmFine) > 0) score += 20;
  if (item.testoCompleto && String(item.testoCompleto).length > 80) score += 5;
  if (Array.isArray(item.animaliCoinvolti) && item.animaliCoinvolti.length > 0) score += 5;
  return score;
}

/**
 * Unisce in modo non distruttivo due elenchi di servizi archiviati (Cloud + Locale),
 * rimuovendo i codici eliminati e il vecchio record demo fantasma, e conservando
 * sempre la versione più completa in caso di duplicati sullo stesso codice.
 */
export function mergeServiziArchivioSafe(
  cloudList: any[],
  localList: any[],
  codiciEliminati: string[] = []
): any[] {
  const deletedSet = new Set(
    (Array.isArray(codiciEliminati) ? codiciEliminati : [])
      .map((c) => String(c || '').trim())
      .filter(Boolean)
  );
  const byKey = new Map<string, any>();
  const orderedKeys: string[] = [];

  const upsert = (item: any) => {
    const key = getServizioKey(item);
    if (!key) return;
    const codice = String(item.codice || '').trim();
    if (GHOST_DEMO_SERVICE_CODES.has(codice) || GHOST_DEMO_SERVICE_CODES.has(key)) return;
    if ((codice && deletedSet.has(codice)) || deletedSet.has(key)) return;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, item);
      orderedKeys.push(key);
      return;
    }
    const existingScore = scoreServizioRecord(existing);
    const incomingScore = scoreServizioRecord(item);
    const appToMeConfermato = Boolean(existing.appToMeConfermato || item.appToMeConfermato);
    const appToMeConfermatoIl = existing.appToMeConfermatoIl || item.appToMeConfermatoIl;
    const appToMeConfermatoDa = existing.appToMeConfermatoDa || item.appToMeConfermatoDa;
    const appToMePatch = appToMeConfermato
      ? {
          appToMeConfermato: true,
          ...(appToMeConfermatoIl ? { appToMeConfermatoIl } : {}),
          ...(appToMeConfermatoDa ? { appToMeConfermatoDa } : {}),
        }
      : {};
    const presaVisioneAutonomo =
      existing.presaVisioneCentraleAutonomo?.confermato
        ? existing.presaVisioneCentraleAutonomo
        : item.presaVisioneCentraleAutonomo?.confermato
        ? item.presaVisioneCentraleAutonomo
        : undefined;
    const presaVisionePatch = presaVisioneAutonomo
      ? { presaVisioneCentraleAutonomo: presaVisioneAutonomo }
      : {};
    const existingFirmaImg =
      typeof existing.firmaOperatoreCentrale === 'string' && existing.firmaOperatoreCentrale.trim().length > 0
        ? existing.firmaOperatoreCentrale
        : undefined;
    const incomingFirmaImg =
      typeof item.firmaOperatoreCentrale === 'string' && item.firmaOperatoreCentrale.trim().length > 0
        ? item.firmaOperatoreCentrale
        : undefined;
    const firmaOperatoreCentrale = incomingFirmaImg || existingFirmaImg;
    const operatoreCentraleNome =
      (typeof item.operatoreCentraleNome === 'string' && item.operatoreCentraleNome.trim()) ||
      (typeof existing.operatoreCentraleNome === 'string' && existing.operatoreCentraleNome.trim()) ||
      undefined;
    const dataFirmaCentrale =
      (typeof item.dataFirmaCentrale === 'string' && item.dataFirmaCentrale.trim()) ||
      (typeof existing.dataFirmaCentrale === 'string' && existing.dataFirmaCentrale.trim()) ||
      undefined;
    const visionatoDaCentrale = Boolean(
      existing.visionatoDaCentrale ||
        item.visionatoDaCentrale ||
        firmaOperatoreCentrale ||
        (operatoreCentraleNome && dataFirmaCentrale)
    );
    const firmaCentralePatch = {
      ...(firmaOperatoreCentrale ? { firmaOperatoreCentrale } : {}),
      ...(operatoreCentraleNome ? { operatoreCentraleNome } : {}),
      ...(dataFirmaCentrale ? { dataFirmaCentrale } : {}),
      ...(visionatoDaCentrale ? { visionatoDaCentrale: true } : {}),
    };
    if (incomingScore > existingScore) {
      byKey.set(key, {
        ...existing,
        ...item,
        ...appToMePatch,
        ...presaVisionePatch,
        ...firmaCentralePatch,
        tempi: { ...(existing.tempi || {}), ...(item.tempi || {}) },
      });
    } else {
      byKey.set(key, {
        ...item,
        ...existing,
        ...appToMePatch,
        ...presaVisionePatch,
        ...firmaCentralePatch,
        tempi: { ...(item.tempi || {}), ...(existing.tempi || {}) },
      });
    }
  };

  if (Array.isArray(cloudList)) cloudList.forEach(upsert);
  if (Array.isArray(localList)) localList.forEach(upsert);

  return orderedKeys.map((k) => byKey.get(k)).filter(Boolean);
}

function readServiziArchivioFromLocalStorage(): any[] {
  if (typeof window === 'undefined') return [];
  const readKey = (key: string): any[] => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
  return mergeServiziArchivioSafe(
    readKey('CROCE_ORO_SERVIZI_ARCHIVIO'),
    readKey('CROCE_ORO_ARCHIVIO_PDF'),
    []
  );
}

function saveServiziArchivioToLocalStorage(list: any[]): void {
  if (typeof window === 'undefined' || !Array.isArray(list)) return;
  try {
    localStorage.setItem('CROCE_ORO_SERVIZI_ARCHIVIO', JSON.stringify(list));
  } catch {
    try {
      // Fallback compatto se localStorage è vicino al limite di quota: conserva tutti i metadati testuali
      const compact = list.map((s: any) => {
        if (!s || typeof s !== 'object') return s;
        const copy = { ...s };
        if (typeof copy.pdfBase64 === 'string' && copy.pdfBase64.length > 50_000) {
          delete copy.pdfBase64;
        }
        return copy;
      });
      localStorage.setItem('CROCE_ORO_SERVIZI_ARCHIVIO', JSON.stringify(compact));
    } catch {}
  }
}
import { applicaCategorieCostiServizioDaSync } from '../utils/categorieCostiServizioStore';
import { applicaRegolaNotificaScadenzeDaSync } from '../utils/avvisiManutenzioneMezzi';
import { applicaRubricaNumeriUtiliDaSync, getRubricaNumeriUtiliUpdatedAt } from '../utils/rubricaNumeriUtiliStore';
import {
  applicaModelliAttestatiDaSync,
  getModelliAttestatiUpdatedAt,
  sanitizzaModelliPerCloud
} from '../utils/modelliAttestatiStore';
import {
  applicaGalleriaLoghiAttestatiDaSync,
  getGalleriaLoghiAttestati,
  getGalleriaLoghiAttestatiUpdatedAt,
  preservaDataUrlGalleriaLocali,
  sanitizzaGalleriaPerCloud,
  unisciListeGalleria
} from '../utils/galleriaAttestatiStore';
import {
  applicaPrestampatiAttestatiDaSync,
  getPrestampatiAttestati,
  getPrestampatiAttestatiUpdatedAt,
  preservaPdfInlinePrestampatiLocali,
  sanitizzaPrestampatiPerCloud
} from '../utils/prestampatiAttestatiStore';
import {
  AuditLogEntry,
  applicaAuditLogDaSync,
  getAuditLogEntries,
  getAuditLogEntryDedupSignature,
  mergeAuditLogEntries,
  salvaAuditLogEntries,
} from '../utils/auditLogStore';
import {
  applicaLibriSocialiDaSync,
  getLibriSocialiUpdatedAt,
} from '../utils/libriSocialiOdv';
import {
  applicaRichiesteReintegroDaSync,
  getRichiesteReintegroUpdatedAt,
} from '../utils/reintegroMagazzinoStore';
import {
  mergeRifornimentiCloud,
  aggiungiRifornimentoDaCodaVolontario,
  getRifornimentiUpdatedAt,
} from '../utils/rifornimentiStore';
import {
  mergeMetodiPagamentoCarburanteCloud,
  getMetodiPagamentoCarburanteUpdatedAt,
} from '../utils/metodiPagamentoCarburanteStore';
import {
  mergeSegnalazioniGuastiCloud,
  getSegnalazioniGuastiUpdatedAt,
} from '../utils/guastiMezziStore';
import {
  mergeDocumentiSopCloud,
  getDocumentiSopUpdatedAt,
} from '../utils/documentiSopStore';
import {
  mergeAssembleeSondaggiCloud,
  getAssembleeSondaggiUpdatedAt,
} from '../utils/assembleeSondaggiStore';
import {
  applicaScadenzeFiscaliDaSync,
  getScadenzeFiscaliUpdatedAt,
} from '../utils/scadenzeFiscaliOdv';
import {
  applicaAuleFormazioneDaSync,
  getAuleFormazioneUpdatedAt,
  risolviTargetAulaDidattica,
} from '../utils/auleFormazione';
import {
  applicaImpostazioniMacroCategorieDaSync,
  getImpostazioniMacroCategorieUpdatedAt,
} from '../utils/impostazioniMacroCategorieStore';
import {
  applicaRichiesteModificaDocumentiDaSync,
  getRichiesteModificaDocumentiUpdatedAt,
} from '../utils/richiesteModificaDocumentiStore';
import {
  applicaListaAnimaliDaSync,
  getListaAnimaliUpdatedAt,
  loadListaAnimali,
} from '../utils/animaliStore';
import {
  applicaNotificheServiziProgrammatiDaSync,
  getNotificheServiziProgrammatiUpdatedAt,
  loadNotificheServiziProgrammati,
  mergeNotificheServiziProgrammati,
} from '../utils/notificheServiziProgrammatiStore';

const stripLegacyCorsi = (list: any): any[] => {
  if (!Array.isArray(list)) return [];
  const legacySet = new Set<string>(LEGACY_MOCK_CORSI_IDS);
  return list.filter((c: any) => c && !legacySet.has(String(c.id || '')));
};

const DEMO_SEED_TURNI_IDS = new Set<string>([
  'turno-oggi-massa-mattina',
  'turno-oggi-massa-pomeriggio',
  'turno-oggi-massa-notte',
  'turno-oggi-carrara-notte',
  'turno-oggi-carrara-mattina',
  'turno-domani-massa-mattina',
  'turno-domani-carrara-pomeriggio',
]);

function isDemoSeedTurnoId(id: any): boolean {
  const s = String(id || '').trim();
  if (!s) return false;
  return DEMO_SEED_TURNI_IDS.has(s) || s.startsWith('turno-oggi-') || s.startsWith('turno-domani-');
}

export function isOnlyDemoSeedTurni(list: any): boolean {
  if (!Array.isArray(list) || list.length === 0) return false;
  return list.every((t: any) => t && isDemoSeedTurnoId(t.id));
}

export function mergeTurniSediSafe(current: any, incoming: any): any[] {
  const curList = Array.isArray(current) ? normalizzaTurniSedi(current) : [];
  const incList = Array.isArray(incoming) ? normalizzaTurniSedi(incoming) : [];
  if (incList.length === 0) return curList;
  if (isOnlyDemoSeedTurni(incList) && curList.length > 0 && !isOnlyDemoSeedTurni(curList)) {
    return curList;
  }
  return incList;
}

const IMMUTABLE_TIME_KEYS = [
  'partenza',
  'sulPosto',
  'partenzaObiettivo',
  'arrivoDestinazione',
  'fineMissione',
  'rientro',
] as const;

export function mergeOperativeTimesImmutable(prev: any, incoming: any): any {
  const base = prev && typeof prev === 'object' ? { ...prev } : {};
  const next = incoming && typeof incoming === 'object' ? incoming : {};
  const merged: any = { ...base, ...next };
  for (const k of IMMUTABLE_TIME_KEYS) {
    if (base[k] && String(base[k]).trim() !== '') {
      merged[k] = base[k];
    }
  }
  if (base.coordinateSulPosto && !next.coordinateSulPosto) {
    merged.coordinateSulPosto = base.coordinateSulPosto;
  }
  if (base.coordinateDestinazione && !next.coordinateDestinazione) {
    merged.coordinateDestinazione = base.coordinateDestinazione;
  }
  if (base.coordArrivo && !next.coordArrivo) {
    merged.coordArrivo = base.coordArrivo;
  }
  return merged;
}

type MessageHandler = (data: any) => void;

export type SyncShardId =
  | 'mission'
  | 'volontari'
  | 'servizi'
  | 'turni'
  | 'bacheca'
  | 'magazzino'
  | 'timbrature'
  | 'indirizzi'
  | 'checklists'
  | 'config';

const ALL_SHARD_IDS: SyncShardId[] = [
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
];

export type DirtyShardReason =
  | 'no_cloud_session'
  | 'quota_exceeded'
  | 'network_or_write_error'
  | 'pending_sync';

export interface DirtyLocalShardRecord {
  shardId: SyncShardId;
  updatedAt: number;
  reason: DirtyShardReason;
  lastError?: string;
  attempts: number;
}

export interface CloudSaveStatus {
  dirtyShards: Array<{
    shardId: SyncShardId;
    label: string;
    updatedAt: number;
    reason: DirtyShardReason;
    lastError?: string;
  }>;
  hasUnsavedLocalChanges: boolean;
  hasError: boolean;
  isQuotaExceeded: boolean;
  isMissingCloudBackend: boolean;
  isSaving: boolean;
  lastError: string | null;
}

export type SyncBadgeStatus = 'synced' | 'pending' | 'syncing' | 'offline_error';

export interface SyncBadgeState {
  status: SyncBadgeStatus;
  pendingCount: number;
  lastError?: string;
}

function isVolatileConfigDiffKey(key: string): boolean {
  return (
    key === 'createdAt' ||
    key === 'updatedAt' ||
    key === 'syncedAt' ||
    key === 'lastSyncedAt' ||
    key.endsWith('UpdatedAt')
  );
}

function canonicalizeConfigForDiff(value: any): any {
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
    return undefined;
  }
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) return 0;
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => {
      const normalized = canonicalizeConfigForDiff(item);
      return normalized === undefined ? null : normalized;
    });
  }
  const out: Record<string, any> = {};
  const keys = Object.keys(value).sort();
  for (const k of keys) {
    if (isVolatileConfigDiffKey(k)) continue;
    const normalized = canonicalizeConfigForDiff(value[k]);
    if (normalized !== undefined) {
      out[k] = normalized;
    }
  }
  return out;
}

function computeConfigPayloadSignature(payload: Record<string, any> | null | undefined): string {
  if (!payload || typeof payload !== 'object') return '';
  try {
    return JSON.stringify(canonicalizeConfigForDiff(payload));
  } catch {
    return '';
  }
}

const SHARD_LABELS_IT: Record<SyncShardId, string> = {
  mission: 'Centrale & Missione',
  volontari: 'Volontari & Anagrafiche',
  servizi: 'Contabilità & Servizi',
  turni: 'Calendario Turni',
  bacheca: 'Bacheca & Giornale',
  magazzino: 'Magazzino & Manutenzioni',
  timbrature: 'Timbrature & Presenze',
  indirizzi: 'Contatti & Indirizzi',
  checklists: 'Checklist Mezzi',
  config: 'Sedi, Mezzi & Impostazioni',
};

const PERSISTENT_DATA_SHARDS = new Set<SyncShardId>([
  'volontari',
  'servizi',
  'turni',
  'bacheca',
  'magazzino',
  'timbrature',
  'indirizzi',
  'checklists',
  'config',
]);

export interface ConnectionInfo {
  connected: boolean;
  status: 'connected' | 'connecting' | 'polling' | 'disconnected' | 'auth_required';
  transport: 'firestore' | 'websocket' | 'http' | 'none';
  serverUrl: string;
  firestoreActive?: boolean;
  websocketActive?: boolean;
  httpActive?: boolean;
  pinSyncActive?: boolean;
  pinSyncStorageMode?: 'postgres' | 'file' | 'unconfigured' | 'unknown';
  pinSyncAccessLevel?: 'operator' | 'volunteer' | 'none';
  pinSyncActorName?: string | null;
  firebaseStatus?: FirebaseSessionState['status'];
  firebaseEmail?: string | null;
  firebaseUid?: string | null;
  firebaseIsAdmin?: boolean;
  lastError?: string | null;
}

class RealtimeService {
  private ws: WebSocket | null = null;
  private reconnectTimer: any = null;
  private pollTimer: any = null;
  private handlers: Map<string, Set<MessageHandler>> = new Map();

  public isConnected: boolean = false;
  public connectionStatus: ConnectionInfo['status'] = 'connecting';
  public currentTransport: ConnectionInfo['transport'] = 'none';

  private wsConnected: boolean = false;
  private httpPollingOk: boolean = false;
  private firestoreActive: boolean = false;
  private lastError: string | null = null;

  // Sincronizzazione Cloud solo con PIN (senza Google e senza Email/Password)
  private pinSyncToken: string | null = null;
  private pinSyncActive: boolean = false;
  private pinSyncStorageMode: 'postgres' | 'file' | 'unconfigured' | 'unknown' = 'unknown';
  private pinSyncAccessLevel: 'operator' | 'volunteer' | 'none' = 'none';
  private pinSyncActorName: string | null = null;
  private pinSyncShardVersions: Partial<Record<SyncShardId, number>> = {};
  private pinSyncPollTimer: any = null;
  private pinSyncWriteTimers: Partial<Record<SyncShardId, any>> = {};
  private pinSyncInFlightPoll: boolean = false;
  private pinSyncReadyEmitted: boolean = false;
  private readonly PENDING_AUTONOMOUS_MISSION_KEY = 'CROCE_ORO_AUTONOMO_PENDING_SYNC';
  private lastAutonomousRetryAt: number = 0;
  private lastAutonomousVolunteerOpAt: number = 0;
  private lastAutonomousSyncedSig: string = '';

  private firebaseSession: FirebaseSessionState = {
    ready: false,
    user: null,
    email: null,
    uid: null,
    displayName: null,
    isAdmin: false,
    isAuthorized: false,
    status: 'signed_out',
    requestStatus: null,
  };

  private shardUnsubscribers: Array<() => void> = [];
  private shardVersions: Record<SyncShardId, number> = {
    mission: 0,
    volontari: 0,
    servizi: 0,
    turni: 0,
    bacheca: 0,
    magazzino: 0,
    timbrature: 0,
    indirizzi: 0,
    checklists: 0,
    config: 0,
  };
  private shardExists: Record<SyncShardId, boolean> = {
    mission: false,
    volontari: false,
    servizi: false,
    turni: false,
    bacheca: false,
    magazzino: false,
    timbrature: false,
    indirizzi: false,
    checklists: false,
    config: false,
  };
  private shardDirtyTimers: Partial<Record<SyncShardId, any>> = {};
  private firestoreFlushInFlight: Partial<Record<SyncShardId, boolean>> = {};
  private firestoreNeedsFollowup: Partial<Record<SyncShardId, boolean>> = {};
  private readonly CONFIG_DEBOUNCE_MS = 5000;
  private readonly CONFIG_LOW_PRIORITY_DEBOUNCE_MS = 60000;
  private readonly CONFIG_CACHE_STORAGE_KEY = 'CROCE_ORO_CONFIG_SHARD_CACHE_V1';
  private configDebounceTargetAt: number = 0;
  private configFollowupDebounceMs: number = 0;
  private lastSyncedConfigPayloadSig: string = '';
  private syncBadgeInFlightShards: Set<SyncShardId> = new Set();
  private lastEmittedSyncBadgeSig: string = '';
  private pinSyncFlushInFlight: Partial<Record<SyncShardId, boolean>> = {};
  private pinSyncNeedsFollowup: Partial<Record<SyncShardId, boolean>> = {};
  private readonly VOLUNTEER_SAFE_PIN_SHARDS = new Set<SyncShardId>(['mission', 'turni', 'bacheca']);
  private shardLoadedFromCloud: Record<SyncShardId, boolean> = {
    mission: false,
    volontari: false,
    servizi: false,
    turni: false,
    bacheca: false,
    magazzino: false,
    timbrature: false,
    indirizzi: false,
    checklists: false,
    config: false,
  };
  private pendingInitialWrites: Set<SyncShardId> = new Set();
  private cloudShardsReadyEmitted: boolean = false;
  private shardRetryTimers: Partial<Record<SyncShardId, any>> = {};
  private shardRetryCounts: Partial<Record<SyncShardId, number>> = {};
  private lastVolontariRefreshAt: number = 0;
  private lastExpressVolontariSig: string = '';
  private pinResetCheckInFlight: Set<string> = new Set();
  private pinResetProfilesReconciling: Set<string> = new Set();
  private pinResetProfileUnsub: (() => void) | null = null;
  private lastPinResetSweepAt: number = 0;
  private shiftSignupsUnsub: (() => void) | null = null;
  private shiftSignupsReconciling: Set<string> = new Set();
  private pendingShiftSignupsQueue: ShiftSignupRecord[] = [];
  private volunteerActivityUnsub: (() => void) | null = null;
  private pendingVolunteerActivitiesQueue: VolunteerActivityRecord[] = [];
  private volunteerActivitySignatureReconciling: Set<string> = new Set();
  private volunteerActivityLastPushAt: Map<string, number> = new Map();
  private volunteerActivityLastLoggedState: Map<string, boolean> = new Map();
  private volunteerActivityLastMezzo: Map<string, string> = new Map();
  private bachecaAcksUnsub: (() => void) | null = null;
  private bachecaAcksReconciling: Set<string> = new Set();
  private pendingBachecaAcksQueue: BachecaAckRecord[] = [];
  private bachecaInteractionsUnsub: (() => void) | null = null;
  private bachecaInteractionsReconciling: Set<string> = new Set();
  private pendingBachecaInteractionsQueue: BachecaInteractionRecord[] = [];
  private volunteerOpsUnsub: (() => void) | null = null;
  private volunteerOpsReconciling: Set<string> = new Set();
  private pendingVolunteerOpsQueue: VolunteerOpRecord[] = [];
  private raspberryNfcUnsub: (() => void) | null = null;
  private raspberryNfcReconciling: Set<string> = new Set();
  private pendingRaspberryNfcQueue: RaspberryNfcCheckinRecord[] = [];
  private lastSyncedRaspberryDevicesSig: string = '';
  private bachecaMediaCache: Map<string, BachecaMediaRecord | null> = new Map();
  private lastVolunteerCloudGpsAt: number = 0;
  private lastOperationalPushByKey: Map<string, number> = new Map();
  private lastBachecaPushSentByPost: Map<string, number> = new Map();
  private publicRosterUnsub: (() => void) | null = null;
  private publicBoardUnsub: (() => void) | null = null;
  private publicRaspberryUnsub: (() => void) | null = null;
  private publicServicePhonesUnsub: (() => void) | null = null;
  private lastPublicBoardRefreshAt: number = 0;
  private lastPublicRaspberryRefreshAt: number = 0;
  private allServicePhonesUnsub: (() => void) | null = null;
  private activeServicePhoneDeviceUnsub: (() => void) | null = null;
  private activeServicePhoneListenId: string | null = null;
  private lastServicePhoneGpsSentAt: number = 0;
  private lastServicePhoneGpsCoords: { lat: number; lng: number } | null = null;
  private lastGpsSentAt: number = 0;
  private lastGpsSentCoords: { lat: number; lng: number } | null = null;
  private verifiedPinHashByVolId: Map<string, string> = new Map();
  private pinSyncAuthInFlight: Promise<{
    active: boolean;
    storageMode: 'postgres' | 'file' | 'unconfigured' | 'unknown';
    accessLevel: 'operator' | 'volunteer' | 'none';
    error?: string;
  }> | null = null;
  private pinSyncAuthInFlightSignature: string | null = null;
  private pinSyncAuthGeneration: number = 0;

  // Cache unificata dello stato cloud tra tutti gli shard / server
  private cloudState: Record<string, any> = {};
  private pttCloudChunkBuffer: Array<{
    speakerId: string;
    speakerName?: string;
    role?: string;
    channelId: string;
    isEmergency: boolean;
    codec: string;
    payloadBase64: string;
    sampleRate: number;
    seq: number;
  }> = [];
  private pttCloudFlushTimer: any = null;
  private lastProcessedCloudBurstId: string = '';
  private seenWsAudioSeqBySpeaker: Map<string, number> = new Map();
  private seenRadioSeqByTx: Map<string, Set<number>> = new Map();
  private lastRadioTxCloudErrorTxId: string = '';
  private radioSlotUnsubscribers: Array<() => void> = [];
  private radioAudioRingUnsubscribers: Array<() => void> = [];
  private radioAudioRingDetachTimer: any = null;
  private radioSlotExists: Partial<Record<RadioSlotId, boolean>> = {};
  private radioRingSlotCursor: number = 0;
  private activeRadioTxId: string = '';
  private activeRadioTxMeta: {
    txId: string;
    channelId: string;
    speakerId: string;
    speakerName: string;
    role: 'admin' | 'volontario';
    isEmergency: boolean;
    startedAt: number;
  } | null = null;
  private radioTxRecordedChunks: Array<{
    speakerId: string;
    speakerName?: string;
    role?: string;
    channelId: string;
    isEmergency: boolean;
    codec: string;
    payloadBase64: string;
    sampleRate: number;
    seq: number;
  }> = [];
  private lastRadioPushSentAtByChannel: Map<string, number> = new Map();
  private lastRadioGroupsUpdatedAt: number = 0;
  private lastRadioRingTimestamp: number = 0;
  private seenRadioChatIds: Set<string> = new Set();
  private radioChatMessages: any[] = [];
  private localRadioClientMeta: {
    opus: boolean;
    volontarioId: string;
    role: 'admin' | 'volontario';
    activeChannelId: string;
  } = {
    opus: false,
    volontarioId: '',
    role: 'volontario',
    activeChannelId: 'general',
  };

  // URL Cloud Run predefinito per app Android / Play Store (TWA / WebView / Capacitor)
  private readonly DEFAULT_CLOUD_URL = 'https://ais-pre-hbtv34atqqzbpmvu75qbfi-778684122016.europe-west2.run.app';

  // === PROTEZIONE ANTI-SOVRASCRITTURA & MONITOR SALVATAGGI CLOUD ===
  private readonly DIRTY_SHARDS_STORAGE_KEY = 'CROCE_ORO_DIRTY_LOCAL_SHARDS_V1';
  private dirtyLocalShards: Partial<Record<SyncShardId, DirtyLocalShardRecord>> = {};
  private dirtyStatusNotifyTimer: any = null;
  private isRetryingDirtyShards = false;
  private pinSyncInitialCheckDone = false;
  private readonly AUDIT_LOG_UPLOADED_STORAGE_KEY = 'CROCE_ORO_AUDIT_LOG_UPLOADED_V1';
  private readonly CODICI_SERVIZI_CHIUSI_KEY = 'CROCE_ORO_CODICI_SERVIZI_CHIUSI';
  private uploadedAuditLogKeys: Set<string> = new Set();
  private auditLogUploadInFlight: Set<string> = new Set();

  constructor() {
    capturePublicUrlIfApplicable();
    if (isDemoModeActive()) {
      this.connectionStatus = 'disconnected';
      try {
        const readArr = (k: string): any[] => {
          const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
          if (!raw) return [];
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed : [];
        };
        this.cloudState.volontari = readArr('CROCE_ORO_VOLONTARI');
        this.cloudState.sedi = readArr('CROCE_ORO_SEDI_COMPLETE');
        this.cloudState.mezziFlotta = readArr('CROCE_ORO_MEZZI_FLOTTA');
        this.cloudState.serviziArchivio = readArr('CROCE_ORO_SERVIZI_ARCHIVIO');
        this.cloudState.bacheca = readArr('CROCE_ORO_BACHECA_COMUNICAZIONI');
        this.cloudState.magazzinoVestiario = readArr('CROCE_ORO_MAG_VESTIARIO');
        this.cloudState.contatti = readArr('CROCE_ORO_CONTATTI_ESTERNI');
        this.cloudState.ricevuteContabilita = readArr('CROCE_ORO_RICEVUTE_CONTABILITA');
        this.cloudState.noteDiDebito = readArr('CROCE_ORO_NOTE_DEBITO');
        this.cloudState.serviziCestino = readArr('CROCE_ORO_SERVIZI_CESTINO');
        this.cloudState.codiciEliminati = [];
      } catch {}
      return;
    }
    this.cloudState.codiciServiziChiusi = this.readCodiciServiziChiusiLocal();
    this.hydratePendingAutonomousMissionFromStorage();
    this.loadOfflineQueueFromStorage();
    this.loadDirtyLocalShardsFromStorage();
    this.initUploadedAuditLogTracker();
    this.initFirebaseRealtime();
    this.connect();
    this.startFallbackPolling();
    this.setupLifecycleSyncHooks();
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        void this.activatePinCloudSync(true);
      }, 50);
    }
  }

  private wsKeepAliveTimer: any = null;
  private lastWsMessageAt: number = 0;
  private awaitingPongSince: number = 0;

  // === CODA OFFLINE PERSISTENTE CON INVIO AUTOMATICO AL RITORNO DELLA RETE ===
  private readonly OFFLINE_QUEUE_STORAGE_KEY = 'CROCE_ORO_OFFLINE_SYNC_QUEUE_V1';
  private offlineQueue: Array<{ id: string; type: string; data: any; createdAt: number }> = [];
  private isFlushingOfflineQueue = false;
  private lastOfflineQueueSyncedAt = 0;
  private offlineQueueTimer: any = null;

  private readonly EPHEMERAL_NO_QUEUE_TYPES = new Set<string>([
    'PTT_AUDIO_CHUNK',
    'PTT_START',
    'PTT_STOP',
    'PING',
    'PTT_CLIENT_CAPS',
    'SESSION_HEARTBEAT',
    'UPDATE_GPS',
    'TRIGGER_RING',
    'STOP_RING',
  ]);

  private readonly COALESCE_QUEUE_TYPES = new Set<string>([
    'UPDATE_TURNI',
    'UPDATE_VOLONTARI_LIST',
    'UPDATE_BACHECA',
    'UPDATE_TIMBRATURE',
    'UPDATE_LUOGHI_TIMBRATURA',
    'UPDATE_GIORNALE_BORDO',
    'UPDATE_SEDI',
    'UPDATE_CHECKLISTS_TEMPLATES',
    'UPDATE_MEZZI_FLOTTA',
    'UPDATE_CORSI',
    'UPDATE_CONTATTI',
    'UPDATE_MAGAZZINO_PARTI',
    'UPDATE_MAGAZZINO_MEZZI',
    'UPDATE_MAGAZZINO_VESTIARIO',
    'UPDATE_ATTREZZATURE_MAGAZZINO',
    'UPDATE_MOVIMENTI_MAGAZZINO',
    'UPDATE_MANUTENZIONI',
    'UPDATE_NOTE_DEBITO',
    'UPDATE_RICEVUTE_CONTABILITA',
    'UPDATE_TESSERE',
    'UPDATE_ALTRE_ENTRATE_USCITE',
    'UPDATE_COSTI_GESTIONE',
    'UPDATE_COSTI_SERVIZIO',
    'UPDATE_AUDIT_LOG',
    'UPDATE_LIBRI_SOCIALI',
    'UPDATE_RICHIESTE_REINTEGRO',
    'UPDATE_RIFORNIMENTI_MEZZI',
    'UPDATE_METODI_PAGAMENTO_CARBURANTE',
    'UPDATE_GUASTI_MEZZI',
    'UPDATE_DOCUMENTI_SOP',
    'UPDATE_ASSEMBLEE_SONDAGGI',
    'UPDATE_IMPOSTAZIONI_MACRO_CATEGORIE',
    'UPDATE_RICHIESTE_MODIFICA_DOCUMENTI',
    'UPDATE_LISTA_ANIMALI',
    'UPDATE_NOTIFICHE_SERVIZI_PROGRAMMATI',
  ]);

  private readonly PIN_CHANNELED_NO_LEGACY_QUEUE_TYPES = new Set<string>([
    'UPDATE_TIMBRATURE',
    'UPDATE_BACHECA',
    'CONFIRM_MISSION_READ',
    'UPDATE_OPERATIVE_TIMES',
    'UPDATE_KM',
    'UPDATE_MISSION_DRAFT_DATA',
    'DISPATCH_MISSION',
    'UPDATE_NOTIFICHE_SERVIZI_PROGRAMMATI',
    'UPDATE_RIFORNIMENTI_MEZZI',
    'UPDATE_GUASTI_MEZZI',
    'UPDATE_ASSEMBLEE_SONDAGGI',
    'SUBMIT_CANDIDATURA_TURNO',
    'UPDATE_SHIFT',
    'UPDATE_VOLONTARI_LIST',
    'UPDATE_VOLONTARIO',
    'UPDATE_TURNI',
    'SEND_RADIO_MESSAGE',
    'TOGGLE_RADIO_PTT_LIVE',
    'TRIGGER_RADIO_EMERGENCY',
    'NOTIFICA_BACHECA',
  ]);

  private getActivePinVolunteerIdentity(): {
    id: string;
    nome: string;
    qualifica: string;
    mezzo: string;
    orarioInizio: string;
    pinHashes: string[];
  } | null {
    if (typeof localStorage === 'undefined') return null;

    // 1. Se attivo un Telefono di Servizio (PIN fisso 0000), fornisce l'identità per la Radio PTT senza toccare l'anagrafica volontari
    const servicePhoneSession = getSessioneTelefonoServizio();
    if (servicePhoneSession && servicePhoneSession.attivo && isTelefonoServizioId(servicePhoneSession.telefonoId)) {
      return {
        id: servicePhoneSession.telefonoId,
        nome: servicePhoneSession.nome || 'Telefono di Servizio',
        qualifica: 'Telefono di Servizio',
        mezzo: servicePhoneSession.mezzoSigla || '',
        orarioInizio: servicePhoneSession.collegatoAlle || '',
        pinHashes: [buildPinHashTelefonoServizio(servicePhoneSession.telefonoId)],
      };
    }

    const isUsableVolId = (v: string) => Boolean(v && v !== 'vol-admin' && v !== 'admin-centrale-root');
    let profiloScelto = '';
    try {
      profiloScelto = String(localStorage.getItem('CROCE_ORO_PROFILO_SCELTO') || '').trim();
    } catch {}

    // Se in modalità Centrale è attivo l'account generico Amministratore Centrale (senza ID volontario personale),
    // non mescolare un vecchio CROCE_ORO_VOLONTARIO_LOGGATO che causerebbe un falso errore "PIN non riconosciuto".
    if (profiloScelto === 'admin') {
      try {
        const rawCentrale = localStorage.getItem('CROCE_ORO_UTENTE_CENTRALE');
        if (rawCentrale) {
          const parsedCentrale = JSON.parse(rawCentrale);
          const parsedCentraleId = typeof parsedCentrale?.id === 'string' ? parsedCentrale.id.trim() : '';
          if (parsedCentrale?.isAdmin && !isUsableVolId(parsedCentraleId)) {
            return null;
          }
        }
      } catch {}
    }

    let id = '';
    let nome = '';
    let qualifica = '';
    let mezzo = '';
    let orarioInizio = '';
    const extraHashes: string[] = [];

    const readSessionObj = (storageKey: string) => {
      try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return;
        const parsedId = typeof parsed.id === 'string' ? parsed.id.trim() : '';
        if (!id && isUsableVolId(parsedId)) {
          id = parsedId;
        }
        const effectiveId = isUsableVolId(parsedId) ? parsedId : id;
        if (effectiveId && parsedId === effectiveId) {
          if (typeof parsed.pinHash === 'string' && parsed.pinHash.trim().length === 64) {
            extraHashes.push(parsed.pinHash.trim().toLowerCase());
          }
          if (typeof parsed.pin === 'string' && /^\d{4}$/.test(parsed.pin.trim())) {
            extraHashes.push(buildPinResetHash(effectiveId, parsed.pin.trim()));
          }
        }
        if (!nome) {
          nome = `${parsed.nome || ''} ${parsed.cognome || ''}`.trim() || String(parsed.volontarioNome || '').trim();
        }
        if (!qualifica) {
          qualifica = String(parsed.qualifica || (storageKey === 'CROCE_ORO_UTENTE_CENTRALE' ? 'Operatore Centrale' : '')).trim();
        }
        if (!mezzo) {
          mezzo = String(parsed.mezzoAttivo || parsed.mezzoScelto || '').trim();
        }
        if (!orarioInizio) {
          orarioInizio = String(parsed.orarioInizio || parsed.ultimoAccesso || '').trim();
        }
      } catch {}
    };

    const readTurnoSession = () => {
      try {
        const raw = localStorage.getItem('CROCE_ORO_SESSIONE_TURNO');
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || parsed.attivo !== true) return;
        const parsedId = typeof parsed.volontarioId === 'string' ? parsed.volontarioId.trim() : '';
        if (!id && isUsableVolId(parsedId)) {
          id = parsedId;
        }
        const effectiveId = isUsableVolId(parsedId) ? parsedId : id;
        if (effectiveId && parsedId === effectiveId && typeof parsed.pinHash === 'string' && parsed.pinHash.trim().length === 64) {
          extraHashes.push(parsed.pinHash.trim().toLowerCase());
        }
        if (!nome) {
          nome = String(parsed.volontarioNome || '').trim();
        }
        if (!qualifica) {
          qualifica = String(parsed.qualificaTurno || '').trim();
        }
        if (!mezzo) {
          mezzo = String(parsed.mezzoScelto || '').trim();
        }
        if (!orarioInizio) {
          orarioInizio = String(parsed.orarioInizio || '').trim();
        }
      } catch {}
    };

    // 2. Sessione attiva: in modalità Centrale dai priorità assoluta a CROCE_ORO_UTENTE_CENTRALE prima di localRadioClientMeta
    if (profiloScelto === 'admin') {
      readSessionObj('CROCE_ORO_UTENTE_CENTRALE');
      readSessionObj('CROCE_ORO_VOLONTARIO_LOGGATO');
      readTurnoSession();
    } else {
      readSessionObj('CROCE_ORO_VOLONTARIO_LOGGATO');
      readTurnoSession();
      readSessionObj('CROCE_ORO_UTENTE_CENTRALE');
    }

    if (!id) {
      const radioId = String(this.localRadioClientMeta.volontarioId || '').trim();
      if (isUsableVolId(radioId)) id = radioId;
    }

    if (!id) {
      try {
        const subId = String(localStorage.getItem('CROCE_ORO_SUBSCRIBED_VOL_ID') || '').trim();
        if (isUsableVolId(subId)) id = subId;
      } catch {}
    }
    if (!isUsableVolId(id)) return null;
    if (!nome) {
      try {
        nome = String(localStorage.getItem('CROCE_ORO_SUBSCRIBED_VOL_NOME') || '').trim();
      } catch {}
    }
    const pinHashes = this.resolveVolunteerPinHashCandidates(id, extraHashes);
    return {
      id,
      nome: nome || 'Volontario',
      qualifica: qualifica || 'Volontario',
      mezzo,
      orarioInizio,
      pinHashes,
    };
  }

  private isQuotaErrorMessage(msg?: string): boolean {
    const low = String(msg || '').toLowerCase();
    return (
      low.includes('resource-exhausted') ||
      low.includes('resource_exhausted') ||
      low.includes('quota') ||
      low.includes('too many requests') ||
      low.includes('429')
    );
  }

  private isPermissionDeniedErrorMessage(msg?: string): boolean {
    const low = String(msg || '').toLowerCase();
    return (
      low.includes('permission-denied') ||
      low.includes('permission_denied') ||
      low.includes('missing or insufficient permissions')
    );
  }

  private persistConfigShardCacheToLocalStorage() {
    if (typeof window === 'undefined') return;
    try {
      const snapshot = this.getShardPayloadFromCache('config');
      localStorage.setItem(this.CONFIG_CACHE_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {}
  }

  private persistUploadedAuditLogKeys() {
    if (typeof window === 'undefined') return;
    try {
      const keys = Array.from(this.uploadedAuditLogKeys);
      const bounded = keys.length > 1400 ? keys.slice(keys.length - 1400) : keys;
      if (bounded.length !== keys.length) {
        this.uploadedAuditLogKeys = new Set(bounded);
      }
      localStorage.setItem(this.AUDIT_LOG_UPLOADED_STORAGE_KEY, JSON.stringify(bounded));
    } catch {}
  }

  private recordKnownAuditLogEntries(entries: any[], persist = true) {
    if (!Array.isArray(entries) || entries.length === 0) return;
    let added = false;
    for (const raw of entries) {
      if (!raw || typeof raw !== 'object') continue;
      const id = String(raw.id || '').trim();
      const azione = String(raw.azione || '').trim();
      const ts = typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp) ? raw.timestamp : 0;
      if (id && !this.uploadedAuditLogKeys.has(id)) {
        this.uploadedAuditLogKeys.add(id);
        added = true;
      }
      if (azione && ts > 0) {
        const sig = getAuditLogEntryDedupSignature({ timestamp: ts, azione });
        if (!this.uploadedAuditLogKeys.has(sig)) {
          this.uploadedAuditLogKeys.add(sig);
          added = true;
        }
      }
    }
    if (added && persist) {
      this.persistUploadedAuditLogKeys();
    }
  }

  private initUploadedAuditLogTracker() {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.AUDIT_LOG_UPLOADED_STORAGE_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.uploadedAuditLogKeys = new Set(parsed.map((x) => String(x || '').trim()).filter(Boolean));
        }
        return;
      }
      // Prima migrazione verso la raccolta dedicata audit_log:
      // marca le voci preesistenti già salvate localmente come storico noto per evitare ri-caricamenti massivi.
      const preExisting = getAuditLogEntries();
      if (preExisting.length > 0) {
        this.recordKnownAuditLogEntries(preExisting, false);
      }
      this.persistUploadedAuditLogKeys();
    } catch {}
  }

  private async uploadPendingAuditLogEntries(entries: AuditLogEntry[]): Promise<void> {
    if (!this.firebaseSession.isAuthorized || !Array.isArray(entries) || entries.length === 0) return;
    const pending = entries.filter((entry) => {
      if (!entry || !entry.id || !entry.azione) return false;
      if (this.auditLogUploadInFlight.has(entry.id)) return false;
      const sig = getAuditLogEntryDedupSignature(entry);
      return !this.uploadedAuditLogKeys.has(entry.id) && !this.uploadedAuditLogKeys.has(sig);
    });
    if (pending.length === 0) return;

    // Ordine cronologico (più vecchio prima) per preservare l'ordine temporale dei documenti creati
    const chronological = pending.slice().reverse();
    for (const entry of chronological) {
      this.auditLogUploadInFlight.add(entry.id);
      try {
        const createdId = await writeAuditLogEntryFirestore(entry);
        this.uploadedAuditLogKeys.add(entry.id);
        if (createdId) this.uploadedAuditLogKeys.add(createdId);
        this.uploadedAuditLogKeys.add(getAuditLogEntryDedupSignature(entry));
        this.persistUploadedAuditLogKeys();
      } catch (err: any) {
        console.warn('[Realtime] Errore scrittura audit_log su Firestore:', err?.message || err);
      } finally {
        this.auditLogUploadInFlight.delete(entry.id);
      }
    }
  }

  private persistDirtyLocalShards() {
    if (typeof window === 'undefined') return;
    try {
      const entries = Object.values(this.dirtyLocalShards).filter(Boolean);
      if (entries.length === 0) {
        localStorage.removeItem(this.DIRTY_SHARDS_STORAGE_KEY);
      } else {
        localStorage.setItem(this.DIRTY_SHARDS_STORAGE_KEY, JSON.stringify(this.dirtyLocalShards));
      }
    } catch {}
  }

  private hydrateDirtyShardFromLocalStorage(shardId: SyncShardId) {
    if (typeof window === 'undefined') return;
    const readJson = (key: string): any => {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : undefined;
      } catch {
        return undefined;
      }
    };
    const setIfArray = (stateKey: string, lsKey: string) => {
      const val = readJson(lsKey);
      if (Array.isArray(val)) this.cloudState[stateKey] = val;
    };
    switch (shardId) {
      case 'mission': {
        this.cloudState.codiciServiziChiusi = this.readCodiciServiziChiusiLocal();
        break;
      }
      case 'volontari': {
        setIfArray('volontari', 'CROCE_ORO_VOLONTARI_DB');
        setIfArray('volontariEliminatiIds', 'CROCE_ORO_VOLONTARI_ELIMINATI');
        break;
      }
      case 'turni': {
        const t = readJson('CROCE_ORO_TURNI_SEDI');
        if (Array.isArray(t)) this.cloudState.turni = normalizzaTurniSedi(t);
        break;
      }
      case 'servizi': {
        const srv = readServiziArchivioFromLocalStorage();
        if (srv.length > 0) this.cloudState.serviziArchivio = srv;
        setIfArray('codiciEliminati', 'CROCE_ORO_CODICI_ELIMINATI');
        setIfArray('serviziCestino', 'CROCE_ORO_SERVIZI_CESTINO');
        setIfArray('corsiFormazione', 'CROCE_ORO_CORSI');
        setIfArray('noteDiDebito', 'CROCE_ORO_NOTE_DEBITO');
        setIfArray('ricevuteContabilita', 'CROCE_ORO_RICEVUTE_CONTABILITA');
        setIfArray('tessereAssociative', 'CROCE_ORO_TESSERE');
        setIfArray('altreEntrateUscite', 'CROCE_ORO_ALTRE_ENTRATE_USCITE');
        setIfArray('costiGestione', 'CROCE_ORO_COSTI_GESTIONE');
        break;
      }
      case 'bacheca': {
        setIfArray('bacheca', 'CROCE_ORO_BACHECA_COMUNICAZIONI');
        setIfArray('bachecaEliminatiIds', 'CROCE_ORO_BACHECA_ELIMINATI');
        setIfArray('giornaleBordo', 'CROCE_ORO_GIORNALE_BORDO');
        break;
      }
      case 'magazzino': {
        setIfArray('magazzinoParti', 'CROCE_ORO_MAGAZZINO_PARTI_MEZZI');
        setIfArray('magazzinoMezzi', 'CROCE_ORO_MAGAZZINO_MEZZI');
        setIfArray('magazzinoVestiario', 'CROCE_ORO_MAG_VESTIARIO');
        setIfArray('attrezzatureOperative', 'CROCE_ORO_ATTREZZATURE');
        setIfArray('movimentiMagazzino', 'CROCE_ORO_MOVIMENTI_MAG');
        setIfArray('manutenzioniMezzi', 'CROCE_ORO_MANUTENZIONI');
        break;
      }
      case 'timbrature': {
        setIfArray('timbrature', 'CROCE_ORO_TIMBRATURE');
        setIfArray('luoghiTimbratura', 'CROCE_ORO_LUOGHI_TIMBRATURA');
        break;
      }
      case 'indirizzi': {
        setIfArray('contatti', 'CROCE_ORO_CONTATTI_ESTERNI');
        setIfArray('indirizziCollezionati', 'CROCE_ORO_INDIRIZZI_COLLEZIONATI');
        break;
      }
      case 'checklists': {
        setIfArray('checklistsTemplates', 'CROCE_ORO_CHECKLISTS_TEMPLATES');
        setIfArray('checklistsCompilate', 'CROCE_ORO_CHECKLISTS_COMPILATE');
        break;
      }
      case 'config': {
        const cachedConfig = readJson(this.CONFIG_CACHE_STORAGE_KEY);
        if (cachedConfig && typeof cachedConfig === 'object' && !Array.isArray(cachedConfig)) {
          for (const [k, v] of Object.entries(cachedConfig)) {
            if (v !== undefined && this.cloudState[k] === undefined) {
              this.cloudState[k] = v;
            }
          }
        }
        const sedi = readJson('CROCE_ORO_SEDI_COMPLETE');
        if (Array.isArray(sedi)) this.cloudState.sedi = normalizzaListaSediAssociative(sedi);
        setIfArray('mezziFlotta', 'CROCE_ORO_MEZZI_FLOTTA');
        setIfArray('costiServizio', 'CROCE_ORO_COSTI_SERVIZIO');
        const impMacro = readJson('CROCE_ORO_IMPOSTAZIONI_MACRO_CATEGORIE_V1');
        if (impMacro && typeof impMacro === 'object') {
          this.cloudState.impostazioniMacroCategorie = impMacro;
        }
        break;
      }
      default:
        break;
    }
  }

  private hasLocalOperatorSession(): boolean {
    if (this.firebaseSession.isAuthorized || this.pinSyncAccessLevel === 'operator') return true;
    if (typeof localStorage === 'undefined') return false;
    try {
      if (localStorage.getItem('CROCE_ORO_UTENTE_CENTRALE')) return true;
      if (localStorage.getItem('CROCE_ORO_PROFILO_SCELTO') === 'admin') return true;
    } catch {}
    return false;
  }

  private loadDirtyLocalShardsFromStorage() {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.DIRTY_SHARDS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      const maxAgeMs = 7 * 24 * 3600 * 1000;
      const now = Date.now();
      const isOperatorLocal = this.hasLocalOperatorSession();
      const restored: Partial<Record<SyncShardId, DirtyLocalShardRecord>> = {};
      for (const sid of ALL_SHARD_IDS) {
        const rec = (parsed as any)[sid];
        if (!rec || typeof rec !== 'object') continue;
        if (sid === 'volontari' && !isOperatorLocal) continue;
        const ts = Number(rec.updatedAt || 0);
        if (!ts || now - ts > maxAgeMs) continue;
        const savedReason = (rec.reason || 'pending_sync') as DirtyShardReason;
        restored[sid] = {
          shardId: sid,
          updatedAt: ts,
          // Mantieni pending_sync all'avvio finché l'autenticazione Cloud (Google / Postgres PIN) non termina: evita falsi avvisi "Cloud Non Collegato"
          reason: savedReason === 'no_cloud_session' ? 'pending_sync' : savedReason,
          lastError: savedReason === 'no_cloud_session' ? undefined : (typeof rec.lastError === 'string' ? rec.lastError : undefined),
          attempts: Number(rec.attempts || 0),
        };
        this.hydrateDirtyShardFromLocalStorage(sid);
        this.pendingInitialWrites.add(sid);
      }
      this.dirtyLocalShards = restored;
      this.persistDirtyLocalShards();
    } catch {
      this.dirtyLocalShards = {};
    }
  }

  private markShardDirtyLocal(shardId: SyncShardId, reason: DirtyShardReason, lastError?: string, immediateNotify = false) {
    if (!PERSISTENT_DATA_SHARDS.has(shardId)) return;
    const prev = this.dirtyLocalShards[shardId];
    this.dirtyLocalShards[shardId] = {
      shardId,
      updatedAt: Date.now(),
      reason,
      lastError: reason === 'pending_sync' ? undefined : (lastError ?? prev?.lastError),
      attempts: reason === 'pending_sync' ? (prev?.attempts || 0) : (prev?.attempts || 0) + 1,
    };
    this.persistDirtyLocalShards();
    this.emitSyncBadgeState();
    if (immediateNotify || reason !== 'pending_sync') {
      this.emitCloudSaveStatus();
    } else {
      if (this.dirtyStatusNotifyTimer) clearTimeout(this.dirtyStatusNotifyTimer);
      this.dirtyStatusNotifyTimer = setTimeout(() => {
        this.dirtyStatusNotifyTimer = null;
        this.emitCloudSaveStatus();
      }, 2500);
    }
  }

  private markShardCloudSynced(shardId: SyncShardId) {
    const hadDirty = Boolean(this.dirtyLocalShards[shardId]);
    if (hadDirty) {
      delete this.dirtyLocalShards[shardId];
      this.persistDirtyLocalShards();
      this.emitCloudSaveStatus();
    }
    this.emitSyncBadgeState();
  }

  public hasActiveCloudWriteChannel(): boolean {
    return Boolean(
      this.firebaseSession.isAuthorized ||
        (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured')
    );
  }

  private isCloudAuthStillInitializing(): boolean {
    if (this.hasActiveCloudWriteChannel()) return false;
    return !this.firebaseSession.ready || !this.pinSyncInitialCheckDone;
  }

  private escalatePendingShardsIfNoCloudChannel(customMsg?: string) {
    if (this.hasActiveCloudWriteChannel() || this.isCloudAuthStillInitializing()) return;
    const msg =
      customMsg ||
      (this.pinSyncStorageMode === 'unconfigured'
        ? 'Accesso solo PIN senza database Postgres su Vercel: modifica protetta in locale finché non colleghi Postgres o Cloud Sync Google.'
        : 'Cloud Sync non collegato: modifica protetta in locale e non ancora inviata al server.');
    let changed = false;
    for (const sid of Object.keys(this.dirtyLocalShards) as SyncShardId[]) {
      const rec = this.dirtyLocalShards[sid];
      if (rec && rec.reason === 'pending_sync') {
        this.dirtyLocalShards[sid] = {
          ...rec,
          reason: 'no_cloud_session',
          lastError: rec.lastError || msg,
        };
        changed = true;
      }
    }
    if (changed) {
      this.persistDirtyLocalShards();
      this.emitCloudSaveStatus();
    }
  }

  public getCloudSaveStatus(): CloudSaveStatus {
    const records = Object.values(this.dirtyLocalShards)
      .filter((r): r is DirtyLocalShardRecord => Boolean(r))
      .sort((a, b) => b.updatedAt - a.updatedAt);

    const hasWriter = this.hasActiveCloudWriteChannel();
    const authBooting = this.isCloudAuthStillInitializing();
    const hasError = records.some(
      (r) => r.reason === 'quota_exceeded' || r.reason === 'network_or_write_error'
    );
    const isQuotaExceeded = records.some((r) => r.reason === 'quota_exceeded');
    // Se un canale Cloud (Google Firestore o Postgres PIN) è già Live oppure è ancora in fase di avvio iniziale,
    // non mostrare il falso avviso "CLOUD NON COLLEGATO".
    const isMissingCloudBackend =
      !hasWriter && !authBooting && records.some((r) => r.reason === 'no_cloud_session');
    const lastErrRec = records.find((r) => {
      if (!r.lastError) return false;
      if (hasWriter && r.reason === 'no_cloud_session') return false;
      return true;
    });
    const now = Date.now();
    const hasFreshPending =
      hasWriter &&
      records.some((r) => r.reason === 'pending_sync' && now - (r.updatedAt || 0) < 15000);

    return {
      dirtyShards: records.map((r) => ({
        shardId: r.shardId,
        label: SHARD_LABELS_IT[r.shardId] || r.shardId,
        updatedAt: r.updatedAt,
        reason: hasWriter && r.reason === 'no_cloud_session' ? 'pending_sync' : r.reason,
        lastError: hasWriter && r.reason === 'no_cloud_session' ? undefined : r.lastError,
      })),
      hasUnsavedLocalChanges: records.length > 0,
      hasError,
      isQuotaExceeded,
      isMissingCloudBackend,
      isSaving: Boolean(this.isRetryingDirtyShards || hasFreshPending),
      lastError: lastErrRec?.lastError || null,
    };
  }

  private emitCloudSaveStatus() {
    this.emit('cloud_save_status', this.getCloudSaveStatus());
    this.emitSyncBadgeState();
  }

  private computeSyncBadgeState(): SyncBadgeState {
    const pendingSet = new Set<SyncShardId>();
    for (const sid of Object.keys(this.dirtyLocalShards) as SyncShardId[]) {
      if (this.dirtyLocalShards[sid]) pendingSet.add(sid);
    }
    for (const sid of Object.keys(this.shardDirtyTimers) as SyncShardId[]) {
      if (this.shardDirtyTimers[sid]) pendingSet.add(sid);
    }
    for (const sid of Object.keys(this.shardRetryTimers) as SyncShardId[]) {
      if (this.shardRetryTimers[sid]) pendingSet.add(sid);
    }

    const inFlightCount =
      this.syncBadgeInFlightShards.size +
      (Object.keys(this.firestoreFlushInFlight) as SyncShardId[]).filter(
        (sid) => this.firestoreFlushInFlight[sid] && !this.syncBadgeInFlightShards.has(sid)
      ).length;

    const pendingCount = pendingSet.size;
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    const records = Object.values(this.dirtyLocalShards)
      .filter((r): r is DirtyLocalShardRecord => Boolean(r))
      .sort((a, b) => b.updatedAt - a.updatedAt);

    const hasWriter = this.hasActiveCloudWriteChannel();
    const authBooting = this.isCloudAuthStillInitializing();
    const errorRecord = records.find(
      (r) =>
        r.reason === 'quota_exceeded' ||
        r.reason === 'network_or_write_error' ||
        (r.reason === 'no_cloud_session' && !hasWriter && !authBooting)
    );

    if (inFlightCount > 0 || this.isRetryingDirtyShards) {
      return {
        status: 'syncing',
        pendingCount: Math.max(pendingCount, inFlightCount),
      };
    }

    if (pendingCount > 0 && (!isOnline || Boolean(errorRecord))) {
      return {
        status: 'offline_error',
        pendingCount,
        lastError:
          errorRecord?.lastError ||
          (!isOnline ? 'Dispositivo offline: modifiche salvate in locale.' : undefined),
      };
    }

    if (pendingCount > 0) {
      return {
        status: 'pending',
        pendingCount,
      };
    }

    return {
      status: 'synced',
      pendingCount: 0,
    };
  }

  public getSyncBadgeState(): SyncBadgeState {
    return this.computeSyncBadgeState();
  }

  private emitSyncBadgeState() {
    const next = this.computeSyncBadgeState();
    const sig = `${next.status}|${next.pendingCount}|${next.lastError || ''}`;
    if (sig === this.lastEmittedSyncBadgeSig) return;
    this.lastEmittedSyncBadgeSig = sig;
    this.emit('sync_badge_state', next);
  }

  public subscribeSyncBadgeState(cb: (state: SyncBadgeState) => void): () => void {
    try {
      cb(this.getSyncBadgeState());
    } catch {}
    return this.on('sync_badge_state', cb);
  }

  private withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
    let timer: any = null;
    const timeoutPromise = new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
    });
    return Promise.race([promise, timeoutPromise]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  public async retryDirtyLocalShards(): Promise<{
    saved: SyncShardId[];
    failed: SyncShardId[];
    reason?: string;
  }> {
    if (this.isRetryingDirtyShards) {
      return { saved: [], failed: [] };
    }
    const dirtyIds = Object.keys(this.dirtyLocalShards) as SyncShardId[];
    if (dirtyIds.length === 0) return { saved: [], failed: [] };

    this.isRetryingDirtyShards = true;
    this.emitCloudSaveStatus();

    const saved: SyncShardId[] = [];
    const failed: SyncShardId[] = [];
    let reason: string | undefined;

    try {
      // Se non siamo autenticati su Google Firebase, tenta di attivare Postgres PIN Cloud Sync
      if (!this.firebaseSession.isAuthorized && !this.pinSyncActive && this.hasLocalPinSession()) {
        const pinRes = await this.activatePinCloudSync(false);
        if (!pinRes.active && pinRes.error) {
          reason = pinRes.error;
        }
      }

      const canWriteFirestore = Boolean(this.firebaseSession.isAuthorized);
      const canWritePinSync = Boolean(this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured');

      if (!canWriteFirestore && !canWritePinSync) {
        const msg =
          reason ||
          (this.pinSyncStorageMode === 'unconfigured'
            ? 'Accesso solo PIN senza database Postgres collegato su Vercel (collega Neon Postgres oppure attiva Cloud Sync Google).'
            : 'Nessun canale Cloud attivo (accedi con Cloud Sync Google oppure collega Postgres su Vercel).');
        dirtyIds.forEach((sid) => this.markShardDirtyLocal(sid, 'no_cloud_session', msg, true));
        return { saved: [], failed: dirtyIds, reason: msg };
      }

      // Promuove subito eventuali vecchi no_cloud_session a pending_sync ora che il canale Cloud è attivo
      for (const sid of dirtyIds) {
        const rec = this.dirtyLocalShards[sid];
        if (rec && rec.reason === 'no_cloud_session') {
          this.dirtyLocalShards[sid] = {
            ...rec,
            reason: 'pending_sync',
            lastError: undefined,
            updatedAt: Date.now(),
          };
        }
      }
      this.persistDirtyLocalShards();
      this.emitCloudSaveStatus();

      const processShard = async (sid: SyncShardId) => {
        // Un profilo volontario solo PIN non ha permessi di scrittura sugli shard amministrativi: evita errori falsi/bloccanti
        if (!canWriteFirestore && this.pinSyncAccessLevel === 'volunteer' && !this.VOLUNTEER_SAFE_PIN_SHARDS.has(sid)) {
          this.markShardCloudSynced(sid);
          saved.push(sid);
          return;
        }

        this.hydrateDirtyShardFromLocalStorage(sid);
        let okAny = false;
        let lastErr = '';

        const tasks: Array<Promise<void>> = [];

        if (
          canWritePinSync &&
          (this.pinSyncAccessLevel === 'operator' || this.VOLUNTEER_SAFE_PIN_SHARDS.has(sid))
        ) {
          tasks.push(
            this.withTimeout(
              this.flushShardToPinSync(sid),
              14000,
              `Timeout salvataggio Postgres (${sid})`
            )
              .then((okPin) => {
                if (okPin) okAny = true;
              })
              .catch((err: any) => {
                if (!lastErr) lastErr = err?.message || `Errore salvataggio Postgres (${sid})`;
              })
          );
        }

        if (canWriteFirestore) {
          tasks.push(
            this.withTimeout(
              this.flushShardToFirestore(sid),
              35000,
              `Timeout salvataggio Firestore (${sid})`
            )
              .then(() => {
                okAny = true;
              })
              .catch((err: any) => {
                lastErr = err?.message || `Errore scrittura Cloud (${sid})`;
              })
          );
        }

        await Promise.all(tasks);

        if (okAny) {
          this.markShardCloudSynced(sid);
          saved.push(sid);
        } else {
          const errReason: DirtyShardReason = this.isQuotaErrorMessage(lastErr)
            ? 'quota_exceeded'
            : 'network_or_write_error';
          this.markShardDirtyLocal(
            sid,
            errReason,
            lastErr || 'Salvataggio sul cloud non riuscito. Le modifiche restano protette in locale.',
            true
          );
          failed.push(sid);
          if (!reason && lastErr) reason = lastErr;
        }
      };

      // Invia massimo 2 shard per batch per evitare saturazione coda Firestore/rete e falsi timeout su anagrafiche pesanti
      const CONCURRENCY = 2;
      for (let i = 0; i < dirtyIds.length; i += CONCURRENCY) {
        const batch = dirtyIds.slice(i, i + CONCURRENCY);
        await Promise.all(batch.map((sid) => processShard(sid)));
      }
    } finally {
      this.isRetryingDirtyShards = false;
      this.emitCloudSaveStatus();
    }

    return { saved, failed, reason };
  }

  public async discardDirtyLocalShardsAndPullFromCloud(): Promise<void> {
    this.dirtyLocalShards = {};
    this.pendingInitialWrites.clear();
    this.persistDirtyLocalShards();
    this.emitCloudSaveStatus();
    if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
      await this.pullPinSyncShards(true).catch(() => {});
    }
    if (this.firebaseSession.isAuthorized) {
      await Promise.all(ALL_SHARD_IDS.map((sid) => this.refreshShardFromServer(sid).catch(() => {})));
    }
  }

  private loadOfflineQueueFromStorage() {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.OFFLINE_QUEUE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const maxAgeMs = 12 * 3600 * 1000;
          const now = Date.now();
          const isStaticPinMode = this.isServerlessStaticHost() && !this.firebaseSession.isAuthorized;
          const cleaned = parsed
            .filter((x) => {
              if (!x || typeof x.type !== 'string') return false;
              if (this.EPHEMERAL_NO_QUEUE_TYPES.has(x.type)) return false;
              const age = now - Number(x.createdAt || 0);
              if (age > maxAgeMs) return false;
              // Su Vercel in modalità volontario PIN-only elimina eventuali vecchi eventi legacy non smaltibili (fix banner bloccato)
              if (isStaticPinMode && !x.type.startsWith('VOLUNTEER_OP:')) {
                return false;
              }
              return true;
            })
            .slice(-60);
          this.offlineQueue = cleaned;
          if (cleaned.length !== parsed.length) {
            try {
              localStorage.setItem(this.OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(cleaned));
            } catch {}
          }
        }
      }
    } catch {
      this.offlineQueue = [];
    }
  }

  private persistOfflineQueue() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(
        this.OFFLINE_QUEUE_STORAGE_KEY,
        JSON.stringify(this.offlineQueue.slice(-60))
      );
    } catch {
      // Se lo storage è pieno, mantieni solo gli ultimi 20 elementi critici
      try {
        this.offlineQueue = this.offlineQueue.slice(-20);
        localStorage.setItem(this.OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(this.offlineQueue));
      } catch {}
    }
    this.emitOfflineQueueStatus();
  }

  private emitOfflineQueueStatus() {
    this.emit('offline_queue_status', this.getOfflineQueueStatus());
  }

  public getOfflineQueueStatus(): {
    online: boolean;
    pendingCount: number;
    syncing: boolean;
    lastSyncedAt: number;
  } {
    const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    return {
      online,
      pendingCount: this.offlineQueue.length,
      syncing: this.isFlushingOfflineQueue,
      lastSyncedAt: this.lastOfflineQueueSyncedAt,
    };
  }

  private enqueueOfflineEvent(type: string, data: any) {
    if (this.EPHEMERAL_NO_QUEUE_TYPES.has(type)) return;
    // Su host statico Vercel senza Google Auth, non intrappolare eventi già instradati sui canali PIN Firestore
    if (
      this.isServerlessStaticHost() &&
      !this.firebaseSession.isAuthorized &&
      !type.startsWith('VOLUNTEER_OP:')
    ) {
      return;
    }
    // Evita di saturare localStorage con payload enormi (>250KB)
    try {
      const serializedSize = JSON.stringify(data || {}).length;
      if (serializedSize > 250000) return;
    } catch {
      return;
    }
    const entry = {
      id: `oq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type,
      data,
      createdAt: Date.now(),
    };
    if (this.COALESCE_QUEUE_TYPES.has(type)) {
      const idx = this.offlineQueue.findIndex((item) => item.type === type);
      if (idx >= 0) {
        this.offlineQueue[idx] = entry;
      } else {
        this.offlineQueue.push(entry);
      }
    } else {
      this.offlineQueue.push(entry);
    }
    if (this.offlineQueue.length > 60) {
      this.offlineQueue = this.offlineQueue.slice(-60);
    }
    this.persistOfflineQueue();
  }

  public async flushOfflineQueue(): Promise<number> {
    if (this.isFlushingOfflineQueue || this.offlineQueue.length === 0) return 0;
    const isBrowserOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    if (!isBrowserOnline) {
      this.emitOfflineQueueStatus();
      return 0;
    }
    const wsOpen = Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
    const cloudReady = Boolean(this.firebaseSession.isAuthorized && this.firestoreActive);

    this.isFlushingOfflineQueue = true;
    this.emitOfflineQueueStatus();
    let flushed = 0;

    try {
      const batch = [...this.offlineQueue];
      const remaining: typeof this.offlineQueue = [];

      for (const item of batch) {
        let delivered = false;
        try {
          if (item.type.startsWith('VOLUNTEER_OP:')) {
            const actionType = item.type.slice('VOLUNTEER_OP:'.length) as VolunteerOpActionType;
            const vol = this.getActivePinVolunteerIdentity();
            if (vol && item.data && typeof item.data === 'object') {
              const res = await submitVolunteerOpFirestore({
                actionType,
                volontarioId: item.data._volId || vol.id,
                volontarioNome: item.data._volNome || vol.nome,
                payload: item.data.payload || item.data,
                verifyingPinHashes: vol.pinHashes,
              });
              if (res.ok) {
                delivered = true;
              }
            } else {
              // Nessun volontario attivo compatibile: evita blocco infinito
              delivered = true;
            }
          } else if (this.isServerlessStaticHost() && !wsOpen && !cloudReady) {
            // Evento legacy non inviabile su host statico PIN-only: scarta per sbloccare definitivamente la coda
            delivered = true;
          } else {
            this.applyLocalEventToShards(item.type, item.data);
            if (cloudReady) {
              delivered = true;
            }
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
              this.ws.send(JSON.stringify({ type: item.type, data: item.data }));
              delivered = true;
            } else if (!this.isServerlessStaticHost()) {
              const targetBase = this.getApiBaseUrl();
              if (targetBase) {
                const resp = await fetch(`${targetBase}/api/event`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ type: item.type, data: item.data }),
                  cache: 'no-store',
                });
                if (resp.ok) delivered = true;
              }
            }
          }
        } catch {
          delivered = false;
        }

        if (delivered) {
          flushed++;
        } else {
          remaining.push(item);
        }
      }

      this.offlineQueue = remaining;
      if (flushed > 0) {
        this.lastOfflineQueueSyncedAt = Date.now();
        // Forza flush immediato di tutti gli shard dirty su Firestore e Postgres PIN Sync
        (Object.keys(this.shardDirtyTimers) as SyncShardId[]).forEach((shardId) => {
          if (this.shardDirtyTimers[shardId]) {
            clearTimeout(this.shardDirtyTimers[shardId]);
            delete this.shardDirtyTimers[shardId];
            this.flushShardToFirestoreWithRetry(shardId);
          }
        });
        (Object.keys(this.pinSyncWriteTimers) as SyncShardId[]).forEach((shardId) => {
          if (this.pinSyncWriteTimers[shardId]) {
            clearTimeout(this.pinSyncWriteTimers[shardId]);
            delete this.pinSyncWriteTimers[shardId];
            void this.flushShardToPinSync(shardId, false, true);
          }
        });
      }
      this.persistOfflineQueue();
    } finally {
      this.isFlushingOfflineQueue = false;
      this.emitOfflineQueueStatus();
    }

    return flushed;
  }

  private getSavedPushEndpoint(): string | undefined {
    if (typeof window === 'undefined') return undefined;
    try {
      const ep = localStorage.getItem('CROCE_ORO_PUSH_ENDPOINT') || '';
      return ep.startsWith('https://') ? ep : undefined;
    } catch {
      return undefined;
    }
  }

  public forceReconnectWebSocket() {
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.wsConnected = false;
    this.awaitingPongSince = 0;
    this.connect();
  }

  public ensureConnected() {
    if (!this.ws || (this.ws.readyState !== WebSocket.OPEN && this.ws.readyState !== WebSocket.CONNECTING)) {
      this.connect();
      return;
    }
    if (this.ws.readyState === WebSocket.OPEN) {
      const now = Date.now();
      // Se il socket non ha dato segni di vita da > 22s o ha un PING senza PONG da > 6.5s, è uno zombie (es. cambio rete 4G <-> Wi-Fi): riconnetti subito!
      if (
        (this.awaitingPongSince > 0 && now - this.awaitingPongSince > 6500) ||
        (this.lastWsMessageAt > 0 && now - this.lastWsMessageAt > 25000)
      ) {
        this.forceReconnectWebSocket();
        return;
      }
      try {
        this.awaitingPongSince = now;
        this.ws.send(JSON.stringify({ type: 'PING', data: { ts: now } }));
        this.ws.send(JSON.stringify({ type: 'PTT_CLIENT_CAPS', data: this.localRadioClientMeta }));
      } catch {
        this.forceReconnectWebSocket();
      }
    }
  }

  private setupLifecycleSyncHooks() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const flushPending = () => {
      (Object.keys(this.shardDirtyTimers) as SyncShardId[]).forEach((shardId) => {
        if (this.shardDirtyTimers[shardId]) {
          clearTimeout(this.shardDirtyTimers[shardId]);
          delete this.shardDirtyTimers[shardId];
          if (shardId === 'config') {
            this.configDebounceTargetAt = 0;
            if (this.firebaseSession.isAuthorized && !this.firestoreFlushInFlight['config']) {
              this.firestoreFlushInFlight['config'] = true;
              this.flushShardToFirestore('config', { preferRest: true, keepalive: true })
                .catch((err) => {
                  const errMsg = err?.message || 'Errore salvataggio Cloud (config)';
                  const isQuota = this.isQuotaErrorMessage(errMsg);
                  this.markShardDirtyLocal(
                    'config',
                    isQuota ? 'quota_exceeded' : 'network_or_write_error',
                    errMsg,
                    true
                  );
                })
                .finally(() => {
                  this.firestoreFlushInFlight['config'] = false;
                  this.emitSyncBadgeState();
                });
            } else {
              this.emitSyncBadgeState();
            }
          } else {
            this.flushShardToFirestore(shardId).catch(() => {});
          }
        }
      });
      (Object.keys(this.pinSyncWriteTimers) as SyncShardId[]).forEach((shardId) => {
        if (this.pinSyncWriteTimers[shardId]) {
          clearTimeout(this.pinSyncWriteTimers[shardId]);
          delete this.pinSyncWriteTimers[shardId];
          void this.flushShardToPinSync(shardId, false, true);
        }
      });
      // Se è attivo un Servizio Autonomo locale, sincronizza stato + orari immediatamente prima dello standby
      if (this.readPendingAutonomousMission() && navigator.onLine !== false) {
        this.writeRadioLiveStateToCloud('general');
        this.retryPendingAutonomousMissionSync(false);
      }
    };

    const wakeTransport = () => {
      this.ensureConnected();
      const now = Date.now();
      // Se un servizio autonomo avviato localmente non era ancora arrivato al server prima dello standby, reinvialo subito!
      if (this.readPendingAutonomousMission() && navigator.onLine !== false) {
        this.retryPendingAutonomousMissionSync(false);
      }
      // Riduciamo le letture forzate al ritorno in primo piano (10 min) perché onSnapshot è già live
      const refreshCooldownMs = this.firestoreActive || this.publicRosterUnsub ? 600_000 : 30_000;
      if (this.firebaseSession.isAuthorized && now - this.lastVolontariRefreshAt > refreshCooldownMs) {
        this.lastVolontariRefreshAt = now;
        this.refreshShardFromServer('volontari').catch(() => {});
        this.reconcileCompletedPinResets().catch(() => {});
      } else if (!this.firebaseSession.isAuthorized && now - this.lastVolontariRefreshAt > refreshCooldownMs) {
        this.lastVolontariRefreshAt = now;
        this.refreshPublicVolunteerRoster().catch(() => {});
      }
      // Su ritorno in primo piano, se Postgres PIN Sync è attivo aggiorna subito ed eventualmente reinvia shard locali in sospeso
      if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
        void this.pullPinSyncShards(false);
      }
      if (Object.keys(this.dirtyLocalShards).length > 0 && navigator.onLine !== false) {
        if (this.firebaseSession.isAuthorized || (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured')) {
          void this.retryDirtyLocalShards();
        }
      }
    };

    // Heartbeat attivo ogni 10s con rilevamento zombie-socket (PONG watchdog) per mantenere viva la portante radio su 4G/5G e Wi-Fi
    if (!this.wsKeepAliveTimer) {
      this.wsKeepAliveTimer = setInterval(() => {
        const now = Date.now();
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          if (this.awaitingPongSince > 0 && now - this.awaitingPongSince > 6500) {
            this.forceReconnectWebSocket();
            return;
          }
          try {
            if (!this.awaitingPongSince) {
              this.awaitingPongSince = now;
            }
            this.ws.send(JSON.stringify({ type: 'PING', data: { ts: now } }));
          } catch {
            this.forceReconnectWebSocket();
          }
        } else if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
          this.connect();
        }
      }, 10000);
    }

    // Rileva immediatamente cambi di rete mobile (Wi-Fi <-> 4G/5G) su Android/Chrome e forza il ripristino della portante radio
    const navConn = (navigator as any)?.connection;
    if (navConn && typeof navConn.addEventListener === 'function') {
      try {
        navConn.addEventListener('change', () => {
          this.forceReconnectWebSocket();
          this.emit('NETWORK_CHANGED', { ts: Date.now() });
        });
      } catch {}
    }

    if (!this.offlineQueueTimer) {
      this.offlineQueueTimer = setInterval(() => {
        if (this.offlineQueue.length > 0 && navigator.onLine !== false) {
          this.flushOfflineQueue().catch(() => {});
        }
      }, 15000);
    }

    window.addEventListener('pagehide', flushPending);
    window.addEventListener('offline', () => {
      this.emitOfflineQueueStatus();
      this.emitSyncBadgeState();
    });
    window.addEventListener('online', () => {
      this.emitOfflineQueueStatus();
      this.emitSyncBadgeState();
      this.forceReconnectWebSocket();
      wakeTransport();
      setTimeout(() => {
        this.flushOfflineQueue().catch(() => {});
      }, 900);
    });
    window.addEventListener('focus', wakeTransport);
    window.addEventListener('pageshow', wakeTransport);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushPending();
      } else if (document.visibilityState === 'visible') {
        wakeTransport();
        if (this.dirtyLocalShards['config'] && navigator.onLine !== false) {
          void this.retryDirtyLocalShards();
        }
      }
    });
  }

  private async refreshShardFromServer(shardId: SyncShardId) {
    if (!this.firebaseSession.isAuthorized) return;
    const res = await readShardDocFromServer(shardId);
    this.shardLoadedFromCloud[shardId] = true;
    this.shardExists[shardId] = res.exists;
    if (res.exists && res.data) {
      const incomingVer = typeof res.data.version === 'number' ? res.data.version : 1;
      if (incomingVer > this.shardVersions[shardId]) {
        this.shardVersions[shardId] = incomingVer;
      }
      if (res.data.payload && typeof res.data.payload === 'object') {
        this.applyCloudShardPayload(shardId, res.data.payload, true);
        if (shardId === 'config' && !this.dirtyLocalShards['config']) {
          this.lastSyncedConfigPayloadSig = computeConfigPayloadSignature(res.data.payload);
        }
      }
    }
  }

  public isServerlessStatic(): boolean {
    return this.isServerlessStaticHost();
  }

  private isServerlessStaticHost(): boolean {
    if (typeof window === 'undefined') return false;
    const host = window.location.hostname.toLowerCase();
    const hasCustomUrl = Boolean(localStorage.getItem('CROCE_ORO_SERVER_URL')?.trim());
    if (hasCustomUrl) return false;
    return host.endsWith('.vercel.app') || host === 'www.croceoro.org' || host === 'croceoro.org';
  }

  private recomputeConnectionStatus() {
    const pinCloudLive =
      this.pinSyncActive &&
      (this.pinSyncStorageMode === 'postgres' || this.pinSyncStorageMode === 'file');

    if (this.firestoreActive && this.wsConnected) {
      this.isConnected = true;
      this.connectionStatus = 'connected';
      this.currentTransport = 'firestore';
      this.lastError = null;
    } else if (this.firestoreActive) {
      this.isConnected = true;
      this.connectionStatus = 'connected';
      this.currentTransport = 'firestore';
      this.lastError = null;
    } else if (pinCloudLive) {
      this.isConnected = true;
      this.connectionStatus = 'connected';
      this.currentTransport = 'http';
      this.lastError = null;
    } else if (this.wsConnected) {
      this.isConnected = true;
      this.connectionStatus = 'connected';
      this.currentTransport = 'websocket';
      this.lastError = null;
    } else if (this.httpPollingOk) {
      this.isConnected = false;
      this.connectionStatus = 'polling';
      this.currentTransport = 'http';
      this.lastError = null;
    } else if (
      this.firebaseSession.ready &&
      !this.firebaseSession.isAuthorized &&
      this.isServerlessStaticHost()
    ) {
      this.isConnected = false;
      this.connectionStatus = 'auth_required';
      this.currentTransport = 'none';
    } else {
      this.isConnected = false;
      this.connectionStatus = 'disconnected';
      this.currentTransport = 'none';
    }
    this.emitConnectionChange();
  }

  private detectStandalonePublicView(): 'monitor-turni' | 'raspberry' | 'checkin' | 'link-pubblici' | 'app' {
    if (typeof window === 'undefined') return 'app';
    try {
      const params = new URLSearchParams(window.location.search);
      const view = (params.get('view') || '').trim().toLowerCase();
      const path = (window.location.pathname || '').toLowerCase();
      if (view === 'monitor-turni' || path.includes('monitor-turni')) return 'monitor-turni';
      if (view === 'raspberry' || view === 'display-raspberry' || path.includes('raspberry')) return 'raspberry';
      if (view === 'link-pubblici' || view === 'risorse-pubbliche' || path.includes('link-pubblici')) return 'link-pubblici';
      if (params.has('corso') || params.has('checkin') || view === 'checkin' || path.includes('checkin')) return 'checkin';
    } catch {}
    return 'app';
  }

  private attachPublicListenersForCurrentView() {
    const view = this.detectStandalonePublicView();
    if (view === 'monitor-turni') {
      if (!this.publicRosterUnsub) this.attachPublicRosterListener();
      if (!this.publicBoardUnsub) this.attachPublicBoardListener();
      return;
    }
    if (view === 'raspberry' || view === 'link-pubblici') {
      if (!this.publicRaspberryUnsub) this.attachPublicRaspberryListener();
      return;
    }
    if (view === 'checkin') {
      if (!this.publicRosterUnsub) this.attachPublicRosterListener();
      if (!this.publicRaspberryUnsub) this.attachPublicRaspberryListener();
      return;
    }
    if (!this.publicRosterUnsub) this.attachPublicRosterListener();
    if (!this.publicBoardUnsub) this.attachPublicBoardListener();
    if (!this.publicRaspberryUnsub) this.attachPublicRaspberryListener();
    if (!this.publicServicePhonesUnsub) this.attachPublicServicePhonesListener();
  }

  private detachRedundantPublicListenersAfterAuth() {
    const view = this.detectStandalonePublicView();
    if (!this.firebaseSession.isAuthorized) return;
    if (this.shardLoadedFromCloud['volontari'] && this.publicRosterUnsub) {
      try {
        this.publicRosterUnsub();
      } catch {}
      this.publicRosterUnsub = null;
    }
    if (this.shardLoadedFromCloud['turni'] && this.shardLoadedFromCloud['config'] && this.publicBoardUnsub) {
      try {
        this.publicBoardUnsub();
      } catch {}
      this.publicBoardUnsub = null;
    }
    if (
      view === 'app' &&
      this.shardLoadedFromCloud['bacheca'] &&
      this.shardLoadedFromCloud['timbrature'] &&
      this.shardLoadedFromCloud['config'] &&
      this.publicRaspberryUnsub
    ) {
      try {
        this.publicRaspberryUnsub();
      } catch {}
      this.publicRaspberryUnsub = null;
    }
  }

  private initFirebaseRealtime() {
    if (typeof window === 'undefined' || isDemoModeActive()) return;
    try {
      const view = this.detectStandalonePublicView();
      // Attacca solo i listener strettamente necessari per la vista corrente (zero spreco di letture Firestore su TV/Raspberry/Check-in)
      this.attachPublicListenersForCurrentView();
      if (view === 'app') {
        this.attachRadioSlotListeners();
      }

      subscribeToFirebaseAuth((session) => {
        this.firebaseSession = session;
        this.emit('firebase_auth_change', session);

        if (session.isAuthorized) {
          this.attachFirestoreShardListeners();
        } else {
          this.detachFirestoreShardListeners();
          if (session.ready && this.pinSyncInitialCheckDone && !this.hasActiveCloudWriteChannel()) {
            this.escalatePendingShardsIfNoCloudChannel();
          }
        }
        this.recomputeConnectionStatus();
        this.emitCloudSaveStatus();
      });
    } catch (err) {
      console.error('[Realtime] Errore inizializzazione Firebase:', err);
    }
  }

  private applyPublicRosterSnapshot(docData: PublicVolunteerRosterDoc | null): number {
    // Se il dispositivo è già autenticato ed ha caricato lo shard completo privato, non applicare mai il roster ridotto
    if (this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['volontari']) {
      return Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari.length : 0;
    }
    if (!docData || !Array.isArray(docData.entries) || docData.entries.length === 0) {
      return 0;
    }
    const rosterVols = convertPublicRosterEntriesToVolontari(docData.entries);
    if (rosterVols.length === 0) return 0;

    const deletedIds = normalizeDeletedIds([
      ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
      ...(Array.isArray(docData.deletedIds) ? docData.deletedIds : []),
    ]);
    const currentVols = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
    const mergedVols = mergeVolontariListsSafe(currentVols, rosterVols, deletedIds);
    this.cloudState.volontariEliminatiIds = deletedIds;
    this.cloudState.volontari = mergedVols;
    this.lastVolontariRefreshAt = Date.now();
    this.emit('VOLONTARI_UPDATED', {
      volontari: mergedVols,
      volontariEliminatiIds: deletedIds,
    });
    return rosterVols.length;
  }

  private attachPublicRosterListener() {
    if (this.publicRosterUnsub) {
      try {
        this.publicRosterUnsub();
      } catch {}
      this.publicRosterUnsub = null;
    }

    let snapshotDelivered = false;
    let detached = false;
    let rawUnsub: (() => void) | null = null;

    // Fallback HTTPS REST solo se onSnapshot non consegna entro 2.2s (es. WebChannel bloccato da iPhone Private Relay)
    const fallbackTimer = setTimeout(() => {
      if (snapshotDelivered || detached) return;
      readPublicVolunteerRosterFromServer()
        .then((res) => {
          if (detached) return;
          if (res.exists && res.data) {
            this.applyPublicRosterSnapshot(res.data);
          } else if (res.status === 'error') {
            setTimeout(() => {
              if (snapshotDelivered || detached) return;
              readPublicVolunteerRosterFromServer()
                .then((r2) => {
                  if (!detached && r2.exists && r2.data) {
                    this.applyPublicRosterSnapshot(r2.data);
                  }
                })
                .catch(() => {});
            }, 3000);
          }
        })
        .catch(() => {});
    }, 2200);

    try {
      rawUnsub = listenPublicVolunteerRosterFirestore(
        (exists, docData) => {
          snapshotDelivered = true;
          clearTimeout(fallbackTimer);
          if (exists && docData) {
            this.applyPublicRosterSnapshot(docData);
          }
        },
        () => {
          // Ignora eventuali errori transitori di rete sul roster pubblico
        }
      );
    } catch {}

    this.publicRosterUnsub = () => {
      detached = true;
      clearTimeout(fallbackTimer);
      try {
        rawUnsub?.();
      } catch {}
    };
  }

  private getExistingSediForPublicMerge(): any[] {
    if (Array.isArray(this.cloudState.sedi) && this.cloudState.sedi.length > 0) {
      return this.cloudState.sedi;
    }
    try {
      const raw = localStorage.getItem('CROCE_ORO_SEDI_COMPLETE');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return SEDI_ASSOCIATIVE_INIZIALI;
  }

  private applyPublicBoardSnapshot(docData: PublicBoardDoc | null): { turniCount: number; sediCount: number } {
    if (!docData) return { turniCount: 0, sediCount: 0 };
    let turniCount = 0;
    let sediCount = 0;

    // Se il dispositivo non è già sincronizzato sullo shard completo privato `turni`, applica i turni pubblici live
    if (
      Array.isArray(docData.turni) &&
      !(this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['turni'])
    ) {
      const turniNorm = normalizzaTurniSedi(docData.turni);
      this.cloudState.turni = turniNorm;
      turniCount = turniNorm.length;
      try {
        localStorage.setItem('CROCE_ORO_TURNI_SEDI', JSON.stringify(turniNorm));
      } catch {}
      this.emit('TURNI_UPDATED', { turni: turniNorm });
    }

    if (
      Array.isArray(docData.sedi) &&
      docData.sedi.length > 0 &&
      !(this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['config'])
    ) {
      const existingSedi = this.getExistingSediForPublicMerge();
      const sediNorm = mergeSediPubblicheConEsistenti(docData.sedi, existingSedi);
      this.cloudState.sedi = sediNorm;
      sediCount = sediNorm.length;
      try {
        localStorage.setItem('CROCE_ORO_SEDI_COMPLETE', JSON.stringify(sediNorm));
      } catch {}
      this.emit('SEDI_UPDATED', { sedi: sediNorm });
    }

    return { turniCount, sediCount };
  }

  private attachPublicBoardListener() {
    if (this.publicBoardUnsub) {
      try {
        this.publicBoardUnsub();
      } catch {}
      this.publicBoardUnsub = null;
    }

    let snapshotDelivered = false;
    let detached = false;
    let rawUnsub: (() => void) | null = null;

    // Fallback HTTPS REST solo se onSnapshot non consegna entro 2.2s (dimezza le letture all'avvio)
    const fallbackTimer = setTimeout(() => {
      if (snapshotDelivered || detached) return;
      readPublicBoardFromServer()
        .then((res) => {
          if (detached) return;
          if (res.exists && res.data) {
            this.applyPublicBoardSnapshot(res.data);
          } else if (res.status === 'error') {
            setTimeout(() => {
              if (snapshotDelivered || detached) return;
              readPublicBoardFromServer()
                .then((r2) => {
                  if (!detached && r2.exists && r2.data) {
                    this.applyPublicBoardSnapshot(r2.data);
                  }
                })
                .catch(() => {});
            }, 3000);
          }
        })
        .catch(() => {});
    }, 2200);

    try {
      rawUnsub = listenPublicBoardFirestore(
        (exists, docData) => {
          snapshotDelivered = true;
          clearTimeout(fallbackTimer);
          this.lastPublicBoardRefreshAt = Date.now();
          if (exists && docData) {
            this.applyPublicBoardSnapshot(docData);
          }
        },
        () => {
          // Ignora eventuali errori transitori di rete sul tabellone pubblico
        }
      );
    } catch {}

    this.publicBoardUnsub = () => {
      detached = true;
      clearTimeout(fallbackTimer);
      try {
        rawUnsub?.();
      } catch {}
    };
  }

  public async refreshPublicBoard(force = false): Promise<{ ok: boolean; turniCount: number; sediCount: number }> {
    try {
      const now = Date.now();
      const hasLiveTurni = Array.isArray(this.cloudState.turni) && this.cloudState.turni.length > 0;
      const hasLiveSedi = Array.isArray(this.cloudState.sedi) && this.cloudState.sedi.length > 0;
      const liveListenerActive = Boolean(this.publicBoardUnsub || (this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['turni']));

      // Se il listener real-time Firestore è già attivo e i dati sono recenti (< 15 min), evita letture ridondanti dal server
      if (!force && liveListenerActive && (hasLiveTurni || hasLiveSedi) && now - this.lastPublicBoardRefreshAt < 900_000) {
        return {
          ok: true,
          turniCount: Array.isArray(this.cloudState.turni) ? this.cloudState.turni.length : 0,
          sediCount: Array.isArray(this.cloudState.sedi) ? this.cloudState.sedi.length : 0,
        };
      }

      this.lastPublicBoardRefreshAt = now;

      if (this.firebaseSession.isAuthorized) {
        await Promise.all([
          this.refreshShardFromServer('turni').catch(() => {}),
          this.refreshShardFromServer('config').catch(() => {}),
        ]);
        const t = Array.isArray(this.cloudState.turni) ? this.cloudState.turni : [];
        const s = Array.isArray(this.cloudState.sedi) ? this.cloudState.sedi : [];
        // Non esegue scritture di eco su public_board durante una semplice lettura refreshPublicBoard (risparmia quota scritture)
        return { ok: true, turniCount: t.length, sediCount: s.length };
      }

      const res = await readPublicBoardFromServer();
      if (!res.exists || !res.data) {
        return { ok: false, turniCount: 0, sediCount: 0 };
      }
      const counts = this.applyPublicBoardSnapshot(res.data);
      return { ok: true, ...counts };
    } catch {
      return { ok: false, turniCount: 0, sediCount: 0 };
    }
  }

  private parseBachecaPostTimestampMs(post: any): number {
    if (typeof post?.updatedAt === 'number' && Number.isFinite(post.updatedAt) && post.updatedAt > 0) {
      return post.updatedAt;
    }
    const rawDate = String(post?.dataPubblicazione || '').trim();
    const rawTime = String(post?.oraPubblicazione || '00:00').trim();
    if (rawDate) {
      let isoDate = '';
      const isoMatch = rawDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      const itMatch = rawDate.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (isoMatch) {
        isoDate = `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
      } else if (itMatch) {
        isoDate = `${itMatch[3]}-${itMatch[2].padStart(2, '0')}-${itMatch[1].padStart(2, '0')}`;
      }
      if (isoDate) {
        const cleanTime = /^\d{1,2}:\d{2}(:\d{2})?$/.test(rawTime)
          ? (rawTime.length === 5 ? `${rawTime}:00` : rawTime)
          : '00:00:00';
        const parsed = new Date(`${isoDate}T${cleanTime}`).getTime();
        if (!Number.isNaN(parsed) && parsed > 0) return parsed;
      }
    }
    return Date.now();
  }

  private applyPublicRaspberrySnapshot(docData: PublicRaspberryBoardDoc | null): {
    sediCount: number;
    bachecaCount: number;
    timbratureCount: number;
  } {
    if (!docData) return { sediCount: 0, bachecaCount: 0, timbratureCount: 0 };
    const sediRaw = Array.isArray(docData.sedi) ? docData.sedi : [];
    const bachecaRaw = Array.isArray(docData.bacheca) ? docData.bacheca : [];
    const timbratureRaw = Array.isArray(docData.timbrature) ? docData.timbrature : [];
    const cfgRaw = docData.config && typeof docData.config === 'object' ? docData.config : null;

    const hasGoogleAuthOrPending = this.firebaseSession.isAuthorized || isFirebaseCurrentUserSignedIn();
    const hasPrivateConfig = this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['config'];
    const hasPrivateBacheca = (this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['bacheca']) || hasGoogleAuthOrPending;
    const hasPrivateTimbrature = this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['timbrature'];

    const existingSedi = this.getExistingSediForPublicMerge();
    const sediNorm = sediRaw.length > 0 ? mergeSediPubblicheConEsistenti(sediRaw, existingSedi) : [];
    const bachecaNorm = bachecaRaw.length > 0 ? normalizzaComunicazioniBacheca(bachecaRaw) : [];

    if (!hasPrivateConfig && sediNorm.length > 0) {
      this.cloudState.sedi = sediNorm;
      try {
        localStorage.setItem('CROCE_ORO_SEDI_COMPLETE', JSON.stringify(sediNorm));
      } catch {}
      this.emit('SEDI_UPDATED', { sedi: sediNorm });
    }

    if (!hasPrivateBacheca) {
      const nowMs = Date.now();
      const prevList: any[] = Array.isArray(this.cloudState.bacheca) ? this.cloudState.bacheca : [];
      const prevById = new Map<string, any>();
      for (const p of prevList) {
        if (p?.id) prevById.set(String(p.id), p);
      }
      const mergeLocalInteractionsOnPost = (remotePost: any) => {
        const localPost = prevById.get(String(remotePost.id));
        if (!localPost) return remotePost;
        let nextPost = remotePost;

        // 1. Preserva prese visione locali non ancora riconciliate sul server
        const localPrese: any[] = Array.isArray(localPost?.preseVisione) ? localPost.preseVisione : [];
        const remotePrese: any[] = Array.isArray(remotePost?.preseVisione) ? remotePost.preseVisione : [];
        if (localPrese.length > 0) {
          const mergedPrese = [...remotePrese];
          for (const lp of localPrese) {
            const exists = mergedPrese.some(
              (rp: any) =>
                (lp?.volontarioId && rp?.volontarioId && String(lp.volontarioId) === String(rp.volontarioId)) ||
                (lp?.volontarioNome &&
                  rp?.volontarioNome &&
                  String(lp.volontarioNome).trim().toLowerCase() === String(rp.volontarioNome).trim().toLowerCase())
            );
            if (!exists) mergedPrese.push(lp);
          }
          if (mergedPrese.length > remotePrese.length) {
            nextPost = { ...nextPost, preseVisione: mergedPrese };
          }
        }

        // 2. Preserva commenti locali recenti (ultimi 5 minuti) in attesa di riconciliazione Centrale
        const localCommenti: any[] = Array.isArray(localPost?.commenti) ? localPost.commenti : [];
        const remoteCommenti: any[] = Array.isArray(remotePost?.commenti) ? remotePost.commenti : [];
        if (localCommenti.length > 0) {
          const remoteCommIds = new Set(remoteCommenti.map((c: any) => String(c?.id || '')));
          const mergedCommenti = [...remoteCommenti];
          for (const lc of localCommenti) {
            if (!lc?.id || remoteCommIds.has(String(lc.id))) continue;
            const lcTs = Number(lc.timestamp || 0);
            if (lcTs > 0 && nowMs - lcTs < 300_000) {
              mergedCommenti.push(lc);
            }
          }
          if (mergedCommenti.length > remoteCommenti.length) {
            mergedCommenti.sort((a: any, b: any) => Number(a?.timestamp || 0) - Number(b?.timestamp || 0));
            nextPost = { ...nextPost, commenti: mergedCommenti };
          }
        }

        return nextPost;
      };

      const isDefinitivelyUnauthenticated = this.firebaseSession.ready && !this.firebaseSession.isAuthorized && !isFirebaseCurrentUserSignedIn();
      let syncedBacheca: any[];
      if (isDefinitivelyUnauthenticated) {
        syncedBacheca = bachecaNorm.map(mergeLocalInteractionsOnPost);
        const remoteIds = new Set(syncedBacheca.map((p: any) => String(p.id)));
        // Preserva eventuali post appena ricevuti via notifica Push (ultimi 120s) finché lo snapshot pubblico non li riflette
        for (const lp of prevList) {
          if (lp?.id && !remoteIds.has(String(lp.id)) && typeof lp._fromPushPreviewAt === 'number' && nowMs - lp._fromPushPreviewAt < 120_000) {
            syncedBacheca.unshift(lp);
          }
        }
      } else {
        // Durante il boot prima che Firebase Auth sia risolto: merge non distruttivo (non cancella mai post locali)
        syncedBacheca = mergeComunicazioniBachecaSafe(prevList, bachecaNorm, this.cloudState.bachecaEliminatiIds);
      }

      this.cloudState.bacheca = syncedBacheca;
      try {
        localStorage.setItem('CROCE_ORO_BACHECA_COMUNICAZIONI', JSON.stringify(syncedBacheca));
      } catch {}

      // Sintetizza notifiche in-app per tutti i post attivi degli ultimi 14 giorni
      // (deduplicate automaticamente per accountId + postId in App.tsx)
      const quattordiciGiorniMs = 14 * 24 * 60 * 60 * 1000;
      const synthNotifs: NotificaBachecaRecord[] = syncedBacheca
        .filter((c: any) => c && c.attiva !== false && c.id && c.titolo)
        .map((c: any) => {
          const ts = this.parseBachecaPostTimestampMs(c);
          return {
            id: `bacheca-post-${c.id}`,
            tipo: 'nuovo_post' as const,
            postId: String(c.id),
            postTitolo: String(c.titolo),
            autoreCommento: String(c.autore || 'Direzione'),
            sezioneTargetId: String(c.sezioneTargetId || 'tutte'),
            sezioneTargetNome: String(c.sezioneTargetNome || 'Tutte le Sezioni'),
            priorita: String(c.priorita || 'Ordinaria'),
            soloInApp: true,
            createdAt: ts,
            messaggio: `Nuovo post in bacheca: "${c.titolo}" [${c.priorita || 'Ordinaria'}] — ${c.sezioneTargetNome || 'Tutte le Sezioni'}`,
          };
        })
        .filter((n) => nowMs - n.createdAt <= quattordiciGiorniMs);

      if (synthNotifs.length > 0) {
        this.cloudState.notificheBachecaRecenti = mergeNotificheBachecaRecenti(
          this.cloudState.notificheBachecaRecenti,
          synthNotifs
        );
      }

      this.emit('BACHECA_UPDATED', {
        bacheca: syncedBacheca,
        notificheBachecaRecenti: synthNotifs,
        isPublicBoardSnapshot: isDefinitivelyUnauthenticated,
      });
    }

    if (!hasPrivateTimbrature && timbratureRaw.length > 0) {
      const { lista: timbPulite } = filtraTimbratureProvaRimosse(timbratureRaw);
      this.emit('TIMBRATURE_UPDATED', { timbrature: timbPulite });
    }

    if (cfgRaw && Array.isArray((cfgRaw as any).linkPubblici)) {
      const linkPubblici = normalizzaListaLinkPubbliciZeroPii((cfgRaw as any).linkPubblici);
      this.cloudState.linkPubblici = linkPubblici;
      this.emit('LINK_PUBBLICI_UPDATED', { linkPubblici });
    }

    if (!hasPrivateConfig && cfgRaw && Object.keys(cfgRaw).length > 0) {
      const savedCfg = saveRaspberryDisplayConfigLocal(cfgRaw as any);
      this.emit('RASPBERRY_CONFIG_UPDATED', { config: savedCfg });
    }

    this.emit('RASPBERRY_BOARD_UPDATED', {
      sedi: sediNorm,
      bacheca: bachecaNorm,
      timbrature: timbratureRaw,
      config: cfgRaw ? saveRaspberryDisplayConfigLocal(cfgRaw as any) : null,
    });

    return {
      sediCount: sediRaw.length,
      bachecaCount: bachecaRaw.length,
      timbratureCount: timbratureRaw.length,
    };
  }

  public attachPublicRaspberryListener() {
    if (this.publicRaspberryUnsub) {
      try {
        this.publicRaspberryUnsub();
      } catch {}
      this.publicRaspberryUnsub = null;
    }

    let snapshotDelivered = false;
    let detached = false;
    let rawUnsub: (() => void) | null = null;

    const fallbackTimer = setTimeout(() => {
      if (snapshotDelivered || detached) return;
      readPublicRaspberryBoardFromServer()
        .then((res) => {
          if (!detached && res.exists && res.data) {
            this.applyPublicRaspberrySnapshot(res.data);
          }
        })
        .catch(() => {});
    }, 2200);

    try {
      rawUnsub = listenPublicRaspberryBoardFirestore(
        (exists, docData) => {
          snapshotDelivered = true;
          clearTimeout(fallbackTimer);
          this.lastPublicRaspberryRefreshAt = Date.now();
          if (exists && docData) {
            this.applyPublicRaspberrySnapshot(docData);
          }
        },
        () => {}
      );
    } catch {}

    this.publicRaspberryUnsub = () => {
      detached = true;
      clearTimeout(fallbackTimer);
      try {
        rawUnsub?.();
      } catch {}
    };
  }

  public detachPublicRaspberryListener() {
    if (this.publicRaspberryUnsub) {
      try {
        this.publicRaspberryUnsub();
      } catch {}
      this.publicRaspberryUnsub = null;
    }
  }

  public attachPublicServicePhonesListener() {
    if (this.publicServicePhonesUnsub) {
      try {
        this.publicServicePhonesUnsub();
      } catch {}
      this.publicServicePhonesUnsub = null;
    }

    const applyPhones = (phones: TelefonoServizioProfile[]) => {
      if (!Array.isArray(phones)) return;
      const clean = normalizzaListaTelefoniServizio(phones);
      if (clean.length === 0 && getTelefoniServizio().length > 0 && this.firebaseSession.isAuthorized) {
        return;
      }
      const maxTs = clean.reduce((acc, p) => Math.max(acc, p.updatedAt || 0), Date.now());
      this.cloudState.telefoniServizio = clean;
      this.cloudState.telefoniServizioUpdatedAt = maxTs;
      salvaTelefoniServizio(clean, maxTs, { dispatchEvent: true });
      this.emit('TELEFONI_SERVIZIO_UPDATED', { telefoni: clean, updatedAt: maxTs });
    };

    let snapshotDelivered = false;
    let detached = false;
    let rawUnsub: (() => void) | null = null;

    const fallbackTimer = setTimeout(() => {
      if (snapshotDelivered || detached) return;
      readPublicServicePhoneDirectoryFromServer()
        .then((res) => {
          if (!detached && res.exists) {
            applyPhones(res.phones);
          }
        })
        .catch(() => {});
    }, 2200);

    try {
      rawUnsub = listenPublicServicePhoneDirectoryFirestore(
        (phones) => {
          snapshotDelivered = true;
          clearTimeout(fallbackTimer);
          applyPhones(phones);
        },
        () => {}
      );
    } catch {}

    this.publicServicePhonesUnsub = () => {
      detached = true;
      clearTimeout(fallbackTimer);
      try {
        rawUnsub?.();
      } catch {}
    };
  }

  public attachServicePhoneDeviceListener(phoneId: string) {
    const cleanId = String(phoneId || '').trim();
    if (!isTelefonoServizioId(cleanId)) return;
    if (this.activeServicePhoneListenId === cleanId && this.activeServicePhoneDeviceUnsub) {
      return;
    }
    this.detachServicePhoneDeviceListener();
    this.activeServicePhoneListenId = cleanId;
    try {
      this.activeServicePhoneDeviceUnsub = listenServicePhoneDeviceFirestore(
        cleanId,
        (exists, record) => {
          this.emit('SERVICE_PHONE_DEVICE_SNAPSHOT', { phoneId: cleanId, exists, record });
        },
        () => {}
      );
    } catch {}
  }

  public detachServicePhoneDeviceListener() {
    this.activeServicePhoneListenId = null;
    if (this.activeServicePhoneDeviceUnsub) {
      try {
        this.activeServicePhoneDeviceUnsub();
      } catch {}
      this.activeServicePhoneDeviceUnsub = null;
    }
  }

  public publishRaspberryBoardNow(
    overrides?: {
      sedi?: any[];
      bacheca?: any[];
      timbrature?: any[];
      config?: Record<string, any>;
    },
    force = false
  ): Promise<boolean> {
    const readArrLS = (key: string): any[] => {
      try {
        const raw = localStorage.getItem(key);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    };

    const sedi =
      overrides?.sedi ??
      (Array.isArray(this.cloudState.sedi) && this.cloudState.sedi.length > 0
        ? this.cloudState.sedi
        : readArrLS('CROCE_ORO_SEDI_COMPLETE'));

    const bacheca =
      overrides?.bacheca ??
      (Array.isArray(this.cloudState.bacheca) && this.cloudState.bacheca.length > 0
        ? this.cloudState.bacheca
        : readArrLS('CROCE_ORO_BACHECA_COMUNICAZIONI'));

    const timbrature =
      overrides?.timbrature ??
      (Array.isArray(this.cloudState.timbrature) && this.cloudState.timbrature.length > 0
        ? this.cloudState.timbrature
        : readArrLS('CROCE_ORO_TIMBRATURE'));

    const baseConfig =
      overrides?.config ??
      (this.cloudState.raspberryDisplayConfig && typeof this.cloudState.raspberryDisplayConfig === 'object'
        ? this.cloudState.raspberryDisplayConfig
        : loadRaspberryDisplayConfig());

    // Specchia ESCLUSIVAMENTE i link pubblici attivi Zero-PII (mai link direttivo/volontari)
    const linkRisorseSorgente = Array.isArray(this.cloudState.linkRisorse)
      ? this.cloudState.linkRisorse
      : getLinkRisorse();
    const config = {
      ...baseConfig,
      linkPubblici: estraiLinkPubbliciZeroPii(linkRisorseSorgente),
    };

    return syncPublicRaspberryBoardFirestore(sedi, bacheca, timbrature, config, force).catch(() => false);
  }

  public async refreshPublicRaspberryBoard(force = false): Promise<{
    ok: boolean;
    sediCount: number;
    bachecaCount: number;
    timbratureCount: number;
  }> {
    try {
      const now = Date.now();
      const liveListenerActive = Boolean(
        this.publicRaspberryUnsub || (this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['bacheca'])
      );
      if (!force && liveListenerActive && now - this.lastPublicRaspberryRefreshAt < 600_000) {
        return {
          ok: true,
          sediCount: Array.isArray(this.cloudState.sedi) ? this.cloudState.sedi.length : 0,
          bachecaCount: Array.isArray(this.cloudState.bacheca) ? this.cloudState.bacheca.length : 0,
          timbratureCount: Array.isArray(this.cloudState.timbrature) ? this.cloudState.timbrature.length : 0,
        };
      }

      this.lastPublicRaspberryRefreshAt = now;

      if (this.firebaseSession.isAuthorized) {
        await Promise.all([
          this.refreshShardFromServer('bacheca').catch(() => {}),
          this.refreshShardFromServer('timbrature').catch(() => {}),
          this.refreshShardFromServer('config').catch(() => {}),
        ]);
        this.publishRaspberryBoardNow();
        return {
          ok: true,
          sediCount: Array.isArray(this.cloudState.sedi) ? this.cloudState.sedi.length : 0,
          bachecaCount: Array.isArray(this.cloudState.bacheca) ? this.cloudState.bacheca.length : 0,
          timbratureCount: Array.isArray(this.cloudState.timbrature) ? this.cloudState.timbrature.length : 0,
        };
      }

      const res = await readPublicRaspberryBoardFromServer();
      if (!res.exists || !res.data) {
        return { ok: false, sediCount: 0, bachecaCount: 0, timbratureCount: 0 };
      }
      const counts = this.applyPublicRaspberrySnapshot(res.data);
      return { ok: true, ...counts };
    } catch {
      return { ok: false, sediCount: 0, bachecaCount: 0, timbratureCount: 0 };
    }
  }

  public async refreshPublicVolunteerRoster(): Promise<{
    ok: boolean;
    count: number;
    fromFullCloud?: boolean;
    status?: 'ok' | 'not_found' | 'error';
  }> {
    try {
      if (this.firebaseSession.isAuthorized) {
        await this.refreshShardFromServer('volontari');
        const list = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
        const deleted = Array.isArray(this.cloudState.volontariEliminatiIds)
          ? this.cloudState.volontariEliminatiIds
          : [];
        if (list.length > 0) {
          syncPublicVolunteerRosterFirestore(list, deleted).catch(() => {});
        }
        return { ok: true, count: list.length, fromFullCloud: true, status: 'ok' };
      }

      const res = await readPublicVolunteerRosterFromServer();
      if (!res.exists || !res.data) {
        return {
          ok: false,
          count: 0,
          fromFullCloud: false,
          status: res.status || 'not_found',
        };
      }
      const count = this.applyPublicRosterSnapshot(res.data);
      return {
        ok: count > 0,
        count,
        fromFullCloud: false,
        status: count > 0 ? 'ok' : 'not_found',
      };
    } catch {
      return { ok: false, count: 0, fromFullCloud: false, status: 'error' };
    }
  }

  public async checkPublicRosterStatus(): Promise<{
    exists: boolean;
    count: number;
    version?: number;
    status?: 'ok' | 'not_found' | 'error';
  }> {
    try {
      const res = await readPublicVolunteerRosterFromServer();
      if (!res.exists || !res.data) {
        return {
          exists: false,
          count: 0,
          status: res.status || 'not_found',
        };
      }
      const count = Array.isArray(res.data.entries) ? res.data.entries.length : 0;
      return {
        exists: true,
        count,
        version: typeof res.data.version === 'number' ? res.data.version : undefined,
        status: 'ok',
      };
    } catch {
      return { exists: false, count: 0, status: 'error' };
    }
  }

  public async publishPublicVolunteerRosterForAdmin(
    volontariOverride?: any[],
    deletedOverride?: string[]
  ): Promise<{ ok: boolean; count: number; error?: string }> {
    if (!this.firebaseSession.isAuthorized) {
      return {
        ok: false,
        count: 0,
        error: 'Accesso Google Admin/Operatore non attivo su questo dispositivo.',
      };
    }
    const deletedIds = normalizeDeletedIds([
      ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
      ...(Array.isArray(deletedOverride) ? deletedOverride : []),
    ]);
    const cloudList = Array.isArray(this.cloudState.volontari)
      ? this.cloudState.volontari.filter((v) => !v?.isPublicRosterOnly)
      : [];
    const overrideList = Array.isArray(volontariOverride)
      ? volontariOverride.filter((v) => !v?.isPublicRosterOnly)
      : [];

    let targetList: any[] = [];
    if (cloudList.length > 0 && overrideList.length > 0) {
      targetList = mergeVolontariListsSafe(cloudList, overrideList, deletedIds);
    } else if (cloudList.length > 0) {
      targetList = cloudList;
    } else {
      targetList = overrideList;
    }

    if (targetList.length === 0) {
      return { ok: false, count: 0, error: 'Nessun volontario disponibile da pubblicare.' };
    }

    return publishPublicVolunteerRosterNow(targetList, deletedIds);
  }

  private detachFirestoreShardListeners() {
    this.shardUnsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {}
    });
    this.shardUnsubscribers = [];
    if (this.pinResetProfileUnsub) {
      try {
        this.pinResetProfileUnsub();
      } catch {}
      this.pinResetProfileUnsub = null;
    }
    if (this.shiftSignupsUnsub) {
      try {
        this.shiftSignupsUnsub();
      } catch {}
      this.shiftSignupsUnsub = null;
    }
    if (this.volunteerActivityUnsub) {
      try {
        this.volunteerActivityUnsub();
      } catch {}
      this.volunteerActivityUnsub = null;
    }
    if (this.bachecaAcksUnsub) {
      try {
        this.bachecaAcksUnsub();
      } catch {}
      this.bachecaAcksUnsub = null;
    }
    if (this.bachecaInteractionsUnsub) {
      try {
        this.bachecaInteractionsUnsub();
      } catch {}
      this.bachecaInteractionsUnsub = null;
    }
    if (this.volunteerOpsUnsub) {
      try {
        this.volunteerOpsUnsub();
      } catch {}
      this.volunteerOpsUnsub = null;
    }
    if (this.raspberryNfcUnsub) {
      try {
        this.raspberryNfcUnsub();
      } catch {}
      this.raspberryNfcUnsub = null;
    }
    if (this.allServicePhonesUnsub) {
      try {
        this.allServicePhonesUnsub();
      } catch {}
      this.allServicePhonesUnsub = null;
    }
    // Ripristina i listener pubblici della vista corrente se l'operatore si è scollegato da Google Auth
    if (!this.firebaseSession.isAuthorized) {
      this.attachPublicListenersForCurrentView();
    }
    // Mantiene attivi i listener radio di controllo (2 doc) solo nella vista app principale
    if (this.detectStandalonePublicView() === 'app' && this.radioSlotUnsubscribers.length === 0) {
      this.attachRadioSlotListeners();
    }
    this.firestoreActive = false;
    this.cloudShardsReadyEmitted = false;
    this.pendingInitialWrites.clear();
    ALL_SHARD_IDS.forEach((id) => {
      this.shardLoadedFromCloud[id] = false;
    });
  }

  private detachRadioAudioRingListeners() {
    if (this.radioAudioRingDetachTimer) {
      clearTimeout(this.radioAudioRingDetachTimer);
      this.radioAudioRingDetachTimer = null;
    }
    this.radioAudioRingUnsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {}
    });
    this.radioAudioRingUnsubscribers = [];
  }

  private detachRadioSlotListeners() {
    this.detachRadioAudioRingListeners();
    this.radioSlotUnsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {}
    });
    this.radioSlotUnsubscribers = [];
    this.radioSlotExists = {};
  }

  private isAnyRadioChannelActive(): boolean {
    if (this.activeRadioTxId) return true;
    if (this.cloudState.radioPtt?.enabled || this.cloudState.radioPttEnabled) return true;
    if (this.cloudState.radioEmergency?.active) return true;
    const groups: any[] = Array.isArray(this.cloudState.radioGroups) ? this.cloudState.radioGroups : [];
    return groups.some((g) => Boolean(g?.enabled));
  }

  private syncRadioAudioRingSubscription(forceAttach = false) {
    if (this.detectStandalonePublicView() !== 'app') return;
    if (forceAttach || this.isAnyRadioChannelActive()) {
      if (this.radioAudioRingDetachTimer) {
        clearTimeout(this.radioAudioRingDetachTimer);
        this.radioAudioRingDetachTimer = null;
      }
      if (this.radioAudioRingUnsubscribers.length === 0) {
        this.attachRadioAudioRingListeners();
      }
    } else if (this.radioAudioRingUnsubscribers.length > 0 && !this.radioAudioRingDetachTimer) {
      // Finestra di grazia compatta (15s) dopo la chiusura dei canali radio per staccare prima i 4 listener audio e risparmiare quota letture
      this.radioAudioRingDetachTimer = setTimeout(() => {
        this.radioAudioRingDetachTimer = null;
        if (!this.isAnyRadioChannelActive()) {
          this.detachRadioAudioRingListeners();
        }
      }, 15_000);
    }
  }

  private sanitizeRadioGroupsForLiveState(groups: any[]): any[] {
    if (!Array.isArray(groups)) return [];
    return groups.slice(0, 40).map((g: any) => ({
      id: String(g?.id || ''),
      name: String(g?.name || '').slice(0, 80),
      enabled: Boolean(g?.enabled),
      memberIds: Array.isArray(g?.memberIds) ? g.memberIds.map(String).slice(0, 120) : [],
      createdBy: g?.createdBy ? String(g.createdBy).slice(0, 80) : undefined,
      createdAt: Number(g?.createdAt || 0) || undefined,
      toggledBy: g?.toggledBy ? String(g.toggledBy).slice(0, 80) : undefined,
      toggledAt: Number(g?.toggledAt || 0) || undefined,
      activeSpeaker: g?.activeSpeaker || null,
    }));
  }

  private mergeRadioNotificheById(existing: any[], incoming: any[]): any[] {
    const map = new Map<string, any>();
    const order: string[] = [];
    const add = (item: any) => {
      if (!item || typeof item !== 'object') return;
      const id = String(item.id || '');
      if (!id) return;
      if (!map.has(id)) {
        order.push(id);
      }
      const prev = map.get(id);
      map.set(id, prev ? { ...prev, ...item, audioDataUrl: item.audioDataUrl || prev.audioDataUrl } : item);
    };
    (Array.isArray(existing) ? existing : []).forEach(add);
    (Array.isArray(incoming) ? incoming : []).forEach(add);
    return order.map((id) => map.get(id)).filter(Boolean).slice(-60);
  }

  private attachRadioSlotListeners() {
    this.detachRadioSlotListeners();

    // 1. Listener ultra-rapido per stato PTT/Emergenza/Gruppi/Squillo (<150ms, funziona per Operatori, Volontari PIN e Telefoni di Servizio)
    let liveStateLoaded = false;
    const unsubLive = listenRadioSlotDoc(
      'live_state',
      (exists, docData, fromLocalPendingWrite) => {
        const isFirst = !liveStateLoaded;
        liveStateLoaded = true;
        this.radioSlotExists['live_state'] = exists;
        if (!exists || !docData || fromLocalPendingWrite) return;
        const p = docData.payload && typeof docData.payload === 'object' ? docData.payload : null;
        if (!p) return;

        const isRemoteLive = !isFirst && !fromLocalPendingWrite;
        const prevActiveSpeaker = this.cloudState.radioPtt?.activeSpeaker || null;
        const prevEmergency = this.cloudState.radioEmergency || null;
        const prevPttEnabled = Boolean(this.cloudState.radioPtt?.enabled ?? this.cloudState.radioPttEnabled);
        const prevToggledAt = Number(this.cloudState.radioPtt?.toggledAt || this.cloudState.radioPttToggledAt || 0);
        const prevGroups: any[] = Array.isArray(this.cloudState.radioGroups) ? this.cloudState.radioGroups : [];
        const prevGroupSpeakers =
          this.cloudState.radioGroupSpeakers && typeof this.cloudState.radioGroupSpeakers === 'object'
            ? { ...this.cloudState.radioGroupSpeakers }
            : {};

        // 1a. Stato Radio Generale (PTT Live) + Active Speaker
        if ('radioPttEnabled' in p || 'radioPttActiveSpeaker' in p) {
          const incomingToggledAt = Number(p.radioPttToggledAt || 0);
          const isStaleToggle = !isFirst && incomingToggledAt > 0 && prevToggledAt > 0 && incomingToggledAt < prevToggledAt;
          const nextEnabled = isStaleToggle
            ? prevPttEnabled
            : ('radioPttEnabled' in p ? Boolean(p.radioPttEnabled) : prevPttEnabled);
          const rawSpk = 'radioPttActiveSpeaker' in p ? p.radioPttActiveSpeaker : prevActiveSpeaker;
          const spkTs = Number(rawSpk?.lastChunkAt || rawSpk?.startedAt || docData.sentAtMs || 0);
          const isFresh = rawSpk && typeof rawSpk === 'object' && (!spkTs || Date.now() - spkTs < 30000);
          const nextSpk = isFresh ? rawSpk : null;
          this.cloudState.radioPtt = {
            ...(this.cloudState.radioPtt || { enabled: false, activeSpeaker: null }),
            enabled: nextEnabled,
            toggledBy: isStaleToggle
              ? this.cloudState.radioPtt?.toggledBy
              : (p.radioPttToggledBy ?? this.cloudState.radioPtt?.toggledBy),
            toggledAt: isStaleToggle
              ? prevToggledAt
              : (incomingToggledAt || this.cloudState.radioPtt?.toggledAt),
            codecMode: 'adpcm-24k',
            activeSpeaker: (nextEnabled || nextSpk?.isEmergency) ? nextSpk : null,
          };
          this.cloudState.radioPttEnabled = nextEnabled;
          this.cloudState.radioPttToggledAt = this.cloudState.radioPtt.toggledAt;

          // Emette SEMPRE sia su primo caricamento (isInitialSync: true) sia su variazioni live
          if (isFirst || nextEnabled !== prevPttEnabled) {
            this.emit('RADIO_PTT_STATE', {
              radioPtt: this.cloudState.radioPtt,
              isInitialSync: isFirst,
            });
          }
          if (
            (isFirst && this.cloudState.radioPtt.activeSpeaker) ||
            (isRemoteLive && (prevActiveSpeaker?.speakerId || null) !== (this.cloudState.radioPtt.activeSpeaker?.speakerId || null))
          ) {
            this.emit('PTT_SPEAKER_CHANGED', {
              channelId: this.cloudState.radioPtt.activeSpeaker?.channelId || prevActiveSpeaker?.channelId || 'general',
              radioPtt: this.cloudState.radioPtt,
              isInitialSync: isFirst,
            });
          }
        }

        // 1b. Gruppi Radio (sincronizzati anche per Volontari PIN-only e Telefoni di Servizio senza accesso a sync_shards/config)
        if (Array.isArray(p.radioGroups)) {
          const incomingGroupsUpdatedAt = Number(p.radioGroupsUpdatedAt || docData.sentAtMs || 0);
          const isStaleGroups =
            !isFirst &&
            incomingGroupsUpdatedAt > 0 &&
            this.lastRadioGroupsUpdatedAt > 0 &&
            incomingGroupsUpdatedAt < this.lastRadioGroupsUpdatedAt;
          if (!isStaleGroups) {
            if (incomingGroupsUpdatedAt > this.lastRadioGroupsUpdatedAt) {
              this.lastRadioGroupsUpdatedAt = incomingGroupsUpdatedAt;
            }
            const prevMap = new Map<string, any>(prevGroups.map((g: any) => [String(g?.id || ''), g]));
            const incomingGroups = p.radioGroups.map((g: any) => {
              const gid = String(g?.id || '');
              const liveSpk = p.radioGroupSpeakers && typeof p.radioGroupSpeakers === 'object' ? p.radioGroupSpeakers[gid] : undefined;
              const rawSpk = liveSpk !== undefined ? liveSpk : g?.activeSpeaker;
              const ts = Number(rawSpk?.lastChunkAt || rawSpk?.startedAt || docData.sentAtMs || 0);
              const freshSpk = rawSpk && typeof rawSpk === 'object' && (!ts || Date.now() - ts < 30000) ? rawSpk : null;
              return {
                ...g,
                id: gid,
                enabled: Boolean(g?.enabled),
                memberIds: Array.isArray(g?.memberIds) ? g.memberIds.map(String) : [],
                activeSpeaker: Boolean(g?.enabled) ? freshSpk : null,
              };
            });
            let toggledGroupId: string | undefined;
            let toggledEnabled: boolean | undefined;
            let toggledBy: string | undefined;
            if (isRemoteLive) {
              for (const g of incomingGroups) {
                const prevG = prevMap.get(g.id);
                if (prevG && Boolean(prevG.enabled) !== Boolean(g.enabled)) {
                  toggledGroupId = g.id;
                  toggledEnabled = Boolean(g.enabled);
                  toggledBy = g.toggledBy;
                  break;
                }
              }
            }
            const prevSig = JSON.stringify(prevGroups.map((g: any) => [g.id, g.name, Boolean(g.enabled), g.memberIds]));
            const nextSig = JSON.stringify(incomingGroups.map((g: any) => [g.id, g.name, Boolean(g.enabled), g.memberIds]));
            this.cloudState.radioGroups = incomingGroups;
            if (isFirst || prevSig !== nextSig || toggledGroupId !== undefined) {
              this.emit('RADIO_GROUPS_UPDATED', {
                radioGroups: incomingGroups,
                isInitialSync: isFirst,
                ...(toggledGroupId !== undefined ? { toggledGroupId, toggledEnabled, toggledBy } : {}),
              });
            }
          }
        }

        // 1c. Speaker attivi nei singoli Gruppi
        if (p.radioGroupSpeakers && typeof p.radioGroupSpeakers === 'object') {
          this.cloudState.radioGroupSpeakers = { ...p.radioGroupSpeakers };
          const currentGroups: any[] = Array.isArray(this.cloudState.radioGroups) ? this.cloudState.radioGroups : [];
          const allGroupIds = new Set<string>([
            ...Object.keys(prevGroupSpeakers),
            ...Object.keys(p.radioGroupSpeakers),
          ]);
          allGroupIds.forEach((gid) => {
            const prevSpk = prevGroupSpeakers[gid] || null;
            const rawNext = p.radioGroupSpeakers[gid] || null;
            const ts = Number(rawNext?.lastChunkAt || rawNext?.startedAt || docData.sentAtMs || 0);
            const nextSpk = rawNext && typeof rawNext === 'object' && (!ts || Date.now() - ts < 30000) ? rawNext : null;
            if ((isFirst && nextSpk) || (isRemoteLive && (prevSpk?.speakerId || null) !== (nextSpk?.speakerId || null))) {
              const grpBase = currentGroups.find((g: any) => String(g?.id || '') === gid);
              if (grpBase) {
                const updatedGrp = { ...grpBase, activeSpeaker: nextSpk };
                this.cloudState.radioGroups = currentGroups.map((g: any) => (String(g?.id || '') === gid ? updatedGrp : g));
                this.emit('PTT_SPEAKER_CHANGED', {
                  channelId: gid,
                  groupId: gid,
                  activeSpeaker: nextSpk,
                  radioGroup: updatedGrp,
                  isInitialSync: isFirst,
                });
              }
            }
          });
        }

        // 1d. Emergenza Radio Prioritaria
        if (p.radioEmergency && typeof p.radioEmergency === 'object') {
          const emTs = Number(p.radioEmergency.triggeredAt || 0);
          const prevEmTs = Number(prevEmergency?.triggeredAt || 0);
          const isStaleEm = !isFirst && emTs > 0 && prevEmTs > 0 && emTs < prevEmTs;
          if (!isStaleEm) {
            const emFresh = !p.radioEmergency.active || !emTs || Date.now() - emTs < 120000;
            const normalizedEm = emFresh
              ? p.radioEmergency
              : { active: false, triggeredBy: p.radioEmergency.triggeredBy, triggeredAt: emTs, message: '' };
            this.cloudState.radioEmergency = normalizedEm;
            const emChanged =
              Boolean(normalizedEm.active) !== Boolean(prevEmergency?.active) ||
              Number(normalizedEm.triggeredAt || 0) !== Number(prevEmergency?.triggeredAt || 0);
            if ((isFirst && normalizedEm.active) || (isRemoteLive && emChanged)) {
              this.emit('RADIO_EMERGENCY_STATE', {
                radioEmergency: normalizedEm,
                radioPtt: this.cloudState.radioPtt,
                isInitialSync: isFirst,
              });
            }
          }
        }

        // 1e. Squillo / Sirena Centrale <-> Equipaggi (funziona anche per Volontari PIN-only e Telefoni di Servizio)
        if (p.ringing && typeof p.ringing === 'object') {
          const rTs = Number(p.ringing.timestamp || 0);
          const isFreshRing = rTs > 0 && Date.now() - rTs < 25000;
          const prevRinging = this.cloudState.ringing || null;
          if (rTs >= this.lastRadioRingTimestamp) {
            this.lastRadioRingTimestamp = rTs;
            this.cloudState.ringing = p.ringing;
            if (isRemoteLive) {
              if (p.ringing.active && isFreshRing && (!prevRinging?.active || rTs !== Number(prevRinging?.timestamp || 0))) {
                this.emit('RING_TRIGGERED', { ringing: p.ringing });
              } else if (!p.ringing.active && prevRinging?.active) {
                this.emit('RING_STOPPED', {});
              }
            }
          }
        }

        // 1f. Notifiche Servizi Programmati indirizzati a volontari specifici (raggiunge ANCHE volontari PIN-only e non di turno!)
        if (Array.isArray(p.notificheServiziProgrammati)) {
          const incTs = Number(p.notificheServiziProgrammatiUpdatedAt || docData.sentAtMs || 0);
          const merged = mergeNotificheServiziProgrammati(
            this.cloudState.notificheServiziProgrammati || loadNotificheServiziProgrammati(),
            p.notificheServiziProgrammati
          );
          const prevSig = JSON.stringify((this.cloudState.notificheServiziProgrammati || []).map((n: any) => [n.id, n.lettaDaIds, n.servizioIniziato, n.promemoria10MinInviato]));
          const nextSig = JSON.stringify(merged.map((n: any) => [n.id, n.lettaDaIds, n.servizioIniziato, n.promemoria10MinInviato]));
          this.cloudState.notificheServiziProgrammati = merged;
          this.cloudState.notificheServiziProgrammatiUpdatedAt = Math.max(
            Number(this.cloudState.notificheServiziProgrammatiUpdatedAt || 0),
            incTs
          );
          if (isFirst || prevSig !== nextSig) {
            applicaNotificheServiziProgrammatiDaSync(merged, this.cloudState.notificheServiziProgrammatiUpdatedAt);
            this.emit('NOTIFICHE_SERVIZI_PROGRAMMATI_UPDATED', {
              notifiche: merged,
              updatedAt: this.cloudState.notificheServiziProgrammatiUpdatedAt,
              isInitialSync: isFirst,
            });
            // Se siamo operatore autorizzato, persisti le conferme di lettura dei volontari PIN nello shard mission
            if (this.firebaseSession.isAuthorized && isRemoteLive) {
              this.scheduleShardWrite('mission', {
                notificheServiziProgrammati: merged.slice(0, 60),
                notificheServiziProgrammatiUpdatedAt: this.cloudState.notificheServiziProgrammatiUpdatedAt,
              });
            }
          }
        }

        // 1g-bis. Lista leggera codici servizi chiusi/archiviati (per dispositivi solo-PIN senza shard servizi)
        if (Array.isArray(p.codiciServiziChiusi) && p.codiciServiziChiusi.length > 0) {
          this.addCodiciServiziChiusi(p.codiciServiziChiusi);
        }

        // 1g. Mirror Missione Attiva + Orari Operativi per sincronia immediata tra terminali PIN-only e Centrale
        if ('activeMissionMirror' in p) {
          const incomingMission = p.activeMissionMirror && typeof p.activeMissionMirror === 'object' ? p.activeMissionMirror : null;
          const incomingMirrorTimes =
            p.activeMissionOperativeTimes && typeof p.activeMissionOperativeTimes === 'object'
              ? p.activeMissionOperativeTimes
              : null;
          const prevMission = this.cloudState.activeMission || null;
          if (incomingMission && incomingMission.codice && !this.isServiceClosedCode(incomingMission.codice)) {
            if (!prevMission || prevMission.codice !== incomingMission.codice) {
              this.cloudState.activeMission = incomingMission;
              if (incomingMirrorTimes && Object.keys(incomingMirrorTimes).length > 0) {
                this.cloudState.operativeTimes = mergeOperativeTimesImmutable(this.cloudState.operativeTimes, incomingMirrorTimes);
              }
              this.emit('MISSION_DISPATCHED', {
                mission: incomingMission,
                ringing: p.ringing || this.cloudState.ringing,
                source: 'radio_live_state',
              });
            } else if (incomingMirrorTimes && Object.keys(incomingMirrorTimes).length > 0) {
              const prevTimesSig = JSON.stringify(this.cloudState.operativeTimes || {});
              const mergedTimes = mergeOperativeTimesImmutable(this.cloudState.operativeTimes, incomingMirrorTimes);
              if (JSON.stringify(mergedTimes) !== prevTimesSig) {
                this.cloudState.operativeTimes = mergedTimes;
                this.emit('OPERATIVE_TIMES_UPDATED', {
                  times: mergedTimes,
                  codice: incomingMission.codice,
                  source: 'radio_live_state',
                });
              }
            }
            if (incomingMission.autonomoVolontario && this.firebaseSession.isAuthorized) {
              if (this.shardLoadedFromCloud['servizi']) {
                this.ensureAutonomousArchiveEntryFromMission(
                  incomingMission,
                  this.cloudState.operativeTimes || incomingMirrorTimes || {}
                );
              }
              if (this.shardLoadedFromCloud['mission'] && (!prevMission || prevMission.codice !== incomingMission.codice)) {
                this.scheduleShardWrite('mission', {
                  activeMission: incomingMission,
                  letturaConfermata: true,
                  operativeTimes: this.cloudState.operativeTimes || {},
                });
              }
            }
          } else if (
            !incomingMission &&
            prevMission &&
            prevMission.codice &&
            this.isServiceClosedCode(prevMission.codice)
          ) {
            this.clearPendingAutonomousMission(prevMission.codice);
            this.cloudState.activeMission = null;
            this.emit('MISSION_CLEARED', { forceClear: true, clearedCode: prevMission.codice });
          }
        }

        // 1h. Lista Animali di sistema (disponibile anche su terminali PIN-only)
        if (Array.isArray(p.listaAnimali) && p.listaAnimali.length > 0) {
          const incAnimaliTs = Number(p.listaAnimaliUpdatedAt || 0);
          if (incAnimaliTs >= getListaAnimaliUpdatedAt()) {
            this.cloudState.listaAnimali = p.listaAnimali;
            this.cloudState.listaAnimaliUpdatedAt = incAnimaliTs;
            applicaListaAnimaliDaSync(p.listaAnimali, incAnimaliTs);
            this.emit('LISTA_ANIMALI_UPDATED', {
              lista: p.listaAnimali,
              updatedAt: incAnimaliTs,
            });
          }
        }

        // 1i. Posizioni GPS live per singolo volontario (omino / ambulanza su mappa)
        if (p.posizioniVolontariLive && typeof p.posizioniVolontariLive === 'object') {
          const prevMap = this.cloudState.posizioniVolontariLive && typeof this.cloudState.posizioniVolontariLive === 'object'
            ? { ...this.cloudState.posizioniVolontariLive }
            : {};
          let posChanged = false;
          for (const [vid, pos] of Object.entries<any>(p.posizioniVolontariLive)) {
            if (!vid || !pos || typeof pos.lat !== 'number' || typeof pos.lng !== 'number') continue;
            const prevTs = Number(prevMap[vid]?.timestampMs || 0);
            const nextTs = Number(pos.timestampMs || 0);
            if (nextTs >= prevTs) {
              if (!prevMap[vid] || prevMap[vid].lat !== pos.lat || prevMap[vid].lng !== pos.lng || prevTs !== nextTs) {
                prevMap[vid] = pos;
                posChanged = true;
              }
            }
          }
          if (posChanged) {
            this.cloudState.posizioniVolontariLive = prevMap;
            this.emit('VOLONTARI_GPS_UPDATED', { posizioni: prevMap });
          }
        }

        // Attiva i 12 listener audio slot_0..slot_11 solo quando almeno un canale radio/gruppo/emergenza è attivo
        this.syncRadioAudioRingSubscription();
      },
      () => {}
    );
    this.radioSlotUnsubscribers.push(unsubLive);

    // 1b. Listener chat radio & clip vocali (bidirezionale Centrale <-> Volontari PIN <-> Telefoni di Servizio)
    let chatFeedLoaded = false;
    const unsubChat = listenRadioSlotDoc(
      'chat_feed',
      (exists, docData, fromLocalPendingWrite) => {
        const isFirst = !chatFeedLoaded;
        chatFeedLoaded = true;
        this.radioSlotExists['chat_feed'] = exists;
        if (!exists || !docData || fromLocalPendingWrite) return;
        const msgs = Array.isArray(docData.payload?.messages) ? docData.payload.messages : [];
        if (msgs.length === 0) return;

        const newlyArrived: any[] = [];
        for (const m of msgs) {
          if (!m || !m.id) continue;
          const mid = String(m.id);
          if (!this.seenRadioChatIds.has(mid)) {
            this.seenRadioChatIds.add(mid);
            if (!isFirst) {
              newlyArrived.push(m);
            }
          }
        }
        if (this.seenRadioChatIds.size > 200) {
          const trimmed = Array.from(this.seenRadioChatIds).slice(-120);
          this.seenRadioChatIds = new Set(trimmed);
        }

        this.radioChatMessages = msgs.slice(-25);
        const merged = this.mergeRadioNotificheById(this.cloudState.notifiche || [], msgs);
        this.cloudState.notifiche = merged;

        if (isFirst) {
          this.emit('RADIO_CHAT_FEED_UPDATED', { notifiche: merged, isInitialSync: true });
        } else if (newlyArrived.length > 0) {
          this.emit('RADIO_CHAT_FEED_UPDATED', { notifiche: merged, isInitialSync: false });
          for (const item of newlyArrived) {
            this.emit('NEW_NOTIFICATION', { notifica: item, source: 'radio_chat_feed' });
          }
          // Se siamo un operatore Centrale, persisti anche nello shard mission per storicizzazione
          if (this.firebaseSession.isAuthorized) {
            this.scheduleShardWrite('mission', { notifiche: merged.slice(-40) });
          }
        }
      },
      () => {}
    );
    this.radioSlotUnsubscribers.push(unsubChat);

    // Se un canale radio è già attivo in memoria (es. riconnessione), aggancia subito i 12 slot audio
    if (this.isAnyRadioChannelActive()) {
      this.attachRadioAudioRingListeners();
    }
  }

  private attachRadioAudioRingListeners() {
    if (this.radioAudioRingUnsubscribers.length > 0) return;

    // 2. Listener sui 12 ring-slot audio (attivati on-demand solo a radio/gruppo/emergenza accesi: risparmia 12 letture/avvio per device!)
    RADIO_RING_SLOT_IDS.forEach((slotId) => {
      let slotLoaded = false;
      const unsubSlot = listenRadioSlotDoc(
        slotId,
        (exists, docData, fromLocalPendingWrite) => {
          const isFirst = !slotLoaded;
          slotLoaded = true;
          this.radioSlotExists[slotId] = exists;
          if (!exists || !docData || fromLocalPendingWrite) return;
          // Sul primo caricamento scarta gli slot vecchi (>3.5s), ma riproduci subito eventuali pacchetti appena trasmessi (es. Emergenza immediata)
          if (isFirst) {
            const sentAtMs = Number(docData.sentAtMs || 0);
            if (!sentAtMs || Date.now() - sentAtMs > 3500) return;
          }

          const txId = String(docData.txId || '');
          const chunks = Array.isArray(docData.payload?.chunks) ? docData.payload.chunks : [];
          if (chunks.length === 0) return;

          for (const ch of chunks) {
            if (!ch || !ch.payloadBase64) continue;
            const spkId = String(ch.speakerId || '');
            const seqNum = Number(ch.seq || 0);
            const dedupKey = txId || spkId || 'tx';
            let seenSet = this.seenRadioSeqByTx.get(dedupKey);
            if (!seenSet) {
              seenSet = new Set<number>();
              this.seenRadioSeqByTx.set(dedupKey, seenSet);
              if (this.seenRadioSeqByTx.size > 40) {
                const oldestKey = this.seenRadioSeqByTx.keys().next().value;
                if (oldestKey) this.seenRadioSeqByTx.delete(oldestKey);
              }
            }
            const lastWsSeq = spkId ? (this.seenWsAudioSeqBySpeaker.get(spkId) || 0) : 0;
            if (seqNum > 0 && (seenSet.has(seqNum) || (!txId && seqNum <= lastWsSeq))) {
              continue;
            }
            if (seqNum > 0) {
              seenSet.add(seqNum);
              if (seenSet.size > 600) {
                const firstVal = seenSet.values().next().value;
                if (typeof firstVal === 'number') seenSet.delete(firstVal);
              }
            }
            if (spkId && seqNum > lastWsSeq) {
              this.seenWsAudioSeqBySpeaker.set(spkId, seqNum);
            }
            this.emit('PTT_AUDIO_CHUNK', {
              channelId: ch.channelId || docData.channelId || 'general',
              groupId:
                (ch.channelId || docData.channelId) &&
                (ch.channelId || docData.channelId) !== 'general' &&
                (ch.channelId || docData.channelId) !== 'emergency'
                  ? (ch.channelId || docData.channelId)
                  : undefined,
              speakerId: spkId,
              speakerName: ch.speakerName || '',
              role: ch.role || 'volontario',
              isEmergency: Boolean(ch.isEmergency || ch.channelId === 'emergency' || docData.channelId === 'emergency'),
              codec: ch.codec || 'adpcm24',
              payloadBase64: ch.payloadBase64,
              sampleRate: Number(ch.sampleRate) || 24000,
              seq: seqNum,
              txId,
            });
          }
        },
        () => {}
      );
      this.radioAudioRingUnsubscribers.push(unsubSlot);
    });
  }

  private writeRadioLiveStateToCloud(channelId: string = 'general', txId: string = '') {
    const pinVol = !this.firebaseSession.isAuthorized ? this.getActivePinVolunteerIdentity() : null;
    if (!this.firebaseSession.isAuthorized && !pinVol) return;
    writeRadioSlotDoc({
      slotId: 'live_state',
      txId: txId || this.activeRadioTxId || '',
      channelId: channelId || 'general',
      knownExists: Boolean(this.radioSlotExists['live_state']),
      ...(pinVol ? { senderVolunteerId: pinVol.id, verifyingPinHashes: pinVol.pinHashes } : {}),
      payload: {
        radioPttEnabled: Boolean(this.cloudState.radioPtt?.enabled ?? this.cloudState.radioPttEnabled),
        radioPttToggledBy: this.cloudState.radioPtt?.toggledBy || this.cloudState.radioPttToggledBy || null,
        radioPttToggledAt: this.cloudState.radioPtt?.toggledAt || this.cloudState.radioPttToggledAt || 0,
        radioPttActiveSpeaker: this.cloudState.radioPtt?.activeSpeaker || null,
        radioGroups: this.sanitizeRadioGroupsForLiveState(this.cloudState.radioGroups || []),
        radioGroupsUpdatedAt: this.lastRadioGroupsUpdatedAt || Date.now(),
        radioGroupSpeakers: this.cloudState.radioGroupSpeakers || {},
        radioEmergency: this.cloudState.radioEmergency || { active: false },
        ringing: this.cloudState.ringing || { active: false, source: '', soundType: 'telefono', timestamp: 0 },
        notificheServiziProgrammati: Array.isArray(this.cloudState.notificheServiziProgrammati)
          ? this.cloudState.notificheServiziProgrammati.slice(0, 20)
          : loadNotificheServiziProgrammati().slice(0, 20),
        notificheServiziProgrammatiUpdatedAt:
          this.cloudState.notificheServiziProgrammatiUpdatedAt || getNotificheServiziProgrammatiUpdatedAt() || 0,
        activeMissionMirror: this.cloudState.activeMission || null,
        activeMissionOperativeTimes: this.cloudState.operativeTimes || {},
        codiciServiziChiusi: this.getCodiciServiziChiusiCached().slice(-120),
        listaAnimali: Array.isArray(this.cloudState.listaAnimali) ? this.cloudState.listaAnimali : loadListaAnimali(),
        listaAnimaliUpdatedAt: this.cloudState.listaAnimaliUpdatedAt || getListaAnimaliUpdatedAt() || 0,
        posizioniVolontariLive:
          this.cloudState.posizioniVolontariLive && typeof this.cloudState.posizioniVolontariLive === 'object'
            ? this.cloudState.posizioniVolontariLive
            : {},
      },
    })
      .then((ok) => {
        if (ok) this.radioSlotExists['live_state'] = true;
      })
      .catch(() => {});
  }

  private writeRadioChatFeedToCloud(newMsg: any) {
    if (!newMsg || !newMsg.id) return;
    const pinVol = !this.firebaseSession.isAuthorized ? this.getActivePinVolunteerIdentity() : null;
    if (!this.firebaseSession.isAuthorized && !pinVol) return;

    this.seenRadioChatIds.add(String(newMsg.id));
    const existing = Array.isArray(this.radioChatMessages) ? this.radioChatMessages : [];
    const combined = this.mergeRadioNotificheById(existing, [newMsg]).slice(-25);

    // Mantieni al massimo i 3 messaggi vocali più recenti completi di audioDataUrl (<= ~600 KB totali per Firestore)
    let keptAudioCount = 0;
    const bounded: any[] = [];
    for (let i = combined.length - 1; i >= 0; i--) {
      const m = { ...combined[i] };
      if (typeof m.audioDataUrl === 'string' && m.audioDataUrl.length > 0) {
        if (keptAudioCount < 3 && m.audioDataUrl.length <= 520_000) {
          keptAudioCount += 1;
        } else {
          delete m.audioDataUrl;
        }
      }
      bounded.unshift(m);
    }

    this.radioChatMessages = bounded;
    writeRadioSlotDoc({
      slotId: 'chat_feed',
      txId: String(newMsg.id).slice(0, 96),
      channelId: String(newMsg.groupId || 'general').slice(0, 96),
      knownExists: Boolean(this.radioSlotExists['chat_feed']),
      ...(pinVol ? { senderVolunteerId: pinVol.id, verifyingPinHashes: pinVol.pinHashes } : {}),
      payload: {
        messages: bounded,
        updatedAtMs: Date.now(),
      },
    })
      .then((ok) => {
        if (ok) this.radioSlotExists['chat_feed'] = true;
      })
      .catch(() => {});
  }

  private flushPttChunksToRadioRing(forceFlushAll = false) {
    if (this.pttCloudChunkBuffer.length === 0) return;
    const takeCount = forceFlushAll ? Math.min(this.pttCloudChunkBuffer.length, 16) : Math.min(this.pttCloudChunkBuffer.length, 6);
    const batch = this.pttCloudChunkBuffer.splice(0, takeCount);
    if (batch.length === 0) return;

    const channelId = String(batch[0]?.channelId || this.activeRadioTxMeta?.channelId || 'general');
    const txId = this.activeRadioTxId || `tx-${Date.now()}`;
    const pinVol = !this.firebaseSession.isAuthorized ? this.getActivePinVolunteerIdentity() : null;

    if (this.firebaseSession.isAuthorized || pinVol) {
      const slotId = RADIO_RING_SLOT_IDS[this.radioRingSlotCursor % RADIO_RING_SLOT_IDS.length];
      this.radioRingSlotCursor = (this.radioRingSlotCursor + 1) % RADIO_RING_SLOT_IDS.length;
      writeRadioSlotDoc({
        slotId,
        txId,
        channelId,
        knownExists: Boolean(this.radioSlotExists[slotId]),
        ...(pinVol ? { senderVolunteerId: pinVol.id, verifyingPinHashes: pinVol.pinHashes } : {}),
        payload: {
          chunks: batch,
        },
      })
        .then((ok) => {
          if (ok) {
            this.radioSlotExists[slotId] = true;
          } else if (this.lastRadioTxCloudErrorTxId !== txId) {
            this.lastRadioTxCloudErrorTxId = txId;
            this.emit('PTT_TX_CLOUD_ERROR', {
              reason:
                'Impossibile inviare la voce sul ponte radio cloud: verifica il login Google in Centrale oppure accedi con il tuo PIN operatore/volontario.',
            });
          }
        })
        .catch(() => {});
    } else if (this.isServerlessStaticHost() && this.lastRadioTxCloudErrorTxId !== txId) {
      this.lastRadioTxCloudErrorTxId = txId;
      this.emit('PTT_TX_CLOUD_ERROR', {
        reason:
          'Trasmissione vocale non autenticata sul cloud: collega l’account Google in Centrale o accedi con un PIN operatore/volontario valido.',
      });
    }

    // Fallback HTTP radio-burst solo quando su Express locale/Cloud Run con WS temporaneamente giù
    if (!this.isServerlessStaticHost() && !(this.ws && this.ws.readyState === WebSocket.OPEN)) {
      const baseUrl = this.getApiBaseUrl();
      if (baseUrl) {
        fetch(`${baseUrl}/api/radio-burst`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chunks: batch,
            volontarioId: this.localRadioClientMeta.volontarioId || undefined,
          }),
          cache: 'no-store',
        }).catch(() => {});
      }
    }

    // Se ci sono ancora chunk residui su flush finale, continua subito sullo slot successivo
    if (forceFlushAll && this.pttCloudChunkBuffer.length > 0) {
      this.flushPttChunksToRadioRing(true);
    }
  }

  private saveLastTxToRadioCloud() {
    const pinVol = !this.firebaseSession.isAuthorized ? this.getActivePinVolunteerIdentity() : null;
    if (!this.firebaseSession.isAuthorized && !pinVol) return;
    const meta = this.activeRadioTxMeta;
    const chunks = this.radioTxRecordedChunks;
    if (!meta || chunks.length === 0) return;

    // Limita il buffer persistito a ~360 frame (~14.4s HD) per restare ampiamente sotto il limite 1 MiB di Firestore
    const capped = chunks.length > 360 ? chunks.slice(-360) : chunks;
    writeRadioSlotDoc({
      slotId: 'last_tx',
      txId: meta.txId,
      channelId: meta.channelId,
      knownExists: Boolean(this.radioSlotExists['last_tx']),
      ...(pinVol ? { senderVolunteerId: pinVol.id, verifyingPinHashes: pinVol.pinHashes } : {}),
      payload: {
        id: meta.txId,
        channelId: meta.channelId,
        groupId: meta.channelId !== 'general' && meta.channelId !== 'emergency' ? meta.channelId : null,
        speakerId: meta.speakerId,
        speakerName: meta.speakerName,
        role: meta.role,
        isEmergency: meta.isEmergency,
        startedAt: meta.startedAt,
        endedAt: Date.now(),
        chunks: capped,
      },
    })
      .then((ok) => {
        if (ok) this.radioSlotExists['last_tx'] = true;
      })
      .catch(() => {});
  }

  public async fetchLatestCloudRadioTransmission(): Promise<{
    id: string;
    channelId: string;
    groupId?: string | null;
    speakerId: string;
    speakerName: string;
    isEmergency: boolean;
    startedAt: number;
    endedAt: number;
    chunks: any[];
  } | null> {
    try {
      const res = await readRadioSlotDoc('last_tx');
      if (!res.exists || !res.data?.payload) return null;
      const p = res.data.payload;
      if (!p.id || !Array.isArray(p.chunks) || p.chunks.length === 0) return null;
      return {
        id: String(p.id),
        channelId: String(p.channelId || 'general'),
        groupId: p.groupId ? String(p.groupId) : null,
        speakerId: String(p.speakerId || ''),
        speakerName: String(p.speakerName || 'Radio'),
        isEmergency: Boolean(p.isEmergency),
        startedAt: Number(p.startedAt || 0),
        endedAt: Number(p.endedAt || 0),
        chunks: p.chunks,
      };
    } catch {
      return null;
    }
  }

  private async dispatchRadioPushAlert(params: {
    tipo: 'radio_emergency' | 'radio_channel_on' | 'radio_ptt' | 'radio_message';
    channelId: string;
    title: string;
    body: string;
    speakerName: string;
    isEmergency: boolean;
    transmissionId?: string;
    allowedMemberIds?: string[];
  }) {
    if (typeof window === 'undefined') return;
    const pinVol = !this.firebaseSession.isAuthorized ? this.getActivePinVolunteerIdentity() : null;
    if (!this.firebaseSession.isAuthorized && !pinVol) return;

    const rateKey = `${params.tipo}:${params.channelId}`;
    const lastSent = this.lastRadioPushSentAtByChannel.get(rateKey) || 0;
    const minIntervalMs = params.isEmergency ? 1500 : 4500;
    if (Date.now() - lastSent < minIntervalMs) return;
    this.lastRadioPushSentAtByChannel.set(rateKey, Date.now());

    try {
      const myEndpoint = this.getSavedPushEndpoint();
      const isGlobalChannel =
        params.isEmergency || params.channelId === 'general' || params.channelId === 'emergency';
      const memberIds =
        Array.isArray(params.allowedMemberIds) && params.allowedMemberIds.length > 0
          ? Array.from(new Set(params.allowedMemberIds.map(String).filter(Boolean)))
          : [];
      const memberSet = memberIds.length > 0 ? new Set(memberIds) : null;

      let targetSubs: Array<{ endpoint: string; p256dh: string; auth: string }> = [];
      if (this.firebaseSession.isAuthorized) {
        const allSubs = await fetchPushSubscriptionsFirestore().catch(() => []);
        targetSubs = allSubs
          .filter((sub) => {
            if (!sub || !sub.endpoint) return false;
            if (myEndpoint && sub.endpoint === myEndpoint) return false; // Non notificare il telefono che sta già trasmettendo
            if (isGlobalChannel) return true;
            // Isolamento rigoroso per gruppo: solo Admin/Centrale e membri autorizzati del gruppo
            if (sub.role === 'admin' || sub.role === 'centrale') return true;
            return Boolean(memberSet && sub.volontarioId && memberSet.has(String(sub.volontarioId)));
          })
          .map((s) => ({
            endpoint: s.endpoint,
            p256dh: s.p256dh,
            auth: s.auth,
          }));
      }

      const pushApiBase = window.location.origin.replace(/\/$/, '');
      await authFetch(`${pushApiBase}/api/push-send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscriptions: targetSubs,
          useServerSubscriptions: true,
          excludeEndpoint: myEndpoint || undefined,
          targetAll: isGlobalChannel,
          ...(!isGlobalChannel
            ? {
                targetVolontariIds: memberIds,
                includeAdminRoles: true,
              }
            : {}),
          payload: {
            title: params.title,
            body: params.body,
            tag: `croce-oro-${params.tipo}-${params.channelId}`,
            urgenza: params.isEmergency ? 'ROSSO' : 'GIALLO',
            soundType: params.isEmergency ? 'sirena' : 'cicalino',
            tipo: params.tipo,
            channelId: params.channelId,
            transmissionId: params.transmissionId || this.activeRadioTxId || '',
            speakerName: params.speakerName,
            isEmergency: params.isEmergency,
            requireInteraction: params.isEmergency,
          },
        }),
        cache: 'no-store',
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }

  private async sendBachecaWebPush(params: {
    tipo: 'nuovo_post' | 'nuovo_corso' | 'nuovo_commento';
    postId: string;
    titolo: string;
    body: string;
    sezioneTargetId?: string;
    priorita?: string;
    postPreview?: Record<string, any>;
    autoreCommento?: string;
    autoreCommentoId?: string;
    destinatariVolontariIds?: string[];
    destinatariVolontariNomi?: string[];
    taggaTutti?: boolean;
    excludeSelfEndpoint?: boolean;
  }) {
    if (typeof window === 'undefined') return;
    const rateKey =
      params.tipo === 'nuovo_commento'
        ? `${params.tipo}:${params.postId}:${params.autoreCommento || ''}:${params.body.slice(0, 40)}`
        : `${params.tipo}:${params.postId || params.titolo}`;
    const lastSent = this.lastBachecaPushSentByPost.get(rateKey) || 0;
    if (Date.now() - lastSent < 4000) return;
    this.lastBachecaPushSentByPost.set(rateKey, Date.now());

    try {
      const allSubs = this.firebaseSession.isAuthorized
        ? await fetchPushSubscriptionsFirestore().catch(() => [])
        : [];

      const myEndpoint = this.getSavedPushEndpoint();
      const shouldExcludeSelf = params.excludeSelfEndpoint !== false;
      const vols = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];

      let targetSubs = allSubs;
      let serverTargetVolontariIds: string[] | undefined;
      let serverTargetAll = false;

      if (params.tipo === 'nuovo_commento') {
        const destIds = new Set<string>(
          (params.destinatariVolontariIds || []).map((id) => String(id || '').trim()).filter(Boolean)
        );
        const destNomiNorm = (params.destinatariVolontariNomi || [])
          .map((n) => String(n || '').trim().toLowerCase())
          .filter(Boolean);

        // Mappa i nominativi destinatari sui rispettivi volontarioId in anagrafica
        let includeAdminAndCentrale = false;
        if (
          destIds.has('admin') ||
          destIds.has('vol-admin') ||
          destIds.has('admin-centrale-root')
        ) {
          includeAdminAndCentrale = true;
        }
        for (const dn of destNomiNorm) {
          if (
            dn.includes('amministrator') ||
            dn.includes('direzione') ||
            dn.includes('centrale') ||
            dn.includes('admin') ||
            dn.includes('segreteria')
          ) {
            includeAdminAndCentrale = true;
          }
          for (const v of vols) {
            if (!v?.id) continue;
            const full1 = `${v.nome || ''} ${v.cognome || ''}`.trim().toLowerCase();
            const full2 = `${v.cognome || ''} ${v.nome || ''}`.trim().toLowerCase();
            if ((full1 && (dn === full1 || dn.includes(full1) || full1.includes(dn))) || (full2 && (dn === full2 || dn.includes(full2) || full2.includes(dn)))) {
              destIds.add(String(v.id));
              if (v.profiloCentrale || v.isAdmin) {
                includeAdminAndCentrale = true;
              }
            }
          }
        }

        const senderVolId = String(params.autoreCommentoId || '').trim();
        if (params.taggaTutti) {
          const targetSecId = String(params.sezioneTargetId || 'tutte').trim();
          const isTargetedSection = Boolean(targetSecId && targetSecId !== 'tutte');
          if (isTargetedSection) {
            for (const v of vols) {
              if (!v?.id || v.approvato === false || v.bloccatoPerTentativi) continue;
              if (isVolontarioInSezione(v, targetSecId, true)) {
                destIds.add(String(v.id));
              }
            }
            if (senderVolId) destIds.delete(senderVolId);
            serverTargetVolontariIds = Array.from(destIds);
            serverTargetAll = false;
          } else {
            serverTargetAll = true;
            serverTargetVolontariIds = undefined;
          }
          targetSubs = allSubs.filter((sub) => {
            if (!sub || !sub.endpoint) return false;
            if (shouldExcludeSelf && myEndpoint && sub.endpoint === myEndpoint) return false;
            if (senderVolId && sub.volontarioId && String(sub.volontarioId) === senderVolId) return false;
            if (!isTargetedSection) return true;
            if (sub.volontarioId && destIds.has(String(sub.volontarioId))) return true;
            if (includeAdminAndCentrale && (sub.role === 'admin' || sub.role === 'centrale')) return true;
            return false;
          });
        } else {
          if (senderVolId) destIds.delete(senderVolId);
          serverTargetVolontariIds = Array.from(destIds);

          targetSubs = allSubs.filter((sub) => {
            if (!sub || !sub.endpoint) return false;
            if (shouldExcludeSelf && myEndpoint && sub.endpoint === myEndpoint) return false;
            if (senderVolId && sub.volontarioId && String(sub.volontarioId) === senderVolId) return false;
            if (sub.volontarioId && destIds.has(String(sub.volontarioId))) return true;
            if (includeAdminAndCentrale && (sub.role === 'admin' || sub.role === 'centrale')) return true;
            return false;
          });
        }
      } else {
        const targetSecId = String(params.sezioneTargetId || 'tutte').trim();
        const isTargetedSection = Boolean(targetSecId && targetSecId !== 'tutte');
        const explicitDestIds = new Set<string>(
          (params.destinatariVolontariIds || []).map((id) => String(id || '').trim()).filter(Boolean)
        );
        if (isTargetedSection && explicitDestIds.size === 0) {
          for (const v of vols) {
            if (!v?.id || v.approvato === false || v.bloccatoPerTentativi) continue;
            if (isVolontarioInSezione(v, targetSecId, true)) {
              explicitDestIds.add(String(v.id));
            }
          }
        }

        if (isTargetedSection) {
          serverTargetVolontariIds = Array.from(explicitDestIds);
          serverTargetAll = false;
        } else {
          serverTargetAll = true;
        }

        targetSubs = allSubs.filter((sub) => {
          if (!sub || !sub.endpoint) return false;
          if (shouldExcludeSelf && myEndpoint && sub.endpoint === myEndpoint) return false;
          if (!isTargetedSection) return true;
          const subVolId = String(sub.volontarioId || '').trim();
          if (subVolId && explicitDestIds.has(subVolId)) return true;
          if (subVolId) {
            const volRec = vols.find((v: any) => v && String(v.id) === subVolId);
            if (volRec) return isVolontarioInSezione(volRec, targetSecId, true);
          }
          return false;
        });
      }

      if (targetSubs.length === 0 && !serverTargetAll && (!serverTargetVolontariIds || serverTargetVolontariIds.length === 0)) {
        return;
      }

      const isUrgente = params.priorita === 'Urgente';
      const pushTipo =
        params.tipo === 'nuovo_corso'
          ? 'bacheca_corso'
          : params.tipo === 'nuovo_commento'
          ? 'bacheca_commento'
          : 'bacheca_post';
      const pushTitle =
        params.tipo === 'nuovo_corso'
          ? `🎓 Corso in Bacheca: ${params.titolo}`
          : params.tipo === 'nuovo_commento'
          ? `💬 ${params.autoreCommento || 'Volontario'} ha commentato: ${params.titolo}`
          : isUrgente
          ? `🚨 Bacheca Urgente: ${params.titolo}`
          : `📢 Bacheca Croce Oro: ${params.titolo}`;
      const pushTag =
        params.tipo === 'nuovo_commento'
          ? `bacheca-comm-${params.postId || Date.now()}-${Date.now()}`
          : `bacheca-${params.postId || Date.now()}`;

      const pushApiBase = window.location.origin.replace(/\/$/, '');
      await authFetch(`${pushApiBase}/api/push-send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscriptions: targetSubs.map((s) => ({
            endpoint: s.endpoint,
            p256dh: s.p256dh,
            auth: s.auth,
          })),
          useServerSubscriptions: true,
          targetAll: serverTargetAll,
          ...(serverTargetVolontariIds && serverTargetVolontariIds.length > 0
            ? { targetVolontariIds: serverTargetVolontariIds }
            : {}),
          ...(shouldExcludeSelf && myEndpoint ? { excludeEndpoint: myEndpoint } : {}),
          payload: {
            title: pushTitle,
            body: params.body,
            tag: pushTag,
            urgenza: isUrgente ? 'ROSSO' : 'GIALLO',
            soundType: 'cicalino',
            tipo: pushTipo,
            postId: params.postId,
            ...(params.postPreview ? { postPreview: params.postPreview } : {}),
            isEmergency: false,
            requireInteraction: isUrgente,
          },
        }),
        cache: 'no-store',
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }

  public async sendAssembleaSondaggioWebPush(params: {
    kind: 'sondaggio' | 'convocazione';
    id: string;
    titolo: string;
    body: string;
    sezioneTargetId?: string;
    destinatariVolontariIds?: string[];
  }): Promise<void> {
    if (typeof window === 'undefined' || isDemoModeActive()) return;
    const rateKey = `${params.kind}:${params.id || params.titolo}`;
    const lastSent = this.lastBachecaPushSentByPost.get(rateKey) || 0;
    if (Date.now() - lastSent < 4000) return;
    this.lastBachecaPushSentByPost.set(rateKey, Date.now());

    try {
      const allSubs = this.firebaseSession.isAuthorized
        ? await fetchPushSubscriptionsFirestore().catch(() => [])
        : [];
      const myEndpoint = this.getSavedPushEndpoint();
      const vols = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
      const targetSecId = String(params.sezioneTargetId || 'tutte').trim();
      const isTargetedSection = Boolean(targetSecId && targetSecId !== 'tutte');

      const explicitDestIds = new Set<string>(
        (params.destinatariVolontariIds || []).map((id) => String(id || '').trim()).filter(Boolean)
      );
      if (isTargetedSection && explicitDestIds.size === 0) {
        for (const v of vols) {
          if (!v?.id || v.approvato === false || v.bloccatoPerTentativi) continue;
          if (isVolontarioInSezione(v, targetSecId, true)) {
            explicitDestIds.add(String(v.id));
          }
        }
      }

      const targetSubs = allSubs.filter((sub) => {
        if (!sub || !sub.endpoint) return false;
        if (myEndpoint && sub.endpoint === myEndpoint) return false;
        if (!isTargetedSection) return true;
        const subVolId = String(sub.volontarioId || '').trim();
        if (subVolId && explicitDestIds.has(subVolId)) return true;
        if (subVolId) {
          const volRec = vols.find((v: any) => v && String(v.id) === subVolId);
          if (volRec) return isVolontarioInSezione(volRec, targetSecId, true);
        }
        return false;
      });

      const serverTargetVolontariIds = isTargetedSection ? Array.from(explicitDestIds) : undefined;
      const serverTargetAll = !isTargetedSection;
      if (targetSubs.length === 0 && !serverTargetAll && (!serverTargetVolontariIds || serverTargetVolontariIds.length === 0)) {
        return;
      }

      const isConv = params.kind === 'convocazione';
      const pushTitle = isConv
        ? `📜 Convocazione Assemblea: ${params.titolo}`
        : `🗳️ Nuovo Sondaggio: ${params.titolo}`;
      const pushApiBase = window.location.origin.replace(/\/$/, '');
      await authFetch(`${pushApiBase}/api/push-send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscriptions: targetSubs.map((s) => ({
            endpoint: s.endpoint,
            p256dh: s.p256dh,
            auth: s.auth,
          })),
          useServerSubscriptions: true,
          targetAll: serverTargetAll,
          ...(serverTargetVolontariIds && serverTargetVolontariIds.length > 0
            ? { targetVolontariIds: serverTargetVolontariIds }
            : {}),
          ...(myEndpoint ? { excludeEndpoint: myEndpoint } : {}),
          payload: {
            title: pushTitle,
            body: params.body,
            tag: `${params.kind}-${params.id || Date.now()}`,
            urgenza: 'GIALLO',
            soundType: 'cicalino',
            tipo: params.kind,
            postId: params.id,
            isEmergency: false,
            requireInteraction: false,
          },
        }),
        cache: 'no-store',
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }

  public async sendNotificaPresidenteWebPush(params: {
    id: string;
    title: string;
    body: string;
    targetVolontariIds?: string[];
    tipo?: string;
  }): Promise<void> {
    if (typeof window === 'undefined' || isDemoModeActive()) return;
    const rateKey = `presidente:${params.id || params.title}`;
    const lastSent = this.lastBachecaPushSentByPost.get(rateKey) || 0;
    if (Date.now() - lastSent < 3000) return;
    this.lastBachecaPushSentByPost.set(rateKey, Date.now());

    try {
      const vols = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
      const explicitIds = new Set<string>(
        (params.targetVolontariIds || []).map((id) => String(id || '').trim()).filter(Boolean)
      );

      if (explicitIds.size === 0) {
        const isPresStrict = (v: any) => {
          const text = `${v?.caricaConsiglioDirettivo || ''} ${v?.qualifica || ''}`.toLowerCase();
          return /\bpresidente\b/.test(text) && !/vice[\s-]*presidente/.test(text);
        };
        const strictMatches = vols.filter((v: any) => v?.id && v.approvato !== false && isPresStrict(v));
        const matches =
          strictMatches.length > 0
            ? strictMatches
            : vols.filter((v: any) => {
                if (!v?.id || v.approvato === false) return false;
                const text = `${v?.caricaConsiglioDirettivo || ''} ${v?.qualifica || ''}`.toLowerCase();
                return text.includes('presidente');
              });
        matches.forEach((v: any) => explicitIds.add(String(v.id)));
      }

      if (explicitIds.size === 0) return;

      const allSubs = this.firebaseSession.isAuthorized
        ? await fetchPushSubscriptionsFirestore().catch(() => [])
        : [];
      const targetSubs = allSubs.filter((sub) => {
        if (!sub || !sub.endpoint) return false;
        const subVolId = String(sub.volontarioId || '').trim();
        return Boolean(subVolId && explicitIds.has(subVolId));
      });

      const pushApiBase = window.location.origin.replace(/\/$/, '');
      await authFetch(`${pushApiBase}/api/push-send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscriptions: targetSubs.map((s) => ({
            endpoint: s.endpoint,
            p256dh: s.p256dh,
            auth: s.auth,
          })),
          useServerSubscriptions: true,
          targetAll: false,
          targetVolontariIds: Array.from(explicitIds),
          payload: {
            title: params.title,
            body: params.body,
            tag: `presidente-mov-${params.id || Date.now()}`,
            urgenza: 'GIALLO',
            soundType: 'cicalino',
            tipo: params.tipo || 'modifica_movimento_magazzino',
            postId: params.id,
            isEmergency: false,
            requireInteraction: true,
          },
        }),
        cache: 'no-store',
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }

  public async sendOperationalWebPush(params: {
    tipo: 'mission_dispatch' | 'mission_ring' | 'mission_autonomous' | 'turno_update';
    title: string;
    body: string;
    urgenza?: 'ROSSO' | 'GIALLO' | 'VERDE';
    soundType?: string;
    codice?: string;
    source?: string;
    turnoId?: string;
    targetVolontariIds?: string[];
    excludeVolontariIds?: string[];
    targetRoles?: Array<'admin' | 'centrale' | 'volontario'>;
    includeAdminRoles?: boolean;
    useServerSubscriptions?: boolean;
  }): Promise<void> {
    if (typeof window === 'undefined' || isDemoModeActive()) return;
    const useServerSubs = Boolean(params.useServerSubscriptions);
    if (!this.firebaseSession.isAuthorized && !useServerSubs) return;
    const rateKey = `${params.tipo}:${params.codice || params.turnoId || params.title.slice(0, 32)}`;
    const lastSent = this.lastOperationalPushByKey.get(rateKey) || 0;
    const minInterval = params.tipo === 'mission_ring' ? 2000 : 3500;
    if (Date.now() - lastSent < minInterval) return;
    this.lastOperationalPushByKey.set(rateKey, Date.now());

    try {
      const allSubs = this.firebaseSession.isAuthorized
        ? await fetchPushSubscriptionsFirestore().catch(() => [])
        : [];
      if (allSubs.length === 0 && !useServerSubs) return;

      const myEndpoint = this.getSavedPushEndpoint();
      const targetVolSet =
        Array.isArray(params.targetVolontariIds) && params.targetVolontariIds.length > 0
          ? new Set(params.targetVolontariIds.map((x) => String(x || '').trim()).filter(Boolean))
          : null;
      const excludeVolSet =
        Array.isArray(params.excludeVolontariIds) && params.excludeVolontariIds.length > 0
          ? new Set(params.excludeVolontariIds.map((x) => String(x || '').trim()).filter(Boolean))
          : null;
      const roleSet =
        Array.isArray(params.targetRoles) && params.targetRoles.length > 0
          ? new Set(params.targetRoles)
          : null;

      const targetSubs = allSubs.filter((sub) => {
        if (!sub || !sub.endpoint) return false;
        if (myEndpoint && sub.endpoint === myEndpoint) return false;
        if (excludeVolSet && sub.volontarioId && excludeVolSet.has(String(sub.volontarioId))) return false;
        if (targetVolSet || roleSet) {
          const matchesVol = Boolean(targetVolSet && sub.volontarioId && targetVolSet.has(String(sub.volontarioId)));
          const matchesRole = Boolean(roleSet && roleSet.has(sub.role as any));
          return matchesVol || matchesRole;
        }
        // Per missioni senza destinatari espliciti e squilli da Centrale: notifica i terminali volontari registrati
        if (params.tipo === 'mission_dispatch' || params.tipo === 'mission_ring') {
          return sub.role === 'volontario' || sub.role === 'all';
        }
        // Per servizi autonomi senza filtri espliciti: solo Centrale Operativa / Admin
        if (params.tipo === 'mission_autonomous') {
          return sub.role === 'admin' || sub.role === 'centrale';
        }
        return true;
      });

      if (targetSubs.length === 0 && !useServerSubs) return;

      const pushApiBase = window.location.origin.replace(/\/$/, '');
      await authFetch(`${pushApiBase}/api/push-send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscriptions: targetSubs.map((s) => ({
            endpoint: s.endpoint,
            p256dh: s.p256dh,
            auth: s.auth,
            volontarioId: s.volontarioId || '',
          })),
          ...(useServerSubs ? { useServerSubscriptions: true } : {}),
          ...(myEndpoint ? { excludeEndpoint: myEndpoint } : {}),
          ...(params.includeAdminRoles ? { includeAdminRoles: true } : {}),
          ...(targetVolSet ? { targetVolontariIds: Array.from(targetVolSet) } : {}),
          ...(excludeVolSet ? { excludeVolontariIds: Array.from(excludeVolSet) } : {}),
          targetAll: false,
          payload: {
            title: params.title,
            body: params.body,
            tag: `croce-oro-${params.tipo}-${params.codice || params.turnoId || Date.now()}`,
            urgenza:
              params.urgenza ||
              (params.tipo === 'turno_update' || params.tipo === 'mission_autonomous' ? 'GIALLO' : 'ROSSO'),
            soundType:
              params.soundType ||
              (params.tipo === 'mission_ring' ? 'sirena' : params.tipo === 'mission_autonomous' ? 'cicalino' : 'telefono'),
            tipo: params.tipo,
            codice: params.codice || '',
            source: params.source || 'Centrale Operativa',
            turnoId: params.turnoId || '',
            isEmergency: params.tipo === 'mission_ring',
            requireInteraction: params.tipo !== 'turno_update' && params.tipo !== 'mission_autonomous',
          },
        }),
        cache: 'no-store',
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }

  public async submitVolunteerOp(
    actionType: VolunteerOpActionType,
    payload: Record<string, any>
  ): Promise<{ ok: boolean; opId?: string; code?: string }> {
    const vol = this.getActivePinVolunteerIdentity();
    if (!vol) {
      return { ok: false, code: 'no-active-volunteer' };
    }
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    if (!isOnline) {
      this.enqueueOfflineEvent(`VOLUNTEER_OP:${actionType}`, {
        _volId: vol.id,
        _volNome: vol.nome,
        payload,
      });
      return { ok: false, code: 'offline-queued' };
    }
    const res = await submitVolunteerOpFirestore({
      actionType,
      volontarioId: vol.id,
      volontarioNome: vol.nome,
      payload,
      verifyingPinHashes: vol.pinHashes,
    });
    if (!res.ok && res.code !== 'invalid-volunteer-id' && res.code !== 'payload-too-large') {
      this.enqueueOfflineEvent(`VOLUNTEER_OP:${actionType}`, {
        _volId: vol.id,
        _volNome: vol.nome,
        payload,
      });
    }
    return res;
  }

  private async applyPendingVolunteerOps(ops: VolunteerOpRecord[]): Promise<number> {
    this.pendingVolunteerOpsQueue = Array.isArray(ops) ? ops : [];
    if (!this.firebaseSession.isAuthorized || this.pendingVolunteerOpsQueue.length === 0) return 0;
    if (!this.cloudShardsReadyEmitted) return 0;

    let appliedCount = 0;
    const toMarkApplied: string[] = [];

    for (const op of this.pendingVolunteerOpsQueue) {
      if (!op?.opId || this.volunteerOpsReconciling.has(op.opId)) continue;
      this.volunteerOpsReconciling.add(op.opId);

      try {
        let parsed: any = null;
        try {
          parsed = JSON.parse(op.payloadJson || '{}');
        } catch {
          parsed = null;
        }
        if (!parsed || typeof parsed !== 'object') {
          toMarkApplied.push(op.opId);
          continue;
        }

        switch (op.actionType) {
          case 'timbratura': {
            const incomingRecord = parsed.record || parsed;
            if (incomingRecord && incomingRecord.id) {
              const currentList: any[] = Array.isArray(this.cloudState.timbrature) ? [...this.cloudState.timbrature] : [];
              const idx = currentList.findIndex((t: any) => t && String(t.id) === String(incomingRecord.id));
              if (idx >= 0) {
                currentList[idx] = { ...currentList[idx], ...incomingRecord };
              } else {
                currentList.unshift(incomingRecord);
              }
              this.cloudState.timbrature = currentList;
              try {
                localStorage.setItem('CROCE_ORO_TIMBRATURE', JSON.stringify(currentList));
              } catch {}
              this.scheduleShardWrite('timbrature', { timbrature: currentList });
              this.publishRaspberryBoardNow({ timbrature: currentList }, true).catch(() => {});
              this.emit('TIMBRATURE_UPDATED', {
                timbrature: currentList,
                messaggio: parsed.messaggio || `Timbratura registrata da ${op.volontarioNome}`,
              });
              appliedCount++;
            }
            break;
          }
          case 'mission_ack': {
            this.cloudState.letturaConfermata = true;
            this.scheduleShardWrite('mission', { letturaConfermata: true });
            this.emit('MISSION_READ_CONFIRMED', {
              codice: parsed.codice || this.cloudState.activeMission?.codice,
              volontarioNome: op.volontarioNome,
            });
            appliedCount++;
            break;
          }
          case 'mission_times': {
            const mergedTimes = mergeOperativeTimesImmutable(this.cloudState.operativeTimes, parsed.times || {});
            this.cloudState.operativeTimes = mergedTimes;
            this.scheduleShardWrite('mission', { operativeTimes: mergedTimes });
            const targetCodTimes = String(parsed.codice || this.cloudState.activeMission?.codice || '').trim();
            if (targetCodTimes) {
              const currArchList = Array.isArray(this.cloudState.serviziArchivio) ? this.cloudState.serviziArchivio : [];
              const idxArch = currArchList.findIndex((x: any) => x && x.codice === targetCodTimes);
              if (idxArch >= 0) {
                const targetItem = currArchList[idxArch];
                const isClosed =
                  !targetItem.inAttesaInizio &&
                  !targetItem.inAttesaKm &&
                  (Boolean(targetItem.tempi?.rientro) || Number(targetItem.kmFine || 0) > 0 || Boolean(targetItem.pdfBase64) || Boolean(targetItem.annullata));
                if (!isClosed && (mergedTimes?.partenza || targetItem.autonomoVolontario || targetItem.inAttesaInizio)) {
                  const updatedArchList = currArchList.map((x: any, idx: number) =>
                    idx === idxArch
                      ? {
                          ...x,
                          inAttesaInizio: Boolean(x.autonomoVolontario),
                          tempi: mergeOperativeTimesImmutable(x.tempi || {}, mergedTimes),
                        }
                      : x
                  );
                  this.cloudState.serviziArchivio = updatedArchList;
                  saveServiziArchivioToLocalStorage(updatedArchList);
                  this.scheduleShardWrite('servizi', { serviziArchivio: updatedArchList });
                  this.emit('SERVIZI_ARCHIVIO_UPDATED', {
                    serviziArchivio: updatedArchList,
                    codiciEliminati: this.cloudState.codiciEliminati || [],
                  });
                }
              } else if (
                this.cloudState.activeMission?.codice === targetCodTimes &&
                this.cloudState.activeMission?.autonomoVolontario
              ) {
                this.ensureAutonomousArchiveEntryFromMission(this.cloudState.activeMission, mergedTimes, op.volontarioNome, op.volontarioId);
              }
            }
            this.emit('OPERATIVE_TIMES_UPDATED', {
              times: mergedTimes,
              label: parsed.label || 'Aggiornamento Tempi',
              timeStr: parsed.timeStr || formatTimeItaly(),
              isRientro: Boolean(parsed.isRientro),
              codice: targetCodTimes,
            });
            appliedCount++;
            break;
          }
          case 'notifica_servizio_letta': {
            const incomingList = Array.isArray(parsed.notifiche) ? parsed.notifiche : [];
            if (incomingList.length > 0) {
              const merged = mergeNotificheServiziProgrammati(
                this.cloudState.notificheServiziProgrammati || loadNotificheServiziProgrammati(),
                incomingList
              );
              const ts = Math.max(
                Number(this.cloudState.notificheServiziProgrammatiUpdatedAt || 0),
                Number(parsed.updatedAt || Date.now())
              );
              this.cloudState.notificheServiziProgrammati = merged;
              this.cloudState.notificheServiziProgrammatiUpdatedAt = ts;
              applicaNotificheServiziProgrammatiDaSync(merged, ts);
              this.scheduleShardWrite('mission', {
                notificheServiziProgrammati: merged.slice(0, 60),
                notificheServiziProgrammatiUpdatedAt: ts,
              });
              this.writeRadioLiveStateToCloud('general');
              this.emit('NOTIFICHE_SERVIZI_PROGRAMMATI_UPDATED', {
                notifiche: merged,
                updatedAt: ts,
              });
              appliedCount++;
            }
            break;
          }
          case 'mission_km': {
            const nextMission = this.cloudState.activeMission
              ? {
                  ...this.cloudState.activeMission,
                  ...(parsed.kmInizio !== undefined ? { kmInizio: parsed.kmInizio } : {}),
                  ...(parsed.kmFine !== undefined ? { kmFine: parsed.kmFine } : {}),
                  ...(parsed.campiCompilatiDa
                    ? {
                        campiCompilatiDa: {
                          ...(this.cloudState.activeMission.campiCompilatiDa || {}),
                          ...parsed.campiCompilatiDa,
                        },
                      }
                    : {}),
                }
              : this.cloudState.activeMission;
            if (nextMission) {
              this.cloudState.activeMission = nextMission;
              this.scheduleShardWrite('mission', { activeMission: nextMission });
            }
            this.emit('KM_UPDATED', {
              kmInizio: parsed.kmInizio,
              kmFine: parsed.kmFine,
              messaggio: parsed.messaggio,
              campiCompilatiDa: parsed.campiCompilatiDa,
            });
            appliedCount++;
            break;
          }
          case 'mission_draft': {
            if (this.cloudState.activeMission) {
              const nextMission = {
                ...this.cloudState.activeMission,
                ...(parsed.manovreEffettuatePatologie !== undefined
                  ? { manovreEffettuatePatologie: parsed.manovreEffettuatePatologie }
                  : {}),
                ...(parsed.noteNonVet !== undefined ? { noteNonVet: parsed.noteNonVet } : {}),
                ...(parsed.convalidaCapoServizio ? { convalidaCapoServizio: parsed.convalidaCapoServizio } : {}),
                ...(parsed.presaVisioneCentraleAutonomo ? { presaVisioneCentraleAutonomo: parsed.presaVisioneCentraleAutonomo } : {}),
                ...(parsed.campiCompilatiDa
                  ? {
                      campiCompilatiDa: {
                        ...(this.cloudState.activeMission.campiCompilatiDa || {}),
                        ...parsed.campiCompilatiDa,
                      },
                    }
                  : {}),
              };
              this.cloudState.activeMission = nextMission;
              this.scheduleShardWrite('mission', { activeMission: nextMission });
            }
            this.emit('MISSION_DRAFT_UPDATED', parsed);
            appliedCount++;
            break;
          }
          case 'mission_autonomous': {
            const mission = parsed.mission || parsed;
            if (mission && mission.codice) {
              const kmInizioVal = String(mission.kmInizio ?? '');
              const mergedTimes = mergeOperativeTimesImmutable(
                this.cloudState.operativeTimes,
                mergeOperativeTimesImmutable(parsed.times || {}, parsed.archiveItem?.tempi || {})
              );
              this.cloudState.activeMission = mission;
              this.cloudState.letturaConfermata = true;
              if (Object.keys(mergedTimes).length > 0) {
                this.cloudState.operativeTimes = mergedTimes;
              }
              if (kmInizioVal) {
                this.cloudState.kmInizio = kmInizioVal;
              }
              this.scheduleShardWrite('mission', {
                activeMission: mission,
                letturaConfermata: true,
                ...(Object.keys(mergedTimes).length > 0 ? { operativeTimes: mergedTimes } : {}),
                ...(kmInizioVal ? { kmInizio: kmInizioVal } : {}),
              });
              // Inserisce o aggiorna la riga evidenziata in lilla (inAttesaInizio: true) nell'Archivio Fogli di Viaggio su Firestore
              const baseArchiveItem =
                parsed.archiveItem && parsed.archiveItem.codice === mission.codice
                  ? parsed.archiveItem
                  : this.buildAutonomousArchiveItem(mission, mergedTimes, op.volontarioNome, op.volontarioId);
              const enrichedArchiveItem = {
                ...baseArchiveItem,
                tempi: mergeOperativeTimesImmutable(baseArchiveItem.tempi || {}, mergedTimes),
              };
              const baseArch = Array.isArray(this.cloudState.serviziArchivio) ? this.cloudState.serviziArchivio : [];
              const codiciElim = Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : [];
              if (!codiciElim.includes(mission.codice)) {
                const existingIdx = baseArch.findIndex((x: any) => x && x.codice === mission.codice);
                let nextArch: any[] | null = null;
                if (existingIdx === -1) {
                  nextArch = [enrichedArchiveItem, ...baseArch];
                } else {
                  const currItem = baseArch[existingIdx];
                  const nextTempi = mergeOperativeTimesImmutable(currItem.tempi || {}, mergedTimes);
                  if (JSON.stringify(nextTempi) !== JSON.stringify(currItem.tempi || {})) {
                    nextArch = baseArch.map((x: any, idx: number) =>
                      idx === existingIdx ? { ...x, tempi: nextTempi } : x
                    );
                  }
                }
                if (nextArch) {
                  this.cloudState.serviziArchivio = nextArch;
                  saveServiziArchivioToLocalStorage(nextArch);
                  this.scheduleShardWrite('servizi', { serviziArchivio: nextArch });
                  this.emit('SERVIZI_ARCHIVIO_UPDATED', {
                    serviziArchivio: nextArch,
                    codiciEliminati: codiciElim,
                  });
                }
              }
              this.emit('MISSION_DISPATCHED', {
                mission,
                ringing: { active: false, source: '', soundType: 'telefono', timestamp: Date.now() },
                source: 'volunteer_op_autonomous',
              });
              if (Object.keys(mergedTimes).length > 0) {
                this.emit('OPERATIVE_TIMES_UPDATED', {
                  times: mergedTimes,
                  codice: mission.codice,
                  source: 'volunteer_op_autonomous',
                });
              }
              appliedCount++;
            }
            break;
          }
          case 'mission_clear': {
            const clearedCod = String(parsed.codice || '').trim();
            if (clearedCod) {
              this.clearPendingAutonomousMission(clearedCod);
            } else {
              this.clearPendingAutonomousMission();
            }
            const nextClosed = this.addCodiciServiziChiusi([clearedCod]);
            const curActiveCod = String(this.cloudState.activeMission?.codice || '').trim();
            const shouldClearActive = !clearedCod || !curActiveCod || curActiveCod === clearedCod;
            if (shouldClearActive) {
              this.cloudState.activeMission = null;
              this.cloudState.letturaConfermata = false;
              this.cloudState.operativeTimes = {};
              this.cloudState.datiDestinazione = null;
              this.cloudState.kmInizio = '';
              this.cloudState.kmFine = '';
              this.cloudState.ringing = { active: false, source: '', soundType: 'telefono', timestamp: Date.now() };
            }
            this.scheduleShardWrite('mission', {
              ...(shouldClearActive
                ? {
                    activeMission: null,
                    letturaConfermata: false,
                    operativeTimes: {},
                    datiDestinazione: null,
                    kmInizio: '',
                    kmFine: '',
                    ringing: { active: false, source: '', soundType: 'telefono', timestamp: Date.now() },
                  }
                : {}),
              codiciServiziChiusi: nextClosed,
            });
            this.writeRadioLiveStateToCloud('general');
            this.emit('MISSION_CLEARED', { forceClear: true, clearedCode: clearedCod || undefined });
            appliedCount++;
            break;
          }
          case 'volontario_profilo': {
            const targetVolId = String(parsed.volontarioId || op.volontarioId || '').trim();
            const fotoBase64 = typeof parsed.fotoBase64 === 'string' ? parsed.fotoBase64.trim() : '';
            const firmaBase64 = typeof parsed.firmaBase64 === 'string' ? parsed.firmaBase64.trim() : '';
            const fotoUpdatedAtMs = Number(parsed.fotoUpdatedAtMs || Date.now());
            const firmaUpdatedAtMs = Number(parsed.firmaUpdatedAtMs || Date.now());
            const hasValidFoto = fotoBase64.startsWith('data:image/') && fotoBase64.length >= 20;
            const hasValidFirma = firmaBase64.startsWith('data:image/') && firmaBase64.length >= 20;
            if (targetVolId && (hasValidFoto || hasValidFirma)) {
              const currentVols = Array.isArray(this.cloudState.volontari) ? [...this.cloudState.volontari] : [];
              const idxVol = currentVols.findIndex((v: any) => v && String(v.id || '').trim() === targetVolId);
              if (idxVol >= 0) {
                const targetV = currentVols[idxVol];
                const prevFotoTs = Number(targetV.fotoUpdatedAtMs || 0);
                const prevFirmaTs = Number(targetV.firmaUpdatedAtMs || 0);
                const applyFoto = hasValidFoto && fotoUpdatedAtMs >= prevFotoTs;
                const applyFirma = hasValidFirma && firmaUpdatedAtMs >= prevFirmaTs;
                if (applyFoto || applyFirma) {
                  const latestTs = Math.max(applyFoto ? fotoUpdatedAtMs : 0, applyFirma ? firmaUpdatedAtMs : 0, Date.now());
                  const updatedVols = currentVols.map((v: any, i: number) =>
                    i === idxVol
                      ? {
                          ...v,
                          ...(applyFoto ? { fotoBase64, fotoUpdatedAtMs } : {}),
                          ...(applyFirma ? { firmaBase64, hasFirma: true, firmaUpdatedAtMs } : {}),
                          updatedAt: new Date(latestTs).toISOString(),
                        }
                      : v
                  );
                  const deletedIds = normalizeDeletedIds(this.cloudState.volontariEliminatiIds);
                  this.cloudState.volontari = updatedVols;
                  this.scheduleShardWrite('volontari', {
                    volontari: updatedVols,
                    volontariEliminatiIds: deletedIds,
                  });
                  this.pushVolontariToExpressIfNeeded(updatedVols, deletedIds);
                  this.emit('VOLONTARI_UPDATED', {
                    volontari: updatedVols,
                    volontariEliminatiIds: deletedIds,
                  });
                  if (applyFirma) {
                    syncPublicVolunteerRosterFirestore(updatedVols, deletedIds).catch(() => {});
                  }
                  appliedCount++;
                }
              }
            }
            break;
          }
          case 'rifornimento': {
            const item = parsed.record || parsed;
            if (item && item.id) {
              const saved = aggiungiRifornimentoDaCodaVolontario(item, Date.now());
              this.cloudState.rifornimentiMezzi = saved.lista;
              this.cloudState.rifornimentiUpdatedAt = saved.updatedAt;
              this.scheduleShardWrite('config', {
                rifornimentiMezzi: saved.lista.slice(0, 180),
                rifornimentiUpdatedAt: saved.updatedAt,
              });
              this.emit('RIFORNIMENTI_MEZZI_UPDATED', {
                rifornimenti: saved.lista,
                lista: saved.lista,
                updatedAt: saved.updatedAt,
              });
              appliedCount++;
            }
            break;
          }
          case 'guasto': {
            const item = parsed.record || parsed;
            if (item && item.id) {
              const merged = mergeSegnalazioniGuastiCloud([item], Date.now());
              this.cloudState.segnalazioniGuastiMezzi = merged;
              this.cloudState.segnalazioniGuastiUpdatedAt = Date.now();
              this.scheduleShardWrite('magazzino', {
                segnalazioniGuastiMezzi: merged,
                segnalazioniGuastiUpdatedAt: this.cloudState.segnalazioniGuastiUpdatedAt,
              });
              this.emit('GUASTI_MEZZI_UPDATED', {
                guasti: merged,
                updatedAt: this.cloudState.segnalazioniGuastiUpdatedAt,
              });
              appliedCount++;
            }
            break;
          }
          case 'account_bloccato': {
            const volId = String(parsed.volontarioId || op.volontarioId || '').trim();
            const dataBlocco = String(parsed.dataBlocco || formatDateTimeItaly(undefined, false));
            const bloccoTs = typeof parsed.bloccoUpdatedAt === 'number' && parsed.bloccoUpdatedAt > 0
              ? parsed.bloccoUpdatedAt
              : Date.now();
            const currentVols = Array.isArray(this.cloudState.volontari) ? [...this.cloudState.volontari] : [];
            const idx = currentVols.findIndex((v: any) => v && v.id === volId);
            if (idx >= 0) {
              const targetVol = currentVols[idx];
              const lastUnlockTs = Number(targetVol.sbloccoUpdatedAt || 0);
              // Applica il blocco solo se non è già stato sbloccato successivamente dall'Amministratore/Presidente
              if (bloccoTs >= lastUnlockTs) {
                const updatedVols = currentVols.map((v: any, i: number) =>
                  i === idx
                    ? {
                        ...v,
                        tentativiErrati: 3,
                        bloccatoPerTentativi: true,
                        dataBlocco,
                        bloccoUpdatedAt: bloccoTs,
                      }
                    : v
                );
                const deletedIds = normalizeDeletedIds(this.cloudState.volontariEliminatiIds);
                this.cloudState.volontari = updatedVols;
                this.scheduleShardWrite('volontari', {
                  volontari: updatedVols,
                  volontariEliminatiIds: deletedIds,
                });
                syncPublicVolunteerRosterFirestore(updatedVols, deletedIds).catch(() => {});
                this.emit('VOLONTARI_UPDATED', {
                  volontari: updatedVols,
                  volontariEliminatiIds: deletedIds,
                });

                const nomeCompleto = `${targetVol.nome || ''} ${targetVol.cognome || ''}`.trim() || op.volontarioNome || 'Volontario';
                const qual = String(parsed.qualifica || targetVol.qualifica || 'Volontario');
                const notif = {
                  id: `blocco-${volId}-${bloccoTs}`,
                  orario: formatTimeItaly(),
                  messaggio: `🚨 ALLARME SICUREZZA: Il profilo ${nomeCompleto} (${qual}) ha inserito per 3 volte il PIN errato da smartphone (${dataBlocco})! Account BLOCCATO. Amministratore e Presidente possono decidere lo sblocco o il reset PIN.`,
                  tipo: 'allarme',
                };
                const existingNotifs = Array.isArray(this.cloudState.notifications) ? [...this.cloudState.notifications] : [];
                const nextNotifs = [...existingNotifs.slice(-199), notif];
                this.cloudState.notifications = nextNotifs;
                this.scheduleShardWrite('mission', { notifications: nextNotifs });
                this.emit('RADIO_NOTIFICATION', { notification: notif });
                appliedCount++;
              }
            }
            break;
          }
          case 'assemblea_voto': {
            const conv = Array.isArray(parsed.convocazioni) ? parsed.convocazioni : [];
            const sond = Array.isArray(parsed.sondaggi) ? parsed.sondaggi : [];
            if (conv.length > 0 || sond.length > 0) {
              const merged = mergeAssembleeSondaggiCloud({
                convocazioni: conv,
                sondaggi: sond,
                updatedAt: Date.now(),
              });
              this.cloudState.convocazioniAssemblee = merged.convocazioni;
              this.cloudState.sondaggiRapidi = merged.sondaggi;
              this.cloudState.assembleeSondaggiUpdatedAt = Date.now();
              this.scheduleShardWrite('config', {
                convocazioniAssemblee: merged.convocazioni,
                sondaggiRapidi: merged.sondaggi,
                assembleeSondaggiUpdatedAt: this.cloudState.assembleeSondaggiUpdatedAt,
              });
              this.emit('ASSEMBLEE_SONDAGGI_UPDATED', {
                convocazioni: merged.convocazioni,
                sondaggi: merged.sondaggi,
                updatedAt: this.cloudState.assembleeSondaggiUpdatedAt,
              });
              appliedCount++;
            }
            break;
          }
        }
        toMarkApplied.push(op.opId);
      } catch {
        toMarkApplied.push(op.opId);
      }
    }

    for (const opId of toMarkApplied) {
      await markVolunteerOpAppliedFirestore(opId).catch(() => {});
      this.volunteerOpsReconciling.delete(opId);
    }

    return appliedCount;
  }

  private syncRaspberryDevicesSafe(sediList: any[]): void {
    if (!this.firebaseSession.isAuthorized || !Array.isArray(sediList) || sediList.length === 0) return;
    const ensured = sediList.map((s: any) => ensureSedeRaspberryConfig(s));
    const sig = ensured
      .map(
        (s: any) =>
          `${s.id}:${s.raspberryCodiceHash || ''}:${s.raspberryNfcAttivo !== false ? '1' : '0'}:${s.coordinate?.lat ?? ''}:${s.coordinate?.lng ?? ''}`
      )
      .sort()
      .join('|');
    if (sig === this.lastSyncedRaspberryDevicesSig) return;
    this.lastSyncedRaspberryDevicesSig = sig;
    syncRaspberryDevicesFirestore(ensured).catch(() => {
      this.lastSyncedRaspberryDevicesSig = '';
    });
  }

  private async applyPendingRaspberryNfcCheckins(items: RaspberryNfcCheckinRecord[]): Promise<number> {
    this.pendingRaspberryNfcQueue = Array.isArray(items) ? items : [];
    if (!this.firebaseSession.isAuthorized || this.pendingRaspberryNfcQueue.length === 0) return 0;
    if (!this.cloudShardsReadyEmitted) return 0;

    let appliedCount = 0;
    const toMarkApplied: string[] = [];

    for (const item of this.pendingRaspberryNfcQueue) {
      if (!item?.checkinId || this.raspberryNfcReconciling.has(item.checkinId)) continue;
      this.raspberryNfcReconciling.add(item.checkinId);

      try {
        const sediList: any[] = Array.isArray(this.cloudState.sedi)
          ? this.cloudState.sedi.map((s: any) => ensureSedeRaspberryConfig(s))
          : [];
        const matchedSede = sediList.find((s: any) => {
          if (!s || String(s.id) !== String(item.sedeId)) return false;
          if (s.raspberryNfcAttivo === false) return false;
          const expectedHash =
            (typeof s.raspberryCodiceHash === 'string' && s.raspberryCodiceHash.trim().toLowerCase()) ||
            calcolaHashCodiceRaspberry(s.raspberryCodiceSede);
          return Boolean(expectedHash && expectedHash === String(item.verifyingCodeHash || '').trim().toLowerCase());
        });

        if (!matchedSede) {
          toMarkApplied.push(item.checkinId);
          continue;
        }

        const volsList: any[] = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
        const matchedVol =
          volsList.find((v: any) => v && String(v.id) === String(item.volontarioId)) ||
          volsList.find(
            (v: any) =>
              v &&
              `${v.nome || ''} ${v.cognome || ''}`.trim().toLowerCase() ===
                String(item.volontarioNome || '').trim().toLowerCase()
          );

        const volPayload = matchedVol
          ? {
              id: String(matchedVol.id),
              nome: String(matchedVol.nome || ''),
              cognome: String(matchedVol.cognome || ''),
              qualifica: String(matchedVol.qualifica || item.qualifica || 'Volontario'),
            }
          : {
              id: String(item.volontarioId),
              nome: String(item.volontarioNome || 'Volontario'),
              cognome: '',
              qualifica: String(item.qualifica || 'Volontario'),
            };

        const currentList: any[] = Array.isArray(this.cloudState.timbrature)
          ? [...this.cloudState.timbrature]
          : [];

        const esito = costruisciTimbraturaNfcDaSede({
          volontario: volPayload,
          sede: matchedSede,
          timbratureEsistenti: currentList,
          forcedTipo: item.tipo === 'entrata' || item.tipo === 'uscita' ? item.tipo : undefined,
          forcedData: item.data || undefined,
          forcedOrario: item.orario || undefined,
          raspberryCodiceMascherato: maskCodiceRaspberry(matchedSede.raspberryCodiceSede),
          checkinId: item.checkinId,
        });

        this.cloudState.timbrature = esito.listaAggiornata;
        try {
          localStorage.setItem('CROCE_ORO_TIMBRATURE', JSON.stringify(esito.listaAggiornata));
          localStorage.setItem('CROCE_ORO_TIMBRATURE_VOLONTARI', JSON.stringify(esito.listaAggiornata));
        } catch {}

        this.scheduleShardWrite('timbrature', { timbrature: esito.listaAggiornata });
        this.publishRaspberryBoardNow({ timbrature: esito.listaAggiornata }, true).catch(() => {});
        this.emit('TIMBRATURE_UPDATED', {
          timbrature: esito.listaAggiornata,
          messaggio: esito.messaggio,
        });

        const notif = {
          id: `rnfc-notif-${item.checkinId}`,
          orario: formatTimeItaly(),
          messaggio: esito.messaggio,
          tipo: 'sistema',
        };
        const existingNotifs = Array.isArray(this.cloudState.notifications)
          ? [...this.cloudState.notifications]
          : [];
        if (!existingNotifs.some((n: any) => n && n.id === notif.id)) {
          const nextNotifs = [...existingNotifs.slice(-199), notif];
          this.cloudState.notifications = nextNotifs;
          this.scheduleShardWrite('mission', { notifications: nextNotifs });
          this.emit('RADIO_NOTIFICATION', { notification: notif });
        }

        appliedCount++;
        toMarkApplied.push(item.checkinId);
      } catch {
        toMarkApplied.push(item.checkinId);
      }
    }

    for (const checkinId of toMarkApplied) {
      await markRaspberryNfcCheckinAppliedFirestore(checkinId).catch(() => {});
      this.raspberryNfcReconciling.delete(checkinId);
    }

    return appliedCount;
  }

  public async fetchBachecaPostMedia(postId: string): Promise<BachecaMediaRecord | null> {
    const cleanId = String(postId || '').trim();
    if (!cleanId) return null;
    if (this.bachecaMediaCache.has(cleanId)) {
      return this.bachecaMediaCache.get(cleanId) || null;
    }
    const media = await fetchBachecaMediaFirestore(cleanId);
    this.bachecaMediaCache.set(cleanId, media);
    return media;
  }

  private async applyPendingBachecaAcks(acks: BachecaAckRecord[]) {
    this.pendingBachecaAcksQueue = Array.isArray(acks) ? acks : [];
    if (!this.firebaseSession.isAuthorized || this.pendingBachecaAcksQueue.length === 0) return;
    if (!this.shardLoadedFromCloud['bacheca']) return;

    const currentBacheca = Array.isArray(this.cloudState.bacheca) ? this.cloudState.bacheca : [];
    if (currentBacheca.length === 0) return;

    let updatedBacheca = currentBacheca;
    let changed = false;
    const toMarkApplied: string[] = [];

    for (const ack of this.pendingBachecaAcksQueue) {
      if (!ack?.ackId || this.bachecaAcksReconciling.has(ack.ackId)) continue;
      this.bachecaAcksReconciling.add(ack.ackId);

      const postIdx = updatedBacheca.findIndex((c: any) => c && String(c.id) === String(ack.postId));
      if (postIdx === -1) {
        this.bachecaAcksReconciling.delete(ack.ackId);
        continue;
      }

      const post = updatedBacheca[postIdx];
      const existingPrese: any[] = Array.isArray(post.preseVisione) ? post.preseVisione : [];
      const alreadyRecorded = existingPrese.some(
        (p: any) =>
          (p?.volontarioId && String(p.volontarioId) === String(ack.volontarioId)) ||
          (p?.volontarioNome &&
            String(p.volontarioNome).trim().toLowerCase() === String(ack.volontarioNome).trim().toLowerCase())
      );

      if (!alreadyRecorded) {
        const nowTs = Date.now();
        const nuovaConferma = {
          volontarioId: ack.volontarioId,
          volontarioNome: ack.volontarioNome,
          sezione: ack.sezione || undefined,
          dataOra: ack.dataOra || formatDateTimeItaly(),
          timestamp: nowTs,
        };
        updatedBacheca = updatedBacheca.map((c: any, idx: number) =>
          idx === postIdx
            ? { ...c, preseVisione: [...existingPrese, nuovaConferma], updatedAt: nowTs }
            : c
        );
        changed = true;
      }
      toMarkApplied.push(ack.ackId);
    }

    if (changed) {
      this.cloudState.bacheca = updatedBacheca;
      try {
        localStorage.setItem('CROCE_ORO_BACHECA_COMUNICAZIONI', JSON.stringify(updatedBacheca));
      } catch {}
      this.emit('BACHECA_UPDATED', {
        bacheca: updatedBacheca,
        bachecaEliminatiIds: Array.isArray(this.cloudState.bachecaEliminatiIds)
          ? this.cloudState.bachecaEliminatiIds
          : [],
        notificheBachecaRecenti: Array.isArray(this.cloudState.notificheBachecaRecenti)
          ? this.cloudState.notificheBachecaRecenti
          : [],
      });
      this.send('UPDATE_BACHECA', {
        bacheca: updatedBacheca,
        bachecaEliminatiIds: Array.isArray(this.cloudState.bachecaEliminatiIds)
          ? this.cloudState.bachecaEliminatiIds
          : [],
      });
      this.publishRaspberryBoardNow({ bacheca: updatedBacheca }, true).catch(() => {});
    }

    for (const ackId of toMarkApplied) {
      await markBachecaAckAppliedFirestore(ackId).catch(() => {});
      this.bachecaAcksReconciling.delete(ackId);
    }
  }

  private async applyPendingBachecaInteractions(interactions: BachecaInteractionRecord[]) {
    this.pendingBachecaInteractionsQueue = Array.isArray(interactions) ? interactions : [];
    if (!this.firebaseSession.isAuthorized || this.pendingBachecaInteractionsQueue.length === 0) return;
    if (!this.shardLoadedFromCloud['bacheca']) return;

    const currentBacheca = Array.isArray(this.cloudState.bacheca) ? this.cloudState.bacheca : [];
    if (currentBacheca.length === 0) return;

    let updatedBacheca = currentBacheca;
    let changed = false;
    const toMarkApplied: string[] = [];
    const commentNotificationsToSend: Array<{
      notifica: any;
      postSnapshot: any;
      autoreCommentoId: string;
    }> = [];

    for (const item of this.pendingBachecaInteractionsQueue) {
      if (!item?.interactionId || this.bachecaInteractionsReconciling.has(item.interactionId)) continue;
      this.bachecaInteractionsReconciling.add(item.interactionId);

      const postIdx = updatedBacheca.findIndex((c: any) => c && String(c.id) === String(item.postId));
      if (postIdx === -1) {
        this.bachecaInteractionsReconciling.delete(item.interactionId);
        continue;
      }

      const post = updatedBacheca[postIdx];
      const nowTs = Date.now();
      const volId = String(item.volontarioId || '').trim();
      const volNome = String(item.volontarioNome || 'Volontario').trim();
      const volNomeNorm = volNome.toLowerCase();

      if (item.actionType === 'comment') {
        const existingCommenti: any[] = Array.isArray(post.commenti) ? post.commenti : [];
        const commId = item.commentId || `comm-${item.interactionId}`;
        const alreadyExists = existingCommenti.some((cm: any) => cm && String(cm.id) === commId);
        if (!alreadyExists && item.testo) {
          const regole = getRegoleBachecaInterazioni();
          const accountReali = costruisciListaAccountMenzionabili(
            Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [],
            { includiTutti: false }
          );
          const menzioni = estraiMenzioniDalTesto(item.testo, accountReali, {
            consentiTagAccount: regole.tagAccount,
            consentiTagTutti: regole.tagTutti,
          });
          const parentComment = item.parentCommentId
            ? existingCommenti.find((cm: any) => cm && String(cm.id) === String(item.parentCommentId))
            : undefined;
          const replyTargetId = parentComment?.autoreId ? String(parentComment.autoreId).trim() : '';
          const replyTargetNome = String(item.parentAutoreNome || parentComment?.autoreNome || '').trim();

          const createdMs = typeof item.createdAt?.toMillis === 'function' ? item.createdAt.toMillis() : nowTs;
          const nuovoCommento = {
            id: commId,
            postPadreId: post.id,
            ...(item.parentCommentId ? { rispostaACommentoId: item.parentCommentId } : {}),
            ...(replyTargetNome ? { rispostaANominativo: replyTargetNome } : {}),
            ...(replyTargetId ? { rispostaAAutoreId: replyTargetId } : {}),
            autoreId: volId,
            autoreNome: volNome,
            autoreRuolo: item.volontarioRuolo || 'Volontario',
            testo: item.testo,
            dataOra: item.dataOra || formatDateTimeItaly(undefined, false),
            timestamp: createdMs,
            likes: [],
            ...(menzioni.menzionatiIds.length > 0 ? { menzioniIds: menzioni.menzionatiIds } : {}),
            ...(menzioni.menzionatiNomi.length > 0 ? { menzioniNomi: menzioni.menzionatiNomi } : {}),
            ...(menzioni.taggaTutti ? { taggaTutti: true } : {}),
          };
          const nextCommenti = [...existingCommenti, nuovoCommento];
          const nextPost = { ...post, commenti: nextCommenti, updatedAt: nowTs };
          updatedBacheca = updatedBacheca.map((c: any, idx: number) => (idx === postIdx ? nextPost : c));
          changed = true;

          // Destinatari deduplicati in base alle regole Impostazioni • Bacheca
          const destNomiSet = new Set<string>();
          const destIdsSet = new Set<string>();
          const aggiungiDest = (id?: string, nome?: string) => {
            const cId = String(id || '').trim();
            const cNome = String(nome || '').trim();
            if (cId && volId && cId === volId) return;
            if (!cId && cNome && cNome.toLowerCase() === volNomeNorm) return;
            if (cId && cId !== volId) destIdsSet.add(cId);
            if (cNome && cNome.toLowerCase() !== volNomeNorm) destNomiSet.add(cNome);
          };

          if (regole.notifAutoreCommentiLike) {
            aggiungiDest(post.autoreId, post.autore);
          }
          if (regole.notifMenzioniRisposte && item.parentCommentId) {
            aggiungiDest(replyTargetId, replyTargetNome);
          }
          if (regole.notifMenzioniRisposte && regole.tagAccount) {
            menzioni.menzionatiIds.forEach((id) => aggiungiDest(id, undefined));
            menzioni.menzionatiNomi.forEach((n) => aggiungiDest(undefined, n));
          }

          const hasTagSingolo = regole.notifMenzioniRisposte && menzioni.menzionatiNomi.length > 0;
          const hasTagTutti = regole.notifMenzioniRisposte && regole.tagTutti && menzioni.taggaTutti;

          if (destIdsSet.size > 0 || destNomiSet.size > 0 || hasTagTutti) {
            const preview = item.testo.substring(0, 90);
            const sottoTipo = hasTagTutti
              ? 'menzione_tutti'
              : hasTagSingolo
              ? 'menzione'
              : item.parentCommentId
              ? 'risposta'
              : 'commento';
            const messaggioNotif = hasTagTutti
              ? `${volNome} ha taggato @tutti su "${post.titolo}": "${preview}"`
              : hasTagSingolo
              ? `${volNome} ha taggato ${menzioni.menzionatiNomi.map((n) => `@${n}`).join(', ')} su "${post.titolo}": "${preview}"`
              : item.parentCommentId
              ? `${volNome} ha risposto a ${replyTargetNome || 'un commento'} su "${post.titolo}": "${preview}"`
              : `Nuovo commento di ${volNome} su "${post.titolo}": "${preview}"`;

            const notifPayload = {
              id: `bacheca-comm-${commId}`,
              tipo: 'nuovo_commento' as const,
              sottoTipo,
              postId: post.id,
              postTitolo: post.titolo,
              autoreCommento: volNome,
              autoreCommentoId: volId,
              testoCommento: item.testo,
              menzioniIds: menzioni.menzionatiIds.filter((id) => id !== volId),
              menzioniNomi: menzioni.menzionatiNomi.filter((n) => n.toLowerCase() !== volNomeNorm),
              taggaTutti: hasTagTutti,
              rispostaAAutoreId: replyTargetId && replyTargetId !== volId ? replyTargetId : undefined,
              rispostaAAutoreNome:
                replyTargetNome && replyTargetNome.toLowerCase() !== volNomeNorm ? replyTargetNome : undefined,
              sezioneTargetId: String(post.sezioneTargetId || 'tutte'),
              destinatariVolontariNomi: Array.from(destNomiSet),
              destinatariVolontariIds: Array.from(destIdsSet),
              createdAt: createdMs,
              messaggio: messaggioNotif,
            };
            commentNotificationsToSend.push({
              notifica: notifPayload,
              postSnapshot: nextPost,
              autoreCommentoId: volId,
            });
          }
        }
      } else if (item.actionType === 'like_post' || item.actionType === 'unlike_post') {
        const likes: string[] = Array.isArray(post.likes) ? post.likes : [];
        const hasLike = likes.some(
          (u) => String(u) === volId || String(u).trim().toLowerCase() === volNomeNorm
        );
        if (item.actionType === 'like_post' && !hasLike) {
          const nextPost = { ...post, likes: [...likes, volId || volNome], updatedAt: nowTs };
          updatedBacheca = updatedBacheca.map((c: any, idx: number) =>
            idx === postIdx ? nextPost : c
          );
          changed = true;

          const regole = getRegoleBachecaInterazioni();
          const isSelfPost =
            (post.autoreId && volId && String(post.autoreId) === volId) ||
            (post.autore && String(post.autore).trim().toLowerCase() === volNomeNorm);
          if (regole.notifAutoreCommentiLike && !isSelfPost && (post.autoreId || post.autore)) {
            const likeNotif = {
              id: `bacheca-like-${post.id}-${volId || volNomeNorm}-${nowTs}`,
              tipo: 'nuovo_like_post' as const,
              sottoTipo: 'like_post' as const,
              postId: post.id,
              postTitolo: post.titolo,
              autoreLike: volNome,
              autoreLikeId: volId,
              destinatariVolontariIds: post.autoreId ? [String(post.autoreId)] : [],
              destinatariVolontariNomi: post.autore ? [String(post.autore).trim()] : [],
              soloInApp: true,
              createdAt: nowTs,
              messaggio: `${volNome} ha messo Mi piace al tuo post "${post.titolo}".`,
            };
            commentNotificationsToSend.push({
              notifica: likeNotif,
              postSnapshot: nextPost,
              autoreCommentoId: volId,
            });
          }
        } else if (item.actionType === 'unlike_post' && hasLike) {
          updatedBacheca = updatedBacheca.map((c: any, idx: number) =>
            idx === postIdx
              ? {
                  ...c,
                  likes: likes.filter((u) => String(u) !== volId && String(u).trim().toLowerCase() !== volNomeNorm),
                  updatedAt: nowTs,
                }
              : c
          );
          changed = true;
        }
      } else if ((item.actionType === 'like_comment' || item.actionType === 'unlike_comment') && item.commentId) {
        const commenti: any[] = Array.isArray(post.commenti) ? post.commenti : [];
        let commChanged = false;
        const nextCommenti = commenti.map((cm: any) => {
          if (!cm || String(cm.id) !== String(item.commentId)) return cm;
          const cLikes: string[] = Array.isArray(cm.likes) ? cm.likes : [];
          const hasLike = cLikes.some(
            (u) => String(u) === volId || String(u).trim().toLowerCase() === volNomeNorm
          );
          if (item.actionType === 'like_comment' && !hasLike) {
            commChanged = true;
            return { ...cm, likes: [...cLikes, volId || volNome] };
          }
          if (item.actionType === 'unlike_comment' && hasLike) {
            commChanged = true;
            return {
              ...cm,
              likes: cLikes.filter((u) => String(u) !== volId && String(u).trim().toLowerCase() !== volNomeNorm),
            };
          }
          return cm;
        });
        if (commChanged) {
          updatedBacheca = updatedBacheca.map((c: any, idx: number) =>
            idx === postIdx ? { ...c, commenti: nextCommenti, updatedAt: nowTs } : c
          );
          changed = true;
        }
      }

      toMarkApplied.push(item.interactionId);
    }

    if (changed) {
      this.cloudState.bacheca = updatedBacheca;
      try {
        localStorage.setItem('CROCE_ORO_BACHECA_COMUNICAZIONI', JSON.stringify(updatedBacheca));
      } catch {}
      this.emit('BACHECA_UPDATED', {
        bacheca: updatedBacheca,
        bachecaEliminatiIds: Array.isArray(this.cloudState.bachecaEliminatiIds)
          ? this.cloudState.bachecaEliminatiIds
          : [],
        notificheBachecaRecenti: Array.isArray(this.cloudState.notificheBachecaRecenti)
          ? this.cloudState.notificheBachecaRecenti
          : [],
      });
      this.send('UPDATE_BACHECA', {
        bacheca: updatedBacheca,
        bachecaEliminatiIds: Array.isArray(this.cloudState.bachecaEliminatiIds)
          ? this.cloudState.bachecaEliminatiIds
          : [],
      });
      const pubPromise = this.publishRaspberryBoardNow({ bacheca: updatedBacheca }, true).catch(() => false);

      for (const entry of commentNotificationsToSend) {
        const notif = entry.notifica;
        // Notifica in-app immediata anche sulla Centrale Operativa / Admin
        this.emit('NOTIFICA_BACHECA', {
          notifica: notif,
          notificheBachecaRecenti: Array.isArray(this.cloudState.notificheBachecaRecenti)
            ? this.cloudState.notificheBachecaRecenti
            : [],
        });
        this.send('NOTIFICA_BACHECA', { notifica: notif });

        const p = entry.postSnapshot;
        const postPreview = p
          ? {
              id: String(p.id),
              titolo: String(p.titolo || '').slice(0, 200),
              contenuto: String(p.contenuto || '').slice(0, 600),
              sezioneTargetId: String(p.sezioneTargetId || 'tutte'),
              sezioneTargetNome: String(p.sezioneTargetNome || 'Tutte le Sezioni Territoriali'),
              priorita: String(p.priorita || 'Ordinaria'),
              categoria: String(p.categoria || 'Comunicazione Generale'),
              dataPubblicazione: String(p.dataPubblicazione || ''),
              oraPubblicazione: String(p.oraPubblicazione || ''),
              autore: String(p.autore || 'Direzione'),
              attiva: true,
              evidenziata: Boolean(p.evidenziata),
              richiedePresaVisione: Boolean(p.richiedePresaVisione),
              updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
            }
          : undefined;

        if (notif.soloInApp || notif.tipo === 'nuovo_like_post') continue;

        Promise.race([
          pubPromise,
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5000)),
        ])
          .then(() =>
            this.sendBachecaWebPush({
              tipo: 'nuovo_commento',
              postId: String(notif.postId || ''),
              titolo: String(notif.postTitolo || 'Bacheca'),
              body: String(notif.messaggio || ''),
              sezioneTargetId: String(notif.sezioneTargetId || 'tutte'),
              autoreCommento: String(notif.autoreCommento || 'Volontario'),
              autoreCommentoId: entry.autoreCommentoId,
              destinatariVolontariIds: notif.destinatariVolontariIds,
              destinatariVolontariNomi: notif.destinatariVolontariNomi,
              taggaTutti: Boolean(notif.taggaTutti),
              postPreview,
              excludeSelfEndpoint: false,
            })
          )
          .catch(() => {});
      }
    }

    for (const intId of toMarkApplied) {
      await markBachecaInteractionAppliedFirestore(intId).catch(() => {});
      this.bachecaInteractionsReconciling.delete(intId);
    }
  }

  private attachFirestoreShardListeners() {
    this.detachFirestoreShardListeners();

    ALL_SHARD_IDS.forEach((shardId) => {
      const wasLoadedBefore = { done: false };
      const unsub = listenShardDoc(
        shardId,
        (exists, docData, fromLocalPendingWrite) => {
          const isFirstSnapshot = !wasLoadedBefore.done;
          wasLoadedBefore.done = true;

          if (!this.firestoreActive) {
            this.firestoreActive = true;
            this.lastError = null;
            this.recomputeConnectionStatus();
          }
          this.shardLoadedFromCloud[shardId] = true;
          this.shardExists[shardId] = exists;

          if (exists && docData) {
            const incomingVer = typeof docData.version === 'number' ? docData.version : 1;
            const payload = docData.payload && typeof docData.payload === 'object' ? docData.payload : {};
            const hasDirtyLocal = Boolean(this.dirtyLocalShards[shardId]);
            const hadPendingWrite = (isFirstSnapshot && this.pendingInitialWrites.has(shardId)) || hasDirtyLocal;
            if (isFirstSnapshot && this.pendingInitialWrites.has(shardId)) {
              this.pendingInitialWrites.delete(shardId);
            }
            if (hasDirtyLocal) {
              this.hydrateDirtyShardFromLocalStorage(shardId);
            }

            if (incomingVer > this.shardVersions[shardId]) {
              this.shardVersions[shardId] = incomingVer;
            }

            if (hadPendingWrite) {
              // Se l'utente aveva già creato/modificato un record prima del primo snapshot Firestore,
              // fonde in modo non distruttivo invece di scartare la modifica locale e pubblica su cloud
              if (shardId === 'volontari' && Array.isArray(payload.volontari)) {
                const deletedIds = normalizeDeletedIds([
                  ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
                  ...(Array.isArray(payload.volontariEliminatiIds) ? payload.volontariEliminatiIds : []),
                ]);
                const localVols = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
                const merged = mergeVolontariListsSafe(payload.volontari, localVols, deletedIds);
                this.cloudState.volontariEliminatiIds = deletedIds;
                this.applyCloudShardPayload('volontari', { ...payload, volontari: merged, volontariEliminatiIds: deletedIds }, false);
              } else if (shardId === 'bacheca' && Array.isArray(payload.bacheca)) {
                const deletedIds = normalizeDeletedIds([
                  ...(Array.isArray(this.cloudState.bachecaEliminatiIds) ? this.cloudState.bachecaEliminatiIds : []),
                  ...(Array.isArray(payload.bachecaEliminatiIds) ? payload.bachecaEliminatiIds : []),
                ]);
                const localBacheca = Array.isArray(this.cloudState.bacheca) ? this.cloudState.bacheca : [];
                const merged = mergeComunicazioniBachecaSafe(payload.bacheca, localBacheca, deletedIds);
                this.cloudState.bachecaEliminatiIds = deletedIds;
                this.applyCloudShardPayload('bacheca', { ...payload, bacheca: merged, bachecaEliminatiIds: deletedIds }, false);
              } else if (shardId === 'servizi') {
                const mergedCodiciElim = Array.from(
                  new Set([
                    ...(Array.isArray(payload.codiciEliminati) ? payload.codiciEliminati : []),
                    ...(Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : []),
                  ].filter(Boolean))
                );
                const cloudServizi = Array.isArray(payload.serviziArchivio) ? payload.serviziArchivio : [];
                const localServizi = Array.isArray(this.cloudState.serviziArchivio)
                  ? this.cloudState.serviziArchivio
                  : [];
                const mergedServizi = mergeServiziArchivioSafe(cloudServizi, localServizi, mergedCodiciElim);
                const pickNonEmptyArray = (key: string) => {
                  const localArr = Array.isArray(this.cloudState[key]) ? this.cloudState[key] : null;
                  const cloudArr = Array.isArray(payload[key]) ? payload[key] : null;
                  if (localArr && localArr.length > 0) return localArr;
                  if (cloudArr && cloudArr.length > 0) return cloudArr;
                  return localArr ?? cloudArr ?? [];
                };
                const mergeNoteDiDebitoSafe = (cloudNotes: any[], localNotes: any[]): any[] => {
                  const MOCK_ND_IDS = new Set(['nd-001', 'nd-002', 'nd-003']);
                  const map = new Map<string, any>();
                  const put = (item: any, preferNew: boolean) => {
                    if (!item || typeof item !== 'object') return;
                    const key = String(item.id || item.numeroProgressivo || '').trim();
                    if (!key) return;
                    const existing = map.get(key);
                    if (!existing) {
                      map.set(key, item);
                      return;
                    }
                    const existingIsMock = MOCK_ND_IDS.has(String(existing.id || '').trim());
                    const itemIsMock = MOCK_ND_IDS.has(String(item.id || '').trim());
                    if (existingIsMock && !itemIsMock) {
                      map.set(key, item);
                      return;
                    }
                    if (!existingIsMock && itemIsMock) return;
                    if (preferNew) map.set(key, { ...existing, ...item });
                  };
                  for (const n of cloudNotes) put(n, false);
                  for (const n of localNotes) put(n, true);
                  const merged = Array.from(map.values());
                  // Se esistono note reali con stesso numeroProgressivo di una nota demo, rimuove la demo duplicata
                  const realProgressivi = new Set(
                    merged
                      .filter((n) => !MOCK_ND_IDS.has(String(n?.id || '').trim()))
                      .map((n) => String(n?.numeroProgressivo || '').trim().toUpperCase())
                      .filter(Boolean)
                  );
                  return merged.filter((n) => {
                    const id = String(n?.id || '').trim();
                    const num = String(n?.numeroProgressivo || '').trim().toUpperCase();
                    if (MOCK_ND_IDS.has(id) && num && realProgressivi.has(num)) return false;
                    return true;
                  });
                };
                const mergeRicevuteContabilitaSafe = (cloudRic: any[], localRic: any[]): any[] => {
                  const map = new Map<string, any>();
                  const put = (item: any, preferNew: boolean) => {
                    if (!item || typeof item !== 'object') return;
                    const key = String(item.id || item.numeroProgressivo || '').trim();
                    if (!key) return;
                    const existing = map.get(key);
                    if (!existing) {
                      map.set(key, item);
                      return;
                    }
                    if (preferNew) map.set(key, { ...existing, ...item });
                  };
                  for (const r of cloudRic) put(r, false);
                  for (const r of localRic) put(r, true);
                  return Array.from(map.values());
                };
                const mergedPayload = {
                  ...payload,
                  serviziArchivio: mergedServizi,
                  codiciEliminati: mergedCodiciElim,
                  serviziCestino: Array.isArray(payload.serviziCestino)
                    ? payload.serviziCestino
                    : (Array.isArray(this.cloudState.serviziCestino) ? this.cloudState.serviziCestino : []),
                  corsiFormazione: pickNonEmptyArray('corsiFormazione'),
                  noteDiDebito: mergeNoteDiDebitoSafe(
                    Array.isArray(payload.noteDiDebito) ? payload.noteDiDebito : [],
                    Array.isArray(this.cloudState.noteDiDebito) ? this.cloudState.noteDiDebito : []
                  ),
                  ricevuteContabilita: mergeRicevuteContabilitaSafe(
                    Array.isArray(payload.ricevuteContabilita) ? payload.ricevuteContabilita : [],
                    Array.isArray(this.cloudState.ricevuteContabilita) ? this.cloudState.ricevuteContabilita : []
                  ),
                  tessereAssociative: pickNonEmptyArray('tessereAssociative'),
                  altreEntrateUscite: pickNonEmptyArray('altreEntrateUscite'),
                  costiGestione: pickNonEmptyArray('costiGestione'),
                };
                this.applyCloudShardPayload('servizi', mergedPayload, false);
              } else {
                // Non sovrascrivere mai array cloud popolati con array locali vuoti (es. da boot Express vuoto)
                const mergedGeneric: Record<string, any> = { ...payload };
                for (const [k, v] of Object.entries(this.cloudState)) {
                  if (v === undefined) continue;
                  if (Array.isArray(v) && v.length === 0 && Array.isArray(payload[k]) && payload[k].length > 0) {
                    continue;
                  }
                  mergedGeneric[k] = v;
                }
                this.applyCloudShardPayload(shardId, mergedGeneric, false);
              }
              if (!this.dirtyLocalShards[shardId] && !this.firestoreFlushInFlight[shardId]) {
                this.firestoreFlushInFlight[shardId] = true;
                this.flushShardToFirestore(shardId)
                  .catch((err) => {
                    this.lastError = err?.message || `Errore sync ${shardId}`;
                  })
                  .finally(() => {
                    this.firestoreFlushInFlight[shardId] = false;
                  });
              }
            } else if (!fromLocalPendingWrite || isFirstSnapshot) {
              this.applyCloudShardPayload(shardId, payload, !isFirstSnapshot && !fromLocalPendingWrite);
              if (shardId === 'config' && !fromLocalPendingWrite && !this.dirtyLocalShards['config']) {
                this.lastSyncedConfigPayloadSig = computeConfigPayloadSignature(payload);
              }
            }
            if (shardId === 'bacheca') {
              if (this.pendingBachecaAcksQueue.length > 0) {
                this.applyPendingBachecaAcks(this.pendingBachecaAcksQueue).catch(() => {});
              }
              if (this.pendingBachecaInteractionsQueue.length > 0) {
                this.applyPendingBachecaInteractions(this.pendingBachecaInteractionsQueue).catch(() => {});
              }
            }
          } else if (!exists && isFirstSnapshot && this.pendingInitialWrites.has(shardId)) {
            // Shard ancora vuoto su Firestore e scrittura locale in attesa: ora si può inizializzare
            this.pendingInitialWrites.delete(shardId);
            this.flushShardToFirestore(shardId).catch((err) => {
              this.lastError = err?.message || `Errore sync ${shardId}`;
            });
          }

          if (!this.cloudShardsReadyEmitted && ALL_SHARD_IDS.every((id) => this.shardLoadedFromCloud[id])) {
            this.cloudShardsReadyEmitted = true;
            // Disconnette i listener pubblici ridondanti ora che tutti gli shard privati live sono attivi
            this.detachRedundantPublicListenersAfterAuth();
            if (typeof window !== 'undefined' && !isProtectedAiStudioHost(window.location.origin) && !this.cloudState.publicAppUrl) {
              const pubOrigin = saveConfiguredPublicUrlLocal(window.location.origin);
              if (pubOrigin) {
                this.scheduleShardWrite('config', { publicAppUrl: pubOrigin });
              }
            }
            // Evita di riscrivere i mirror pubblici (public_roster / public_board / public_raspberry) ad ogni reload PC:
            // vengono già aggiornati automaticamente quando uno shard viene realmente modificato e salvato.
            if (this.pendingBachecaAcksQueue.length > 0) {
              this.applyPendingBachecaAcks(this.pendingBachecaAcksQueue).catch(() => {});
            }
            if (this.pendingBachecaInteractionsQueue.length > 0) {
              this.applyPendingBachecaInteractions(this.pendingBachecaInteractionsQueue).catch(() => {});
            }
            if (this.pendingVolunteerOpsQueue.length > 0) {
              this.applyPendingVolunteerOps(this.pendingVolunteerOpsQueue).catch(() => {});
            }
            // Assicura che ogni sede abbia il proprio codice univoco Raspberry e sincronizza il registro raspberry_devices
            if (Array.isArray(this.cloudState.sedi) && this.cloudState.sedi.length > 0) {
              let changedSediRpi = false;
              const ensuredSedi = this.cloudState.sedi.map((s: any) => {
                const next = ensureSedeRaspberryConfig(s);
                if (next !== s) changedSediRpi = true;
                return next;
              });
              if (changedSediRpi) {
                this.cloudState.sedi = ensuredSedi;
                try {
                  localStorage.setItem('CROCE_ORO_SEDI_COMPLETE', JSON.stringify(ensuredSedi));
                } catch {}
                this.scheduleShardWrite('config', { sedi: ensuredSedi });
                this.publishRaspberryBoardNow({ sedi: ensuredSedi }, false).catch(() => {});
              }
              this.syncRaspberryDevicesSafe(ensuredSedi);
            }
            if (this.pendingRaspberryNfcQueue.length > 0) {
              this.applyPendingRaspberryNfcCheckins(this.pendingRaspberryNfcQueue).catch(() => {});
            }
            // Se c'erano modifiche locali salvate prima del login cloud, caricale subito sul cloud senza sovrascriverle
            if (Object.keys(this.dirtyLocalShards).length > 0) {
              void this.retryDirtyLocalShards();
            }
            // Invia eventuali nuove voci di audit log create offline prima dell'accesso cloud
            this.uploadPendingAuditLogEntries(getAuditLogEntries()).catch(() => {});
            this.emit('cloud_shards_ready', { shardExists: { ...this.shardExists } });
          }
        },
        (err) => {
          console.warn(`[Realtime] Errore listener Firestore (${shardId}):`, err?.message);
          this.lastError = err?.message || 'Errore lettura Cloud Firestore';
          this.recomputeConnectionStatus();
        }
      );
      this.shardUnsubscribers.push(unsub);
    });

    this.pinResetProfileUnsub = listenCompletedPinResetProfilesFirestore(
      (completedProfiles) => {
        if (Array.isArray(completedProfiles) && completedProfiles.length > 0) {
          this.applyCompletedPinResetProfiles(completedProfiles).catch(() => {});
        }
      },
      (err) => {
        console.warn('[Realtime] Errore listener pin_reset_profiles:', err?.message);
      }
    );

    this.shiftSignupsUnsub = listenPendingShiftSignupsFirestore(
      (pendingSignups) => {
        if (Array.isArray(pendingSignups) && pendingSignups.length > 0) {
          this.applyPendingShiftSignups(pendingSignups).catch(() => {});
        }
      },
      (err) => {
        console.warn('[Realtime] Errore listener shift_signups:', err?.message);
      }
    );

    this.volunteerActivityUnsub = listenVolunteerActivitiesFirestore(
      (activities) => {
        if (Array.isArray(activities) && activities.length > 0) {
          this.applyVolunteerActivitiesFromCloud(activities).catch(() => {});
        }
      },
      (err) => {
        console.warn('[Realtime] Errore listener volunteer_activity:', err?.message);
      }
    );

    this.bachecaAcksUnsub = listenPendingBachecaAcksFirestore(
      (acks) => {
        if (Array.isArray(acks) && acks.length > 0) {
          this.applyPendingBachecaAcks(acks).catch(() => {});
        }
      },
      (err) => {
        console.warn('[Realtime] Errore listener bacheca_acks:', err?.message);
      }
    );

    this.bachecaInteractionsUnsub = listenPendingBachecaInteractionsFirestore(
      (interactions) => {
        if (Array.isArray(interactions) && interactions.length > 0) {
          this.applyPendingBachecaInteractions(interactions).catch(() => {});
        }
      },
      (err) => {
        console.warn('[Realtime] Errore listener bacheca_interactions:', err?.message);
      }
    );

    this.volunteerOpsUnsub = listenPendingVolunteerOpsFirestore(
      (ops) => {
        if (Array.isArray(ops) && ops.length > 0) {
          this.applyPendingVolunteerOps(ops).catch(() => {});
        }
      },
      (err) => {
        console.warn('[Realtime] Errore listener volunteer_ops:', err?.message);
      }
    );

    this.raspberryNfcUnsub = listenPendingRaspberryNfcCheckinsFirestore(
      (items) => {
        if (Array.isArray(items) && items.length > 0) {
          this.applyPendingRaspberryNfcCheckins(items).catch(() => {});
        }
      },
      (err) => {
        console.warn('[Realtime] Errore listener raspberry_nfc_checkins:', err?.message);
      }
    );

    this.allServicePhonesUnsub = listenAllServicePhonesFirestore(
      (devices: ServicePhoneDeviceRecord[]) => {
        this.emit('SERVICE_PHONES_TELEMETRY_UPDATED', { devices });
      },
      (err) => {
        console.warn('[Realtime] Errore listener service_phones:', err?.message);
      }
    );

    if (this.detectStandalonePublicView() === 'app' && this.radioSlotUnsubscribers.length === 0) {
      this.attachRadioSlotListeners();
    }

    this.firestoreActive = true;
    this.recomputeConnectionStatus();
  }

  private computeVolontariSig(list: any[]): string {
    if (!Array.isArray(list)) return '';
    return list
      .map((v) => {
        const subs = v?.sottosezioniAbilitate && typeof v.sottosezioniAbilitate === 'object'
          ? Object.entries(v.sottosezioniAbilitate)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, arr]) => `${k}=${Array.isArray(arr) ? [...arr].sort().join('.') : ''}`)
              .join(';')
          : '';
        const firmaLen = typeof v?.firmaBase64 === 'string' ? v.firmaBase64.length : 0;
        const btns = Array.isArray(v?.pulsantiStrumentiAbilitati)
          ? [...v.pulsantiStrumentiAbilitati].sort().join(',')
          : '';
        const pks = Array.isArray(v?.passkeys)
          ? v.passkeys.map((p: any) => p?.credentialIdB64 || '').sort().join(',')
          : '';
        return `${v?.id || ''}:${v?.pin || ''}:${v?.emailNotifiche || ''}:${pks}:${v?.approvato ? 1 : 0}:${v?.profiloCentrale ? 1 : 0}:${v?.loggato ? 1 : 0}:${v?.loggatoUpdatedAt || 0}:${firmaLen}:${v?.inTurno ? 1 : 0}:${(v?.macroCategorieAbilitate || []).join(',')}:${subs}:${btns}`;
      })
      .sort()
      .join('|');
  }

  private pushVolontariToExpressIfNeeded(list: any[], deletedIds?: string[]) {
    const cleanDeleted = normalizeDeletedIds(deletedIds);
    if (this.isServerlessStaticHost() || !Array.isArray(list)) return;
    if (list.length === 0 && cleanDeleted.length === 0) return;
    const sig = `${this.computeVolontariSig(list)}#${cleanDeleted.join(',')}`;
    if (sig === this.lastExpressVolontariSig) return;
    this.lastExpressVolontariSig = sig;
    try {
      const baseUrl = this.getApiBaseUrl();
      fetch(`${baseUrl}/api/volontari`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          volontari: list,
          volontariEliminatiIds: normalizeDeletedIds(deletedIds),
        }),
        cache: 'no-store',
      }).catch(() => {});
    } catch {}
  }

  private readPendingAutonomousMission(): {
    codice: string;
    mission: any;
    archiveItem?: any;
    kmInizio: string;
    createdAt: number;
    times?: Record<string, any>;
  } | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(this.PENDING_AUTONOMOUS_MISSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.codice || !parsed.mission) {
        localStorage.removeItem(this.PENDING_AUTONOMOUS_MISSION_KEY);
        return null;
      }
      const createdAt = Number(parsed.createdAt || 0);
      if (!createdAt || Date.now() - createdAt > 18 * 60 * 60 * 1000) {
        localStorage.removeItem(this.PENDING_AUTONOMOUS_MISSION_KEY);
        return null;
      }
      return {
        codice: String(parsed.codice),
        mission: parsed.mission,
        archiveItem: parsed.archiveItem,
        kmInizio: typeof parsed.kmInizio === 'string' ? parsed.kmInizio : String(parsed.mission?.kmInizio ?? ''),
        createdAt,
        times: parsed.times && typeof parsed.times === 'object' ? parsed.times : {},
      };
    } catch {
      return null;
    }
  }

  public getPendingAutonomousMission(): {
    codice: string;
    mission: any;
    archiveItem?: any;
    kmInizio: string;
    createdAt: number;
    times?: Record<string, any>;
  } | null {
    return this.readPendingAutonomousMission();
  }

  private hydratePendingAutonomousMissionFromStorage(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const pending = this.readPendingAutonomousMission();
      let activeM: any = null;
      const mRaw = localStorage.getItem('CROCE_ORO_MISSIONE_ATTIVA');
      if (mRaw) {
        try {
          activeM = JSON.parse(mRaw);
        } catch {}
      }
      if (!activeM && pending?.mission) {
        activeM = pending.mission;
      }
      if (activeM && activeM.codice && activeM.codice !== 'CO-VET-ROSSO-2026-001') {
        this.cloudState.activeMission = activeM;
        this.cloudState.letturaConfermata =
          Boolean(activeM.autonomoVolontario) || localStorage.getItem('CROCE_ORO_LETTURA_CONFERMATA') === 'true';
        const kmIni = localStorage.getItem('CROCE_ORO_KM_INIZIO') || pending?.kmInizio || String(activeM.kmInizio ?? '');
        if (kmIni) this.cloudState.kmInizio = kmIni;
        let localTimes: Record<string, any> = pending?.times && typeof pending.times === 'object' ? { ...pending.times } : {};
        const tRaw = localStorage.getItem('CROCE_ORO_TEMPI_OPERATIVI') || localStorage.getItem('CROCE_ORO_TEMPI');
        if (tRaw) {
          try {
            localTimes = mergeOperativeTimesImmutable(localTimes, JSON.parse(tRaw));
          } catch {}
        }
        if (Object.keys(localTimes).length > 0) {
          this.cloudState.operativeTimes = localTimes;
        }
      }
      const localArch = readServiziArchivioFromLocalStorage();
      if (localArch.length > 0) {
        this.cloudState.serviziArchivio = localArch;
      }
    } catch {}
  }

  private buildAutonomousArchiveItem(
    mission: any,
    times: Record<string, any> = {},
    fallbackVolName = '',
    fallbackVolId = ''
  ): any {
    const kmInizioVal = String(mission?.kmInizio ?? this.cloudState.kmInizio ?? '');
    const volNome = mission?.creatoDaVolontarioNome || fallbackVolName || 'Volontario';
    const volId = mission?.creatoDaVolontarioId || fallbackVolId || '';
    return {
      id: `DOC-${mission.codice}`,
      codice: mission.codice,
      anno: new Date().getFullYear(),
      mezzo: mission.mezzoAssegnato || 'Mezzo',
      data: `${new Date().toLocaleDateString('it-IT')}, ${mission.orarioChiamata || formatTimeItaly()}`,
      kmInizio: parseFloat(kmInizioVal) || 0,
      kmFine: 0,
      kmTotali: 0,
      inAttesaKm: false,
      inAttesaInizio: true,
      autonomoVolontario: true,
      creatoDaVolontarioNome: volNome,
      creatoDaVolontarioId: volId,
      volontarioNome: volNome,
      volontarioId: volId,
      tempi: mergeOperativeTimesImmutable({}, times),
      indirizzoIntervento: mission.indirizzo || 'Sede Croce Oro Massa Carrara',
      destinazione: mission.destinazione,
      chiamante: mission.chiamante,
      telefono: mission.telefono,
      urgenza: mission.urgenza || 'VERDE',
      ambito: mission.ambito || "SERVIZIO D'ISTITUTO",
      sottoAmbitoVet: mission.sottoAmbitoVet,
      tipologiaServizio: mission.tipologiaServizio,
      noteCritiche: mission.noteCritiche,
      numeroSegreteriaSoupRt: mission.numeroSegreteriaSoupRt,
      allertaMeteo: mission.allertaMeteo,
      operatoreMittenteNome: mission.operatoreMittenteNome || `Volontario (${volNome})`,
      testoCompleto: `SERVIZIO AUTONOMO BORDO MEZZO (${mission.codice}) - IN ATTESA PARTENZA DA SEDE\nAmbito: ${mission.ambito || "SERVIZIO D'ISTITUTO"}\nIndirizzo: ${mission.indirizzo || '-'}\nDestinazione: ${mission.destinazione || 'Da definire'}\nVolontario: ${volNome}`,
    };
  }

  private ensureAutonomousArchiveEntryFromMission(
    mission: any,
    times: Record<string, any> = {},
    fallbackVolName = '',
    fallbackVolId = ''
  ): void {
    if (!mission?.codice || !mission?.autonomoVolontario) return;
    const codiciElim = Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : [];
    if (codiciElim.includes(mission.codice)) return;
    const baseArch = Array.isArray(this.cloudState.serviziArchivio) ? this.cloudState.serviziArchivio : [];
    const mergedTimes = mergeOperativeTimesImmutable(this.cloudState.operativeTimes, times);
    const idx = baseArch.findIndex((x: any) => x && x.codice === mission.codice);
    let nextArch: any[] | null = null;
    if (idx === -1) {
      const item = this.buildAutonomousArchiveItem(mission, mergedTimes, fallbackVolName, fallbackVolId);
      nextArch = [item, ...baseArch];
    } else {
      const curr = baseArch[idx];
      const isClosed =
        !curr.inAttesaInizio &&
        !curr.inAttesaKm &&
        (Boolean(curr.tempi?.rientro) || Number(curr.kmFine || 0) > 0 || Boolean(curr.pdfBase64) || Boolean(curr.annullata));
      if (!isClosed) {
        const nextTempi = mergeOperativeTimesImmutable(curr.tempi || {}, mergedTimes);
        const nextDest = mission.destinazione || curr.destinazione;
        if (JSON.stringify(nextTempi) !== JSON.stringify(curr.tempi || {}) || nextDest !== curr.destinazione) {
          nextArch = baseArch.map((x: any, i: number) =>
            i === idx ? { ...x, tempi: nextTempi, ...(nextDest ? { destinazione: nextDest } : {}) } : x
          );
        }
      }
    }
    if (nextArch) {
      this.cloudState.serviziArchivio = nextArch;
      saveServiziArchivioToLocalStorage(nextArch);
      if (this.firebaseSession.isAuthorized) {
        this.scheduleShardWrite('servizi', { serviziArchivio: nextArch });
      }
      this.emit('SERVIZI_ARCHIVIO_UPDATED', {
        serviziArchivio: nextArch,
        codiciEliminati: codiciElim,
      });
    }
  }

  private savePendingAutonomousMission(mission: any, archiveItem?: any, times?: Record<string, any>): void {
    if (typeof localStorage === 'undefined' || !mission?.codice || !mission?.autonomoVolontario) return;
    try {
      const existing = this.readPendingAutonomousMission();
      const sameCode = existing?.codice === String(mission.codice);
      let mergedTimes = mergeOperativeTimesImmutable(sameCode ? existing?.times : {}, times || {});
      const baseArch = archiveItem || (sameCode ? existing?.archiveItem : undefined) || this.buildAutonomousArchiveItem(mission, mergedTimes);
      if (baseArch?.tempi) {
        mergedTimes = mergeOperativeTimesImmutable(baseArch.tempi, mergedTimes);
      }
      const nextArch = baseArch
        ? {
            ...baseArch,
            tempi: mergedTimes,
            ...(mission.destinazione ? { destinazione: mission.destinazione } : {}),
          }
        : undefined;
      localStorage.setItem(
        this.PENDING_AUTONOMOUS_MISSION_KEY,
        JSON.stringify({
          codice: String(mission.codice),
          mission,
          archiveItem: nextArch,
          times: mergedTimes,
          kmInizio: String(mission.kmInizio ?? (sameCode ? existing?.kmInizio : '') ?? ''),
          createdAt: sameCode ? existing!.createdAt : Date.now(),
        })
      );
    } catch {}
  }

  private updatePendingAutonomousMissionState(patch: {
    mission?: any;
    times?: Record<string, any>;
    archiveItem?: any;
    kmInizio?: string;
  }): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const existing = this.readPendingAutonomousMission();
      const baseMission = patch.mission || this.cloudState.activeMission || existing?.mission;
      if (!baseMission?.codice || !baseMission?.autonomoVolontario) return;
      const mergedMission = patch.mission ? { ...existing?.mission, ...patch.mission } : baseMission;
      const mergedTimes = mergeOperativeTimesImmutable(
        existing?.codice === String(mergedMission.codice) ? existing?.times : {},
        patch.times || this.cloudState.operativeTimes || {}
      );
      this.savePendingAutonomousMission(mergedMission, patch.archiveItem, mergedTimes);
    } catch {}
  }

  public clearPendingAutonomousMission(codice?: string): void {
    if (typeof localStorage === 'undefined') return;
    try {
      if (!codice) {
        localStorage.removeItem(this.PENDING_AUTONOMOUS_MISSION_KEY);
        this.lastAutonomousSyncedSig = '';
        return;
      }
      const current = this.readPendingAutonomousMission();
      if (!current || current.codice === codice) {
        localStorage.removeItem(this.PENDING_AUTONOMOUS_MISSION_KEY);
        this.lastAutonomousSyncedSig = '';
      }
    } catch {}
  }

  public hasPendingAutonomousMission(codice?: string): boolean {
    const pending = this.readPendingAutonomousMission();
    if (!pending) return false;
    if (codice && pending.codice !== codice) return false;
    return true;
  }

  public retryPendingAutonomousMissionSync(force = false): void {
    const pending = this.readPendingAutonomousMission();
    if (!pending) return;
    const now = Date.now();

    // Ripristina sempre la missione locale + orari operativi nella cache cloudState prima di inviare
    let latestMission = pending.mission;
    let latestTempi: Record<string, any> = mergeOperativeTimesImmutable(
      pending.times || {},
      pending.archiveItem?.tempi || {}
    );
    try {
      const mRaw = localStorage.getItem('CROCE_ORO_MISSIONE_ATTIVA');
      if (mRaw) {
        const parsedM = JSON.parse(mRaw);
        if (parsedM && parsedM.codice === pending.codice) {
          latestMission = parsedM;
        }
      }
      const tRaw = localStorage.getItem('CROCE_ORO_TEMPI_OPERATIVI') || localStorage.getItem('CROCE_ORO_TEMPI');
      if (tRaw) {
        const parsedT = JSON.parse(tRaw);
        if (parsedT && typeof parsedT === 'object') {
          latestTempi = mergeOperativeTimesImmutable(latestTempi, parsedT);
        }
      }
    } catch {}
    latestTempi = mergeOperativeTimesImmutable(this.cloudState.operativeTimes, latestTempi);

    this.cloudState.activeMission = latestMission;
    this.cloudState.letturaConfermata = true;
    if (pending.kmInizio && !this.cloudState.kmInizio) {
      this.cloudState.kmInizio = pending.kmInizio;
    }
    if (Object.keys(latestTempi).length > 0) {
      this.cloudState.operativeTimes = latestTempi;
    }

    const latestArchiveItem = pending.archiveItem
      ? {
          ...pending.archiveItem,
          tempi: mergeOperativeTimesImmutable(pending.archiveItem.tempi || {}, latestTempi),
          ...(latestMission.destinazione ? { destinazione: latestMission.destinazione } : {}),
        }
      : this.buildAutonomousArchiveItem(latestMission, latestTempi);
    this.savePendingAutonomousMission(latestMission, latestArchiveItem, latestTempi);
    this.ensureAutonomousArchiveEntryFromMission(latestMission, latestTempi);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const currentSig = JSON.stringify({
      codice: latestMission.codice,
      mezzo: latestMission.mezzo || '',
      dest: latestMission.destinazione || '',
      rCode: latestMission.codiceRientro || '',
      tempi: latestTempi,
    });
    const hasChangedSinceLastSync = currentSig !== this.lastAutonomousSyncedSig;
    if (!force && !hasChangedSinceLastSync && now - this.lastAutonomousRetryAt < 5000) {
      return;
    }
    this.lastAutonomousRetryAt = now;

    if (this.firebaseSession.isAuthorized) {
      this.scheduleShardWrite('mission', {
        activeMission: latestMission,
        letturaConfermata: true,
        kmInizio: this.cloudState.kmInizio ?? pending.kmInizio ?? '',
        operativeTimes: this.cloudState.operativeTimes || {},
      });
      this.writeRadioLiveStateToCloud('general');
      this.lastAutonomousSyncedSig = currentSig;
      return;
    }

    // Volontario solo PIN: salva subito su Postgres PIN Sync + live_state + coda volunteer_ops (bypassa throttle se dati cambiati)
    if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
      void this.flushShardToPinSync('mission', false, false);
      if (this.pinSyncAccessLevel !== 'operator') {
        void this.sendPinSyncVolunteerAppend('servizio_archivio', latestArchiveItem);
      } else {
        void this.flushShardToPinSync('servizi', false, false);
      }
    } else if (this.hasLocalPinSession()) {
      void this.activatePinCloudSync(false).then((res) => {
        if (res.active) {
          void this.flushShardToPinSync('mission', false, false);
          if (this.pinSyncAccessLevel !== 'operator') {
            void this.sendPinSyncVolunteerAppend('servizio_archivio', latestArchiveItem);
          } else {
            void this.flushShardToPinSync('servizi', false, false);
          }
        }
      });
    }

    this.writeRadioLiveStateToCloud('general');

    if (force || hasChangedSinceLastSync || now - this.lastAutonomousVolunteerOpAt > 20_000) {
      this.lastAutonomousVolunteerOpAt = now;
      this.lastAutonomousSyncedSig = currentSig;
      this.submitVolunteerOp('mission_autonomous', {
        mission: { ...latestMission, _manualDispatch: true },
        archiveItem: latestArchiveItem,
        ...(Object.keys(latestTempi).length > 0 ? { times: latestTempi } : {}),
      }).catch(() => {});
    }
  }

  private applyCloudShardPayload(shardId: SyncShardId, payload: Record<string, any>, isRemoteLiveDelta = false) {
    if (!payload || typeof payload !== 'object') return;

    const prevMission = this.cloudState.activeMission || null;
    let protectedPendingAutoMission = false;
    const prevLettura = Boolean(this.cloudState.letturaConfermata);
    const prevRinging = this.cloudState.ringing || null;
    const prevShift = this.cloudState.activeShift || null;
    const prevPttEnabled = Boolean(this.cloudState.radioPtt?.enabled ?? this.cloudState.radioPttEnabled);
    const prevRadioGroups: any[] = Array.isArray(this.cloudState.radioGroups)
      ? this.cloudState.radioGroups.map((g: any) => ({ ...g }))
      : [];
    const prevRadioGroupSpeakers: Record<string, any> =
      this.cloudState.radioGroupSpeakers && typeof this.cloudState.radioGroupSpeakers === 'object'
        ? { ...this.cloudState.radioGroupSpeakers }
        : {};

    const prevBachecaBeforeAssign = Array.isArray(this.cloudState.bacheca) ? this.cloudState.bacheca : [];
    const prevBachecaDeletedBeforeAssign = Array.isArray(this.cloudState.bachecaEliminatiIds)
      ? this.cloudState.bachecaEliminatiIds
      : [];
    const prevNotificheBachecaBeforeAssign = Array.isArray(this.cloudState.notificheBachecaRecenti)
      ? this.cloudState.notificheBachecaRecenti
      : [];

    if (shardId === 'volontari') {
      const deletedIds = normalizeDeletedIds([
        ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
        ...(Array.isArray(payload.volontariEliminatiIds) ? payload.volontariEliminatiIds : []),
      ]);
      const cloudVols = Array.isArray(payload.volontari) ? payload.volontari : [];
      const currentVols = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
      const sessionsMap = this.cloudState.loggedSessions && typeof this.cloudState.loggedSessions === 'object'
        ? this.cloudState.loggedSessions
        : {};
      const mergedVols = mergeVolontariListsSafe(currentVols, cloudVols, deletedIds).map((v: any) => {
        const sess = v?.id ? sessionsMap[v.id] : undefined;
        if (sess && Number(sess.updatedAt || 0) >= Number(v.loggatoUpdatedAt || 0)) {
          if (Boolean(v.loggato) !== Boolean(sess.loggato) || Number(v.loggatoUpdatedAt || 0) < Number(sess.updatedAt || 0)) {
            return { ...v, loggato: Boolean(sess.loggato), loggatoUpdatedAt: Number(sess.updatedAt || Date.now()) };
          }
        }
        return v;
      });
      this.cloudState.volontariEliminatiIds = deletedIds;
      this.cloudState.volontari = mergedVols;
      if (payload.sollecitoFirmaPin && typeof payload.sollecitoFirmaPin === 'object') {
        const curTs = Number(this.cloudState.sollecitoFirmaPin?.createdAt || 0);
        const incTs = Number(payload.sollecitoFirmaPin.createdAt || 0);
        if (incTs >= curTs) {
          this.cloudState.sollecitoFirmaPin = payload.sollecitoFirmaPin;
          this.emit('SOLLECITO_FIRMA_PIN_UPDATED', { sollecitoFirmaPin: payload.sollecitoFirmaPin });
        }
      }
      this.lastVolontariRefreshAt = Date.now();
      this.pushVolontariToExpressIfNeeded(mergedVols, deletedIds);
      this.emit('VOLONTARI_UPDATED', {
        volontari: mergedVols,
        volontariEliminatiIds: deletedIds,
      });
      if (this.firebaseSession.isAuthorized) {
        if (!isRemoteLiveDelta) {
          this.reconcileCompletedPinResets().catch(() => {});
        }
        // Evita scritture di eco su public_roster / pin_reset da parte di ogni client in ascolto:
        // la pubblicazione viene già eseguita dal client che salva lo shard in flushShardToFirestore.
        if (this.pendingVolunteerActivitiesQueue.length > 0) {
          const queuedActs = [...this.pendingVolunteerActivitiesQueue];
          this.pendingVolunteerActivitiesQueue = [];
          this.applyVolunteerActivitiesFromCloud(queuedActs).catch(() => {});
        }
      }
    } else {
      const prevNotificheBeforeAssign = Array.isArray(this.cloudState.notifiche) ? this.cloudState.notifiche : [];
      const prevRadioPttBeforeAssign = this.cloudState.radioPtt ? { ...this.cloudState.radioPtt } : null;
      const prevRadioEmBeforeAssign = this.cloudState.radioEmergency ? { ...this.cloudState.radioEmergency } : null;
      Object.assign(this.cloudState, payload);
      if (shardId === 'mission') {
        if (Array.isArray(payload.codiciServiziChiusi)) {
          this.addCodiciServiziChiusi(payload.codiciServiziChiusi);
        }
        if (this.cloudState.activeMission?.codice && this.isServiceClosedCode(this.cloudState.activeMission.codice)) {
          this.cloudState.activeMission = null;
        }
        if (Array.isArray(payload.notifiche)) {
          this.cloudState.notifiche = this.mergeRadioNotificheById(prevNotificheBeforeAssign, payload.notifiche);
        }
        // Evita che uno snapshot leggermente vecchio di sync_shards/mission sovrascriva uno stato Radio/Emergenza più recente arrivato da live_state
        const prevPttTs = Number(prevRadioPttBeforeAssign?.toggledAt || 0);
        const incPttTs = Number(payload.radioPttToggledAt ?? payload.radioPtt?.toggledAt ?? 0);
        if (prevRadioPttBeforeAssign && prevPttTs > 0 && incPttTs < prevPttTs) {
          this.cloudState.radioPtt = prevRadioPttBeforeAssign;
          this.cloudState.radioPttEnabled = Boolean(prevRadioPttBeforeAssign.enabled);
          this.cloudState.radioPttToggledAt = prevPttTs;
        }
        const prevEmTs = Number(prevRadioEmBeforeAssign?.triggeredAt || 0);
        const incEmTs = Number(payload.radioEmergency?.triggeredAt || 0);
        if (prevRadioEmBeforeAssign && prevEmTs > 0 && incEmTs < prevEmTs) {
          this.cloudState.radioEmergency = prevRadioEmBeforeAssign;
        }

        // Protezione anti-cancellazione per Servizio Autonomo avviato localmente prima dello standby:
        // resta protetto per l'intera durata del servizio finché non risulta chiuso/archiviato definitivamente,
        // eliminato in codiciEliminati o sostituito da una diversa missione della Centrale.
        const pendingAuto = this.readPendingAutonomousMission();
        if (pendingAuto) {
          const isDeletedOrArchived = this.isServiceClosedCode(pendingAuto.codice);
          const replacedByCentralMission = Boolean(
            payload.activeMission &&
            payload.activeMission.codice &&
            payload.activeMission.codice !== pendingAuto.codice &&
            !payload.activeMission.autonomoVolontario
          );
          if (isDeletedOrArchived || replacedByCentralMission) {
            this.clearPendingAutonomousMission(pendingAuto.codice);
          } else {
            let restoredMission = pendingAuto.mission;
            let restoredTempi: Record<string, any> = mergeOperativeTimesImmutable(
              pendingAuto.times || {},
              pendingAuto.archiveItem?.tempi || {}
            );
            try {
              const mRaw = localStorage.getItem('CROCE_ORO_MISSIONE_ATTIVA');
              if (mRaw) {
                const parsedM = JSON.parse(mRaw);
                if (parsedM && parsedM.codice === pendingAuto.codice) {
                  restoredMission = parsedM;
                }
              }
              const tRaw = localStorage.getItem('CROCE_ORO_TEMPI_OPERATIVI') || localStorage.getItem('CROCE_ORO_TEMPI');
              if (tRaw) {
                const parsedT = JSON.parse(tRaw);
                if (parsedT && typeof parsedT === 'object') {
                  restoredTempi = mergeOperativeTimesImmutable(restoredTempi, parsedT);
                }
              }
            } catch {}
            restoredTempi = mergeOperativeTimesImmutable(this.cloudState.operativeTimes, restoredTempi);

            if (!payload.activeMission || payload.activeMission.codice !== pendingAuto.codice) {
              protectedPendingAutoMission = true;
              this.cloudState.activeMission = restoredMission;
              this.cloudState.letturaConfermata = true;
              if (!this.cloudState.kmInizio && pendingAuto.kmInizio) {
                this.cloudState.kmInizio = pendingAuto.kmInizio;
              }
              if (Object.keys(restoredTempi).length > 0) {
                this.cloudState.operativeTimes = restoredTempi;
              }
              this.retryPendingAutonomousMissionSync(false);
            } else if (Object.keys(restoredTempi).length > 0) {
              this.cloudState.operativeTimes = restoredTempi;
              this.savePendingAutonomousMission(payload.activeMission, undefined, restoredTempi);
            }
          }
        }
        if (this.firebaseSession.isAuthorized && this.cloudState.activeMission?.autonomoVolontario && this.shardLoadedFromCloud['servizi']) {
          this.ensureAutonomousArchiveEntryFromMission(this.cloudState.activeMission, this.cloudState.operativeTimes || {});
        }
      }
    }
    if (shardId === 'turni' && Array.isArray(payload.turni)) {
      const turniNorm = normalizzaTurniSedi(payload.turni);
      this.cloudState.turni = turniNorm;
      this.emit('TURNI_UPDATED', { turni: turniNorm });
      if (this.firebaseSession.isAuthorized && this.pendingShiftSignupsQueue.length > 0) {
        const queued = [...this.pendingShiftSignupsQueue];
        this.pendingShiftSignupsQueue = [];
        this.applyPendingShiftSignups(queued).catch(() => {});
      }
    }
    if (shardId === 'bacheca') {
      const deletedIds = normalizeDeletedIds([
        ...prevBachecaDeletedBeforeAssign,
        ...(Array.isArray(payload.bachecaEliminatiIds) ? payload.bachecaEliminatiIds : []),
      ]);
      this.cloudState.bachecaEliminatiIds = deletedIds;
      if (Array.isArray(payload.notificheBachecaRecenti)) {
        this.cloudState.notificheBachecaRecenti = mergeNotificheBachecaRecenti(
          prevNotificheBachecaBeforeAssign,
          payload.notificheBachecaRecenti
        );
      }
      if (Array.isArray(payload.bacheca)) {
        const mergedBacheca = mergeComunicazioniBachecaSafe(
          prevBachecaBeforeAssign,
          payload.bacheca,
          deletedIds
        );
        this.cloudState.bacheca = mergedBacheca;
        this.emit('BACHECA_UPDATED', {
          bacheca: mergedBacheca,
          bachecaEliminatiIds: deletedIds,
          notificheBachecaRecenti: this.cloudState.notificheBachecaRecenti || [],
        });
      } else if (Array.isArray(payload.notificheBachecaRecenti)) {
        this.emit('BACHECA_UPDATED', {
          bacheca: prevBachecaBeforeAssign,
          bachecaEliminatiIds: deletedIds,
          notificheBachecaRecenti: this.cloudState.notificheBachecaRecenti || [],
        });
      }
      if (Array.isArray(payload.giornaleBordo)) {
        this.emit('GIORNALE_BORDO_UPDATED', { giornaleBordo: payload.giornaleBordo });
      }
    }
    if (shardId === 'magazzino') {
      if (Array.isArray(payload.magazzinoParti)) {
        this.emit('MAGAZZINO_PARTI_UPDATED', { magazzinoParti: payload.magazzinoParti });
      }
      if (Array.isArray(payload.magazzinoMezzi)) {
        const incomingTs =
          typeof payload.magazzinoMezziUpdatedAt === 'number' && Number.isFinite(payload.magazzinoMezziUpdatedAt)
            ? payload.magazzinoMezziUpdatedAt
            : 0;
        const localTs = Math.max(
          getLocalMagazzinoMezziUpdatedAt(),
          typeof this.cloudState.magazzinoMezziUpdatedAt === 'number' ? this.cloudState.magazzinoMezziUpdatedAt : 0
        );
        const shouldAccept =
          (incomingTs > 0 && incomingTs >= localTs) ||
          (incomingTs === 0 && localTs === 0);
        if (shouldAccept) {
          this.cloudState.magazzinoMezzi = payload.magazzinoMezzi;
          if (incomingTs > 0) {
            this.cloudState.magazzinoMezziUpdatedAt = incomingTs;
            saveLocalMagazzinoMezziUpdatedAt(incomingTs);
          }
          try {
            localStorage.setItem('CROCE_ORO_MAGAZZINO_MEZZI', JSON.stringify(payload.magazzinoMezzi));
          } catch {}
          this.emit('MAGAZZINO_MEZZI_UPDATED', {
            magazzinoMezzi: payload.magazzinoMezzi,
            updatedAt: incomingTs,
          });
        }
      }
      if (Array.isArray(payload.magazzinoVestiario)) {
        this.emit('MAGAZZINO_VESTIARIO_UPDATED', { magazzinoVestiario: payload.magazzinoVestiario });
      }
      if (Array.isArray(payload.attrezzatureOperative)) {
        this.emit('ATTREZZATURE_MAGAZZINO_UPDATED', { attrezzature: payload.attrezzatureOperative });
      }
      if (Array.isArray(payload.movimentiMagazzino)) {
        this.emit('MOVIMENTI_MAGAZZINO_UPDATED', { movimenti: payload.movimentiMagazzino });
      }
      if (Array.isArray(payload.manutenzioniMezzi)) {
        this.cloudState.manutenzioniMezzi = payload.manutenzioniMezzi;
        try {
          localStorage.setItem('CROCE_ORO_MANUTENZIONI', JSON.stringify(payload.manutenzioniMezzi));
        } catch {}
        this.emit('MANUTENZIONI_UPDATED', { manutenzioniMezzi: payload.manutenzioniMezzi });
      }
    }
    if (shardId === 'indirizzi') {
      if (Array.isArray(payload.indirizziCollezionati)) {
        this.emit('INDIRIZZI_COLLEZIONATI_UPDATED', { indirizziCollezionati: payload.indirizziCollezionati });
      }
      if (Array.isArray(payload.contatti)) {
        this.emit('CONTATTI_UPDATED', { contatti: payload.contatti });
      }
    }
    if (shardId === 'timbrature') {
      if (Array.isArray(payload.timbrature)) {
        const { lista: timbPulite } = filtraTimbratureProvaRimosse(payload.timbrature);
        this.emit('TIMBRATURE_UPDATED', { timbrature: timbPulite });
      }
      if (Array.isArray(payload.luoghiTimbratura)) {
        const sediCurr = Array.isArray(this.cloudState.sedi)
          ? normalizzaListaSediAssociative(this.cloudState.sedi)
          : undefined;
        const luoghiNorm = normalizzaListaLuoghiTimbratura(payload.luoghiTimbratura, sediCurr);
        this.cloudState.luoghiTimbratura = luoghiNorm;
        this.emit('LUOGHI_TIMBRATURA_UPDATED', { luoghi: luoghiNorm });
      }
    }
    if (shardId === 'checklists') {
      if (Array.isArray(payload.checklistsTemplates)) {
        this.emit('CHECKLISTS_TEMPLATES_UPDATED', { templates: payload.checklistsTemplates });
      }
      if (Array.isArray(payload.checklistsCompilate)) {
        try {
          localStorage.setItem('CROCE_ORO_CHECKLISTS_COMPILATE', JSON.stringify(payload.checklistsCompilate));
        } catch {}
      }
    }
    if (shardId === 'config') {
      if (Array.isArray(payload.sedi)) {
        const existingSedi = this.getExistingSediForPublicMerge();
        const sediNorm = normalizzaListaSediAssociative(
          preservaLoghiSezioniLocali(normalizzaListaSediAssociative(payload.sedi), existingSedi)
        );
        this.cloudState.sedi = sediNorm;
        this.emit('SEDI_UPDATED', { sedi: sediNorm });
        try {
          localStorage.setItem('CROCE_ORO_SEDI_COMPLETE', JSON.stringify(sediNorm));
        } catch {}
        if (Array.isArray(this.cloudState.luoghiTimbratura)) {
          const luoghiNorm = normalizzaListaLuoghiTimbratura(this.cloudState.luoghiTimbratura, sediNorm);
          this.cloudState.luoghiTimbratura = luoghiNorm;
          this.emit('LUOGHI_TIMBRATURA_UPDATED', { luoghi: luoghiNorm });
        }
      }
      if (Array.isArray(payload.radioGroups)) {
        const prevMap = new Map<string, any>(prevRadioGroups.map((g: any) => [String(g?.id || ''), g]));
        let toggledGroupId: string | undefined;
        let toggledEnabled: boolean | undefined;
        let toggledBy: string | undefined;
        if (isRemoteLiveDelta) {
          for (const g of payload.radioGroups) {
            const gid = String(g?.id || '');
            const prevG = prevMap.get(gid);
            if (prevG && Boolean(prevG.enabled) !== Boolean(g?.enabled)) {
              toggledGroupId = gid;
              toggledEnabled = Boolean(g?.enabled);
              toggledBy = g?.toggledBy;
              break;
            }
          }
        }
        this.emit('RADIO_GROUPS_UPDATED', {
          radioGroups: payload.radioGroups,
          isInitialSync: !isRemoteLiveDelta,
          ...(toggledGroupId !== undefined ? { toggledGroupId, toggledEnabled, toggledBy } : {}),
        });
        // Allinea subito live_state così anche i volontari PIN-only e Telefoni di Servizio ricevono i gruppi
        if (this.firebaseSession.isAuthorized && payload.radioGroups.length > 0 && !isRemoteLiveDelta) {
          this.writeRadioLiveStateToCloud('general');
        }
      }
      if (payload.datiCartaIntestata && typeof payload.datiCartaIntestata === 'object') {
        this.emit('CARTA_INTESTATA_UPDATED', { dati: payload.datiCartaIntestata });
      }
      if (Array.isArray(payload.costiServizio)) {
        this.emit('COSTI_SERVIZIO_UPDATED', { costiServizio: payload.costiServizio });
      }
      if (Array.isArray(payload.mezziFlotta) && payload.mezziFlotta.length > 0) {
        const ordinati = [...payload.mezziFlotta].sort((a: any, b: any) =>
          String(a?.sigla || '').localeCompare(String(b?.sigla || ''), 'it', { numeric: true, sensitivity: 'base' })
        );
        this.cloudState.mezziFlotta = ordinati;
        try {
          localStorage.setItem('CROCE_ORO_MEZZI_FLOTTA', JSON.stringify(ordinati));
        } catch {}
        this.emit('MEZZI_FLOTTA_UPDATED', {
          mezziFlotta: ordinati,
          updatedAt: payload.mezziFlottaUpdatedAt,
        });
      }
      if (Array.isArray(payload.catalogoMansioni) || Array.isArray(payload.categorieMansioni) || Array.isArray(payload.customEmojiIcons)) {
        if (Array.isArray(payload.catalogoMansioni) || Array.isArray(payload.categorieMansioni)) {
          applicaMansioniConfigDaSync(
            payload.catalogoMansioni,
            payload.categorieMansioni,
            payload.mansioniConfigUpdatedAt
          );
        }
        if (Array.isArray(payload.customEmojiIcons)) {
          applicaCustomEmojiIconsDaSync(
            payload.customEmojiIcons,
            payload.customEmojiIconsUpdatedAt || payload.mansioniConfigUpdatedAt
          );
        }
        this.emit('MANSIONI_CONFIG_UPDATED', {
          catalogoMansioni: payload.catalogoMansioni,
          categorieMansioni: payload.categorieMansioni,
          customEmojiIcons: payload.customEmojiIcons,
          customEmojiIconsUpdatedAt: payload.customEmojiIconsUpdatedAt,
          updatedAt: payload.mansioniConfigUpdatedAt,
        });
      }
      if (payload.nomiDatabase && typeof payload.nomiDatabase === 'object' && !Array.isArray(payload.nomiDatabase)) {
        applicaNomiDatabaseDaSync(payload.nomiDatabase, payload.nomiDatabaseUpdatedAt);
        this.emit('NOMI_DATABASE_UPDATED', {
          nomiDatabase: payload.nomiDatabase,
          updatedAt: payload.nomiDatabaseUpdatedAt,
        });
      }
      if (Array.isArray(payload.tipologieMezzo) && payload.tipologieMezzo.length > 0) {
        this.cloudState.tipologieMezzo = payload.tipologieMezzo;
        if (payload.tipologieMezzoUpdatedAt) {
          this.cloudState.tipologieMezzoUpdatedAt = payload.tipologieMezzoUpdatedAt;
        }
        applicaTipologieMezzoDaSync(payload.tipologieMezzo, payload.tipologieMezzoUpdatedAt);
        this.emit('TIPOLOGIE_MEZZO_UPDATED', {
          tipologieMezzo: payload.tipologieMezzo,
          updatedAt: payload.tipologieMezzoUpdatedAt,
        });
      }
      if (Array.isArray(payload.tipologieSede) && payload.tipologieSede.length > 0) {
        this.cloudState.tipologieSede = payload.tipologieSede;
        if (payload.tipologieSedeUpdatedAt) {
          this.cloudState.tipologieSedeUpdatedAt = payload.tipologieSedeUpdatedAt;
        }
        applicaTipologieSedeDaSync(payload.tipologieSede, payload.tipologieSedeUpdatedAt);
        this.emit('TIPOLOGIE_SEDE_UPDATED', {
          tipologieSede: payload.tipologieSede,
          updatedAt: payload.tipologieSedeUpdatedAt,
        });
      }
      if (Array.isArray(payload.tipiTurno)) {
        this.cloudState.tipiTurno = payload.tipiTurno;
        if (payload.tipiTurnoUpdatedAt) {
          this.cloudState.tipiTurnoUpdatedAt = payload.tipiTurnoUpdatedAt;
        }
        applicaTipiTurnoDaSync(payload.tipiTurno, payload.tipiTurnoUpdatedAt);
        this.emit('TIPI_TURNO_UPDATED', {
          tipiTurno: payload.tipiTurno,
          updatedAt: payload.tipiTurnoUpdatedAt,
        });
      }
      if (Array.isArray(payload.scadenzeFiscaliOdv) || payload.configScadenzeFiscaliOdv) {
        if (Array.isArray(payload.scadenzeFiscaliOdv)) {
          this.cloudState.scadenzeFiscaliOdv = payload.scadenzeFiscaliOdv;
        }
        if (payload.configScadenzeFiscaliOdv && typeof payload.configScadenzeFiscaliOdv === 'object') {
          this.cloudState.configScadenzeFiscaliOdv = payload.configScadenzeFiscaliOdv;
        }
        if (payload.scadenzeFiscaliUpdatedAt) {
          this.cloudState.scadenzeFiscaliUpdatedAt = payload.scadenzeFiscaliUpdatedAt;
        }
        applicaScadenzeFiscaliDaSync(
          payload.scadenzeFiscaliOdv,
          payload.configScadenzeFiscaliOdv,
          payload.scadenzeFiscaliUpdatedAt
        );
        this.emit('SCADENZE_FISCALI_ODV_UPDATED', {
          scadenze: payload.scadenzeFiscaliOdv,
          config: payload.configScadenzeFiscaliOdv,
          updatedAt: payload.scadenzeFiscaliUpdatedAt,
        });
      }
      if (Array.isArray(payload.auleFormazione)) {
        this.cloudState.auleFormazione = payload.auleFormazione;
        if (payload.auleFormazioneUpdatedAt) {
          this.cloudState.auleFormazioneUpdatedAt = payload.auleFormazioneUpdatedAt;
        }
        applicaAuleFormazioneDaSync(payload.auleFormazione, payload.auleFormazioneUpdatedAt);
        this.emit('AULE_FORMAZIONE_UPDATED', {
          aule: payload.auleFormazione,
          updatedAt: payload.auleFormazioneUpdatedAt,
        });
      }
      if (payload.impostazioniMacroCategorie && typeof payload.impostazioniMacroCategorie === 'object') {
        this.cloudState.impostazioniMacroCategorie = payload.impostazioniMacroCategorie;
        if (payload.impostazioniMacroCategorieUpdatedAt) {
          this.cloudState.impostazioniMacroCategorieUpdatedAt = payload.impostazioniMacroCategorieUpdatedAt;
        }
        applicaImpostazioniMacroCategorieDaSync(
          payload.impostazioniMacroCategorie,
          payload.impostazioniMacroCategorieUpdatedAt
        );
        this.emit('IMPOSTAZIONI_MACRO_CATEGORIE_UPDATED', {
          store: payload.impostazioniMacroCategorie,
          updatedAt: payload.impostazioniMacroCategorieUpdatedAt,
        });
      }
      if (Array.isArray(payload.richiesteModificaDocumenti)) {
        this.cloudState.richiesteModificaDocumenti = payload.richiesteModificaDocumenti;
        if (payload.richiesteModificaDocumentiUpdatedAt) {
          this.cloudState.richiesteModificaDocumentiUpdatedAt = payload.richiesteModificaDocumentiUpdatedAt;
        }
        applicaRichiesteModificaDocumentiDaSync(
          payload.richiesteModificaDocumenti,
          payload.richiesteModificaDocumentiUpdatedAt
        );
        this.emit('RICHIESTE_MODIFICA_DOCUMENTI_UPDATED', {
          richieste: payload.richiesteModificaDocumenti,
          updatedAt: payload.richiesteModificaDocumentiUpdatedAt,
        });
      }
      if (Array.isArray(payload.listaAnimali) && payload.listaAnimali.length > 0) {
        this.cloudState.listaAnimali = payload.listaAnimali;
        if (payload.listaAnimaliUpdatedAt) {
          this.cloudState.listaAnimaliUpdatedAt = payload.listaAnimaliUpdatedAt;
        }
        applicaListaAnimaliDaSync(payload.listaAnimali, payload.listaAnimaliUpdatedAt);
        this.emit('LISTA_ANIMALI_UPDATED', {
          lista: payload.listaAnimali,
          updatedAt: payload.listaAnimaliUpdatedAt,
        });
      }
      if (Array.isArray(payload.categorieDotazioneMezzi) && payload.categorieDotazioneMezzi.length > 0) {
        this.cloudState.categorieDotazioneMezzi = payload.categorieDotazioneMezzi;
        if (payload.categorieDotazioneMezziUpdatedAt) {
          this.cloudState.categorieDotazioneMezziUpdatedAt = payload.categorieDotazioneMezziUpdatedAt;
        }
        applicaCategorieDotazioneMezziDaSync(
          payload.categorieDotazioneMezzi,
          payload.categorieDotazioneMezziUpdatedAt
        );
        this.emit('CATEGORIE_DOTAZIONE_MEZZI_UPDATED', {
          lista: payload.categorieDotazioneMezzi,
          updatedAt: payload.categorieDotazioneMezziUpdatedAt,
        });
      }
      if (Array.isArray(payload.metodiPagamentoCustom)) {
        this.cloudState.metodiPagamentoCustom = payload.metodiPagamentoCustom;
        if (payload.metodiPagamentoCustomUpdatedAt) {
          this.cloudState.metodiPagamentoCustomUpdatedAt = payload.metodiPagamentoCustomUpdatedAt;
        }
        applicaMetodiPagamentoDaSync(payload.metodiPagamentoCustom, payload.metodiPagamentoCustomUpdatedAt);
      }
      if (Array.isArray(payload.categorieCostiServizio) && payload.categorieCostiServizio.length > 0) {
        this.cloudState.categorieCostiServizio = payload.categorieCostiServizio;
        if (payload.categorieCostiServizioUpdatedAt) {
          this.cloudState.categorieCostiServizioUpdatedAt = payload.categorieCostiServizioUpdatedAt;
        }
        applicaCategorieCostiServizioDaSync(payload.categorieCostiServizio, payload.categorieCostiServizioUpdatedAt);
        this.emit('CATEGORIE_COSTI_SERVIZIO_UPDATED', {
          categorie: payload.categorieCostiServizio,
          updatedAt: payload.categorieCostiServizioUpdatedAt,
        });
      }
      if (payload.regolaScadenzeMezzi && typeof payload.regolaScadenzeMezzi === 'object') {
        this.cloudState.regolaScadenzeMezzi = payload.regolaScadenzeMezzi;
        applicaRegolaNotificaScadenzeDaSync(payload.regolaScadenzeMezzi);
      }
      if (Array.isArray(payload.rubricaNumeriUtili)) {
        this.cloudState.rubricaNumeriUtili = payload.rubricaNumeriUtili;
        if (payload.rubricaNumeriUtiliUpdatedAt) {
          this.cloudState.rubricaNumeriUtiliUpdatedAt = payload.rubricaNumeriUtiliUpdatedAt;
        }
        applicaRubricaNumeriUtiliDaSync(payload.rubricaNumeriUtili, payload.rubricaNumeriUtiliUpdatedAt);
        this.emit('RUBRICA_NUMERI_UTILI_UPDATED', {
          rubrica: payload.rubricaNumeriUtili,
          updatedAt: payload.rubricaNumeriUtiliUpdatedAt,
        });
      }
      if (payload.modelliAttestatiCategoria && typeof payload.modelliAttestatiCategoria === 'object' && !Array.isArray(payload.modelliAttestatiCategoria)) {
        this.cloudState.modelliAttestatiCategoria = payload.modelliAttestatiCategoria;
        if (payload.modelliAttestatiUpdatedAt) {
          this.cloudState.modelliAttestatiUpdatedAt = payload.modelliAttestatiUpdatedAt;
        }
        applicaModelliAttestatiDaSync(payload.modelliAttestatiCategoria, payload.modelliAttestatiUpdatedAt);
        this.emit('MODELLI_ATTESTATI_UPDATED', {
          modelliAttestatiCategoria: payload.modelliAttestatiCategoria,
          updatedAt: payload.modelliAttestatiUpdatedAt,
        });
      }
      if (Array.isArray(payload.galleriaLoghiAttestati)) {
        const memGal = Array.isArray(this.cloudState.galleriaLoghiAttestati)
          ? this.cloudState.galleriaLoghiAttestati
          : [];
        const localGal = unisciListeGalleria(getGalleriaLoghiAttestati(), memGal);
        const preserved = preservaDataUrlGalleriaLocali(payload.galleriaLoghiAttestati, localGal);
        const applied = applicaGalleriaLoghiAttestatiDaSync(preserved, payload.galleriaLoghiAttestatiUpdatedAt);
        this.cloudState.galleriaLoghiAttestati = applied;
        if (payload.galleriaLoghiAttestatiUpdatedAt) {
          this.cloudState.galleriaLoghiAttestatiUpdatedAt = payload.galleriaLoghiAttestatiUpdatedAt;
        }
        this.emit('GALLERIA_ATTESTATI_UPDATED', {
          galleriaLoghiAttestati: applied,
          updatedAt: payload.galleriaLoghiAttestatiUpdatedAt,
        });
      }
      if (Array.isArray(payload.prestampatiAttestati)) {
        const localPre = Array.isArray(this.cloudState.prestampatiAttestati)
          ? this.cloudState.prestampatiAttestati
          : getPrestampatiAttestati();
        const preservedPre = preservaPdfInlinePrestampatiLocali(payload.prestampatiAttestati, localPre);
        const appliedPre = applicaPrestampatiAttestatiDaSync(preservedPre, payload.prestampatiAttestatiUpdatedAt);
        this.cloudState.prestampatiAttestati = appliedPre;
        if (payload.prestampatiAttestatiUpdatedAt) {
          this.cloudState.prestampatiAttestatiUpdatedAt = payload.prestampatiAttestatiUpdatedAt;
        }
        this.emit('PRESTAMPATI_ATTESTATI_UPDATED', {
          prestampatiAttestati: appliedPre,
          updatedAt: payload.prestampatiAttestatiUpdatedAt,
        });
      }
      if (payload.promemoriaCompleanniInviati && typeof payload.promemoriaCompleanniInviati === 'object' && !Array.isArray(payload.promemoriaCompleanniInviati)) {
        const merged = this.mergePromemoriaCompleanniMap(payload.promemoriaCompleanniInviati);
        this.cloudState.promemoriaCompleanniInviati = merged;
        this.emit('PROMEMORIA_COMPLEANNI_UPDATED', {
          promemoriaCompleanniInviati: merged,
        });
      }
      if (payload.promemoriaTurniInviati && typeof payload.promemoriaTurniInviati === 'object' && !Array.isArray(payload.promemoriaTurniInviati)) {
        const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_TURNI_LOG_V1', 'promemoriaTurniInviati', payload.promemoriaTurniInviati, 21);
        this.cloudState.promemoriaTurniInviati = merged;
        this.emit('PROMEMORIA_TURNI_UPDATED', { promemoriaTurniInviati: merged });
      }
      if (payload.promemoriaScadenzeFiscaliInviate && typeof payload.promemoriaScadenzeFiscaliInviate === 'object' && !Array.isArray(payload.promemoriaScadenzeFiscaliInviate)) {
        const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_FISCALI_LOG_V1', 'promemoriaScadenzeFiscaliInviate', payload.promemoriaScadenzeFiscaliInviate, 120);
        this.cloudState.promemoriaScadenzeFiscaliInviate = merged;
        this.emit('PROMEMORIA_SCADENZE_FISCALI_UPDATED', { promemoriaScadenzeFiscaliInviate: merged });
      }
      if (payload.promemoriaScadenzeMezziInviate && typeof payload.promemoriaScadenzeMezziInviate === 'object' && !Array.isArray(payload.promemoriaScadenzeMezziInviate)) {
        const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_MEZZI_LOG_V1', 'promemoriaScadenzeMezziInviate', payload.promemoriaScadenzeMezziInviate, 45);
        this.cloudState.promemoriaScadenzeMezziInviate = merged;
        this.emit('PROMEMORIA_SCADENZE_MEZZI_UPDATED', { promemoriaScadenzeMezziInviate: merged });
      }
      if (payload.promemoriaTurniScopertiInviati && typeof payload.promemoriaTurniScopertiInviati === 'object' && !Array.isArray(payload.promemoriaTurniScopertiInviati)) {
        const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_TURNI_SCOPERTI_LOG_V1', 'promemoriaTurniScopertiInviati', payload.promemoriaTurniScopertiInviati, 14);
        this.cloudState.promemoriaTurniScopertiInviati = merged;
        this.emit('PROMEMORIA_TURNI_SCOPERTI_UPDATED', { promemoriaTurniScopertiInviati: merged });
      }
      if (Array.isArray(payload.auditLog)) {
        // Sola lettura legacy da sync_shards/config: unisce con storico locale/audit_log deduplicando e senza re-inviare
        this.recordKnownAuditLogEntries(payload.auditLog);
        const currentPool = mergeAuditLogEntries(
          getAuditLogEntries(),
          Array.isArray(this.cloudState.auditLog) ? this.cloudState.auditLog : []
        );
        const mergedAudit = salvaAuditLogEntries(mergeAuditLogEntries(currentPool, payload.auditLog));
        this.cloudState.auditLog = mergedAudit;
        this.emit('AUDIT_LOG_UPDATED', { auditLog: mergedAudit });
      }
      if (Array.isArray(payload.libriSocialiVerbali) || Array.isArray(payload.libriSocialiDelibere)) {
        const incomingTs = typeof payload.libriSocialiUpdatedAt === 'number' ? payload.libriSocialiUpdatedAt : 0;
        if (incomingTs >= getLibriSocialiUpdatedAt()) {
          if (Array.isArray(payload.libriSocialiVerbali)) this.cloudState.libriSocialiVerbali = payload.libriSocialiVerbali;
          if (Array.isArray(payload.libriSocialiDelibere)) this.cloudState.libriSocialiDelibere = payload.libriSocialiDelibere;
          this.cloudState.libriSocialiUpdatedAt = incomingTs;
          applicaLibriSocialiDaSync(payload.libriSocialiVerbali, payload.libriSocialiDelibere, incomingTs);
          this.emit('LIBRI_SOCIALI_UPDATED', {
            verbali: payload.libriSocialiVerbali || [],
            delibere: payload.libriSocialiDelibere || [],
            updatedAt: incomingTs,
          });
        }
      }
      if (Array.isArray(payload.richiesteReintegroMagazzino)) {
        const incomingTs = typeof payload.richiesteReintegroUpdatedAt === 'number' ? payload.richiesteReintegroUpdatedAt : 0;
        if (incomingTs >= getRichiesteReintegroUpdatedAt()) {
          this.cloudState.richiesteReintegroMagazzino = payload.richiesteReintegroMagazzino;
          this.cloudState.richiesteReintegroUpdatedAt = incomingTs;
          applicaRichiesteReintegroDaSync(payload.richiesteReintegroMagazzino, incomingTs);
          this.emit('RICHIESTE_REINTEGRO_UPDATED', {
            richieste: payload.richiesteReintegroMagazzino,
            updatedAt: incomingTs,
          });
        }
      }
      if (Array.isArray(payload.rifornimentiMezzi)) {
        const incomingTs = typeof payload.rifornimentiUpdatedAt === 'number' ? payload.rifornimentiUpdatedAt : 0;
        if (incomingTs >= getRifornimentiUpdatedAt() && (incomingTs > 0 || payload.rifornimentiMezzi.length > 0)) {
          const merged = mergeRifornimentiCloud(payload.rifornimentiMezzi, incomingTs);
          this.cloudState.rifornimentiMezzi = merged.lista;
          this.cloudState.rifornimentiUpdatedAt = merged.updatedAt;
          this.emit('RIFORNIMENTI_MEZZI_UPDATED', merged);
        }
      }
      if (Array.isArray(payload.metodiPagamentoCarburante)) {
        const incomingTs =
          typeof payload.metodiPagamentoCarburanteUpdatedAt === 'number'
            ? payload.metodiPagamentoCarburanteUpdatedAt
            : 0;
        if (
          incomingTs >= getMetodiPagamentoCarburanteUpdatedAt() &&
          (incomingTs > 0 || payload.metodiPagamentoCarburante.length > 0)
        ) {
          const merged = mergeMetodiPagamentoCarburanteCloud(payload.metodiPagamentoCarburante, incomingTs);
          this.cloudState.metodiPagamentoCarburante = merged.lista;
          this.cloudState.metodiPagamentoCarburanteUpdatedAt = merged.updatedAt;
          this.emit('METODI_PAGAMENTO_CARBURANTE_UPDATED', merged);
        }
      }
      if (Array.isArray(payload.segnalazioniGuastiMezzi)) {
        const incomingTs = typeof payload.segnalazioniGuastiUpdatedAt === 'number' ? payload.segnalazioniGuastiUpdatedAt : 0;
        if (
          incomingTs >= getSegnalazioniGuastiUpdatedAt() &&
          (incomingTs > 0 || payload.segnalazioniGuastiMezzi.length > 0)
        ) {
          const merged = mergeSegnalazioniGuastiCloud(payload.segnalazioniGuastiMezzi, incomingTs);
          this.cloudState.segnalazioniGuastiMezzi = merged.lista;
          this.cloudState.segnalazioniGuastiUpdatedAt = merged.updatedAt;
          this.emit('GUASTI_MEZZI_UPDATED', merged);
        }
      }
      if (Array.isArray(payload.documentiAssociativiSop)) {
        const incomingTs = typeof payload.documentiSopUpdatedAt === 'number' ? payload.documentiSopUpdatedAt : 0;
        if (incomingTs >= getDocumentiSopUpdatedAt()) {
          const merged = mergeDocumentiSopCloud(payload.documentiAssociativiSop, incomingTs);
          this.cloudState.documentiAssociativiSop = merged.lista;
          this.cloudState.documentiSopUpdatedAt = merged.updatedAt;
          this.emit('DOCUMENTI_SOP_UPDATED', merged);
        }
      }
      if (Array.isArray(payload.telefoniServizio)) {
        const incomingTs = typeof payload.telefoniServizioUpdatedAt === 'number' ? payload.telefoniServizioUpdatedAt : 0;
        if (incomingTs >= getTelefoniServizioUpdatedAt()) {
          const clean = salvaTelefoniServizio(payload.telefoniServizio, incomingTs, { dispatchEvent: true });
          this.cloudState.telefoniServizio = clean;
          this.cloudState.telefoniServizioUpdatedAt = incomingTs || Date.now();
          this.emit('TELEFONI_SERVIZIO_UPDATED', { telefoni: clean, updatedAt: this.cloudState.telefoniServizioUpdatedAt });
        }
      }
      if (Array.isArray(payload.convocazioniAssemblee) || Array.isArray(payload.sondaggiRapidi)) {
        const incomingTs = typeof payload.assembleeSondaggiUpdatedAt === 'number' ? payload.assembleeSondaggiUpdatedAt : 0;
        if (incomingTs >= getAssembleeSondaggiUpdatedAt()) {
          const merged = mergeAssembleeSondaggiCloud({
            convocazioni: payload.convocazioniAssemblee || [],
            sondaggi: payload.sondaggiRapidi || [],
            updatedAt: incomingTs,
          });
          this.cloudState.convocazioniAssemblee = merged.convocazioni;
          this.cloudState.sondaggiRapidi = merged.sondaggi;
          this.cloudState.assembleeSondaggiUpdatedAt = merged.updatedAt;
          this.emit('ASSEMBLEE_SONDAGGI_UPDATED', merged);
        }
      }
      if (Array.isArray(payload.linkRisorse)) {
        const incomingTs = typeof payload.linkRisorseUpdatedAt === 'number' ? payload.linkRisorseUpdatedAt : 0;
        if (incomingTs >= getLinkRisorseUpdatedAt()) {
          const clean = salvaLinkRisorse(payload.linkRisorse, incomingTs, { dispatchEvent: true });
          this.cloudState.linkRisorse = clean;
          this.cloudState.linkRisorseUpdatedAt = incomingTs || Date.now();
          this.emit('LINK_RISORSE_UPDATED', { linkRisorse: clean, updatedAt: this.cloudState.linkRisorseUpdatedAt });
        }
      }
      if (typeof payload.publicAppUrl === 'string' && payload.publicAppUrl.trim() && !isProtectedAiStudioHost(payload.publicAppUrl)) {
        const saved = saveConfiguredPublicUrlLocal(payload.publicAppUrl);
        this.cloudState.publicAppUrl = saved;
        if (!this.isServerlessStaticHost() && saved) {
          fetch(`${this.getApiBaseUrl()}/api/event`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'UPDATE_PUBLIC_APP_URL', data: { publicAppUrl: saved } }),
            cache: 'no-store',
          }).catch(() => {});
        }
        this.emit('PUBLIC_APP_URL_UPDATED', { publicAppUrl: saved });
      }
    }
    if (shardId === 'servizi') {
      if (Array.isArray(payload.serviziArchivio)) {
        const codiciElim = Array.isArray(payload.codiciEliminati) ? payload.codiciEliminati : [];
        const pendingAuto = this.readPendingAutonomousMission();
        const extraPendingList: any[] = [];
        if (pendingAuto && pendingAuto.codice && !codiciElim.includes(pendingAuto.codice)) {
          const pendItem =
            pendingAuto.archiveItem && pendingAuto.archiveItem.codice === pendingAuto.codice
              ? {
                  ...pendingAuto.archiveItem,
                  tempi: mergeOperativeTimesImmutable(pendingAuto.archiveItem.tempi || {}, pendingAuto.times || this.cloudState.operativeTimes || {}),
                }
              : this.buildAutonomousArchiveItem(
                  pendingAuto.mission,
                  mergeOperativeTimesImmutable(pendingAuto.times || {}, this.cloudState.operativeTimes || {})
                );
          extraPendingList.push(pendItem);
        }
        const localSignedOrViewed = (Array.isArray(this.cloudState.serviziArchivio) ? this.cloudState.serviziArchivio : []).filter(
          (s: any) =>
            s &&
            (s.codice || s.id) &&
            !codiciElim.includes(String(s.codice || '').trim()) &&
            !codiciElim.includes(String(s.id || '').trim()) &&
            Boolean(
              s.firmaOperatoreCentrale ||
                (s.operatoreCentraleNome && s.dataFirmaCentrale) ||
                s.visionatoDaCentrale
            )
        );
        if (localSignedOrViewed.length > 0) {
          extraPendingList.push(...localSignedOrViewed);
        }
        const puliti = mergeServiziArchivioSafe(payload.serviziArchivio, extraPendingList, codiciElim);
        this.cloudState.serviziArchivio = puliti;
        this.cloudState.codiciEliminati = codiciElim;
        saveServiziArchivioToLocalStorage(puliti);
        this.emit('SERVIZI_ARCHIVIO_UPDATED', {
          serviziArchivio: puliti,
          codiciEliminati: codiciElim,
        });
      }
      if (Array.isArray(payload.serviziCestino)) {
        const cestinoPulito = payload.serviziCestino
          .filter((x: any) => x && (x.codice || x.id))
          .slice(0, 100);
        this.cloudState.serviziCestino = cestinoPulito;
        this.saveServiziCestinoLocal(cestinoPulito);
        this.emit('SERVIZI_CESTINO_UPDATED', { serviziCestino: cestinoPulito });
      }
      if (Array.isArray(payload.corsiFormazione)) {
        const corsiPuliti = stripLegacyCorsi(payload.corsiFormazione);
        this.cloudState.corsiFormazione = corsiPuliti;
        this.emit('CORSI_UPDATED', { corsiFormazione: corsiPuliti });
      }
      if (Array.isArray(payload.noteDiDebito)) {
        this.cloudState.noteDiDebito = payload.noteDiDebito;
        this.emit('NOTE_DEBITO_UPDATED', { noteDiDebito: payload.noteDiDebito });
      }
      if (Array.isArray(payload.ricevuteContabilita)) {
        this.cloudState.ricevuteContabilita = payload.ricevuteContabilita;
        this.emit('RICEVUTE_CONTABILITA_UPDATED', { ricevuteContabilita: payload.ricevuteContabilita });
      }
      if (Array.isArray(payload.tessereAssociative)) {
        const { lista: tesserePulite } = filtraTessereProvaRimosse(payload.tessereAssociative);
        this.cloudState.tessereAssociative = tesserePulite;
        this.emit('TESSERE_UPDATED', { tessereAssociative: tesserePulite });
      }
      if (Array.isArray(payload.altreEntrateUscite)) {
        this.cloudState.altreEntrateUscite = payload.altreEntrateUscite;
        this.emit('ALTRE_ENTRATE_USCITE_UPDATED', { altreEntrateUscite: payload.altreEntrateUscite });
      }
      if (Array.isArray(payload.costiGestione)) {
        this.cloudState.costiGestione = payload.costiGestione;
        this.emit('COSTI_GESTIONE_UPDATED', { costiGestione: payload.costiGestione });
      }
    }
    if (shardId === 'mission') {
      const prevActiveSpeaker = this.cloudState.radioPtt?.activeSpeaker || null;
      const prevEmergency = this.cloudState.radioEmergency || null;

      const prevTimes = this.cloudState.operativeTimes || {};
      const prevKmIni = this.cloudState.kmInizio ?? '';
      const prevKmFin = this.cloudState.kmFine ?? '';
      const prevDatiDest = this.cloudState.datiDestinazione || null;

      if (payload.operativeTimes && typeof payload.operativeTimes === 'object') {
        const isSameMission = Boolean(
          payload.activeMission && prevMission && payload.activeMission.codice === prevMission.codice
        );
        if (isSameMission) {
          this.cloudState.operativeTimes = mergeOperativeTimesImmutable(prevTimes, payload.operativeTimes);
        }
      }

      if (isRemoteLiveDelta) {
        const effectiveIncomingMission =
          payload.activeMission && !this.isServiceClosedCode(payload.activeMission.codice)
            ? payload.activeMission
            : null;
        if (effectiveIncomingMission && (!prevMission || effectiveIncomingMission.codice !== prevMission.codice)) {
          this.emit('MISSION_DISPATCHED', {
            mission: effectiveIncomingMission,
            ringing: payload.ringing,
          });
        } else if (!effectiveIncomingMission && prevMission && !protectedPendingAutoMission) {
          this.emit('MISSION_CLEARED', { forceClear: true, clearedCode: prevMission.codice });
        } else if (effectiveIncomingMission && prevMission && effectiveIncomingMission.codice === prevMission.codice) {
          const prevDraftSig = JSON.stringify({
            m: prevMission.manovreEffettuatePatologie || '',
            n: prevMission.noteNonVet || '',
            c: prevMission.campiCompilatiDa || null,
            v: prevMission.convalidaCapoServizio || null,
            pv: prevMission.presaVisioneCentraleAutonomo || null,
            cs: prevMission.capoServizioId || prevMission.capoServizioNome || '',
          });
          const nextDraftSig = JSON.stringify({
            m: payload.activeMission.manovreEffettuatePatologie || '',
            n: payload.activeMission.noteNonVet || '',
            c: payload.activeMission.campiCompilatiDa || null,
            v: payload.activeMission.convalidaCapoServizio || null,
            pv: payload.activeMission.presaVisioneCentraleAutonomo || null,
            cs: payload.activeMission.capoServizioId || payload.activeMission.capoServizioNome || '',
          });
          if (prevDraftSig !== nextDraftSig) {
            this.emit('MISSION_DRAFT_UPDATED', {
              mission: payload.activeMission,
              codice: payload.activeMission.codice,
            });
          }
        }
        if (
          payload.operativeTimes &&
          JSON.stringify(prevTimes) !== JSON.stringify(this.cloudState.operativeTimes)
        ) {
          this.emit('OPERATIVE_TIMES_UPDATED', {
            times: this.cloudState.operativeTimes,
            codice: payload.activeMission?.codice,
          });
        }
        if (
          ('kmInizio' in payload && String(payload.kmInizio ?? '') !== String(prevKmIni)) ||
          ('kmFine' in payload && String(payload.kmFine ?? '') !== String(prevKmFin))
        ) {
          this.emit('KM_UPDATED', {
            kmInizio: payload.kmInizio ?? this.cloudState.kmInizio ?? '',
            kmFine: payload.kmFine ?? this.cloudState.kmFine ?? '',
            campiCompilatiDa: payload.activeMission?.campiCompilatiDa,
          });
        }
        if (
          'datiDestinazione' in payload &&
          JSON.stringify(prevDatiDest) !== JSON.stringify(payload.datiDestinazione || null)
        ) {
          this.emit('DATI_DESTINAZIONE_UPDATED', {
            dati: payload.datiDestinazione,
            codice: payload.activeMission?.codice,
            campiCompilatiDa: payload.activeMission?.campiCompilatiDa,
          });
        }
        if (payload.letturaConfermata === true && !prevLettura) {
          this.emit('MISSION_READ_CONFIRMED', { codice: payload.activeMission?.codice });
        }
        const rTs = Number(payload.ringing?.timestamp || 0);
        const isRingingFresh = !(rTs > 0 && Date.now() - rTs > 25000);
        if (
          payload.ringing?.active &&
          isRingingFresh &&
          (!prevRinging?.active || rTs !== Number(prevRinging?.timestamp || 0))
        ) {
          this.emit('RING_TRIGGERED', { ringing: payload.ringing });
        } else if (payload.ringing && !payload.ringing.active && prevRinging?.active) {
          this.emit('RING_STOPPED', {});
        }
      }
      if (payload.loggedSessions && typeof payload.loggedSessions === 'object') {
        const mergedSessions = mergeLoggedSessionsSafe(this.cloudState.loggedSessions, payload.loggedSessions);
        this.cloudState.loggedSessions = mergedSessions;
        if (Array.isArray(this.cloudState.volontari) && this.cloudState.volontari.length > 0) {
          let changedLog = false;
          const nextVols = this.cloudState.volontari.map((v: any) => {
            const sess = v?.id ? mergedSessions[v.id] : undefined;
            if (sess && Number(sess.updatedAt || 0) >= Number(v.loggatoUpdatedAt || 0)) {
              if (Boolean(v.loggato) !== Boolean(sess.loggato)) {
                changedLog = true;
                return { ...v, loggato: Boolean(sess.loggato), loggatoUpdatedAt: Number(sess.updatedAt || Date.now()) };
              }
            }
            return v;
          });
          if (changedLog) {
            this.cloudState.volontari = nextVols;
            this.emit('VOLONTARI_UPDATED', {
              volontari: nextVols,
              volontariEliminatiIds: normalizeDeletedIds(this.cloudState.volontariEliminatiIds),
            });
          }
        }
        this.emit('LOGGED_SESSIONS_UPDATED', { loggedSessions: mergedSessions });
      }
      if (Array.isArray(payload.notificheServiziProgrammati)) {
        const merged = mergeNotificheServiziProgrammati(
          this.cloudState.notificheServiziProgrammati || loadNotificheServiziProgrammati(),
          payload.notificheServiziProgrammati
        );
        const ts = Number(payload.notificheServiziProgrammatiUpdatedAt || Date.now());
        this.cloudState.notificheServiziProgrammati = merged;
        this.cloudState.notificheServiziProgrammatiUpdatedAt = Math.max(
          Number(this.cloudState.notificheServiziProgrammatiUpdatedAt || 0),
          ts
        );
        applicaNotificheServiziProgrammatiDaSync(merged, this.cloudState.notificheServiziProgrammatiUpdatedAt);
        this.emit('NOTIFICHE_SERVIZI_PROGRAMMATI_UPDATED', {
          notifiche: merged,
          updatedAt: this.cloudState.notificheServiziProgrammatiUpdatedAt,
        });
      }
      if (payload.posizioniVolontariLive && typeof payload.posizioniVolontariLive === 'object') {
        const prevMap = this.cloudState.posizioniVolontariLive && typeof this.cloudState.posizioniVolontariLive === 'object'
          ? { ...this.cloudState.posizioniVolontariLive }
          : {};
        let changed = false;
        for (const [vid, pos] of Object.entries<any>(payload.posizioniVolontariLive)) {
          if (!vid || !pos || typeof pos.lat !== 'number' || typeof pos.lng !== 'number') continue;
          const prevTs = Number(prevMap[vid]?.timestampMs || 0);
          const nextTs = Number(pos.timestampMs || 0);
          if (nextTs >= prevTs) {
            prevMap[vid] = pos;
            changed = true;
          }
        }
        if (changed) {
          this.cloudState.posizioniVolontariLive = prevMap;
          this.emit('VOLONTARI_GPS_UPDATED', { posizioni: prevMap });
        }
      }
      if (payload.activeShift) {
        const shiftChanged =
          !prevShift ||
          Boolean(payload.activeShift?.attivo) !== Boolean(prevShift?.attivo) ||
          String(payload.activeShift?.volontarioId || '') !== String(prevShift?.volontarioId || '') ||
          String(payload.activeShift?.orarioInizio || '') !== String(prevShift?.orarioInizio || '') ||
          String(payload.activeShift?.mezzoScelto || '') !== String(prevShift?.mezzoScelto || '') ||
          String(payload.activeShift?.qualificaTurno || '') !== String(prevShift?.qualificaTurno || '');
        if (shiftChanged) {
          this.emit('SHIFT_UPDATED', {
            shift: payload.activeShift,
            isInitialSync: !isRemoteLiveDelta,
          });
        }
      }
      if (payload.gpsPosition) {
        this.emit('GPS_UPDATED', { position: payload.gpsPosition });
      }
      if ('radioPtt' in payload || 'radioPttEnabled' in payload || 'radioPttActiveSpeaker' in payload) {
        const incomingRadioPtt = payload.radioPtt && typeof payload.radioPtt === 'object' ? payload.radioPtt : null;
        const nextEnabled =
          'radioPttEnabled' in payload
            ? Boolean(payload.radioPttEnabled)
            : incomingRadioPtt && 'enabled' in incomingRadioPtt
            ? Boolean(incomingRadioPtt.enabled)
            : Boolean(this.cloudState.radioPtt?.enabled ?? this.cloudState.radioPttEnabled);
        const rawSpeaker =
          'radioPttActiveSpeaker' in payload
            ? payload.radioPttActiveSpeaker
            : incomingRadioPtt && 'activeSpeaker' in incomingRadioPtt
            ? incomingRadioPtt.activeSpeaker
            : prevActiveSpeaker;
        const isFreshSpeaker =
          rawSpeaker &&
          typeof rawSpeaker === 'object' &&
          (!rawSpeaker.startedAt || Date.now() - Number(rawSpeaker.lastChunkAt || rawSpeaker.startedAt) < 15000);
        const nextSpeaker = isFreshSpeaker ? rawSpeaker : null;

        this.cloudState.radioPtt = {
          ...(this.cloudState.radioPtt || { enabled: false, activeSpeaker: null }),
          enabled: nextEnabled,
          toggledBy: payload.radioPttToggledBy ?? incomingRadioPtt?.toggledBy ?? this.cloudState.radioPtt?.toggledBy,
          toggledAt: payload.radioPttToggledAt ?? incomingRadioPtt?.toggledAt ?? this.cloudState.radioPtt?.toggledAt,
          codecMode: 'adpcm-24k',
          activeSpeaker: (nextEnabled || nextSpeaker?.isEmergency) ? nextSpeaker : null,
        };
        if (isRemoteLiveDelta && nextEnabled !== prevPttEnabled) {
          this.emit('RADIO_PTT_STATE', { radioPtt: this.cloudState.radioPtt });
        }
        const prevSpkId = prevActiveSpeaker?.speakerId || null;
        const nextSpkId = this.cloudState.radioPtt.activeSpeaker?.speakerId || null;
        if (isRemoteLiveDelta && prevSpkId !== nextSpkId) {
          this.emit('PTT_SPEAKER_CHANGED', {
            channelId: this.cloudState.radioPtt.activeSpeaker?.channelId || prevActiveSpeaker?.channelId || 'general',
            radioPtt: this.cloudState.radioPtt,
          });
        }
      }
      if (payload.radioGroupSpeakers && typeof payload.radioGroupSpeakers === 'object') {
        const nextMap = payload.radioGroupSpeakers as Record<string, any>;
        const currentGroups: any[] = Array.isArray(this.cloudState.radioGroups) ? this.cloudState.radioGroups : [];
        const allGroupIds = new Set<string>([...Object.keys(prevRadioGroupSpeakers), ...Object.keys(nextMap)]);
        allGroupIds.forEach((gid) => {
          const prevSpk = prevRadioGroupSpeakers[gid] || null;
          const rawNext = nextMap[gid] || null;
          const isFresh =
            rawNext &&
            typeof rawNext === 'object' &&
            (!rawNext.startedAt || Date.now() - Number(rawNext.lastChunkAt || rawNext.startedAt) < 15000);
          const nextSpk = isFresh ? rawNext : null;
          if ((prevSpk?.speakerId || null) !== (nextSpk?.speakerId || null)) {
            const grpBase = currentGroups.find((g: any) => String(g?.id || '') === gid);
            if (grpBase && isRemoteLiveDelta) {
              const updatedGrp = { ...grpBase, activeSpeaker: nextSpk };
              this.cloudState.radioGroups = currentGroups.map((g: any) => (String(g?.id || '') === gid ? updatedGrp : g));
              this.emit('PTT_SPEAKER_CHANGED', {
                channelId: gid,
                groupId: gid,
                activeSpeaker: nextSpk,
                radioGroup: updatedGrp,
              });
            }
          }
        });
      }
      if (payload.radioEmergency && typeof payload.radioEmergency === 'object') {
        const emTs = Number(payload.radioEmergency.triggeredAt || 0);
        const emFresh = !payload.radioEmergency.active || !emTs || Date.now() - emTs < 120000;
        const normalizedEm = emFresh
          ? payload.radioEmergency
          : { active: false, triggeredBy: payload.radioEmergency.triggeredBy, triggeredAt: emTs, message: '' };
        this.cloudState.radioEmergency = normalizedEm;
        const emChanged =
          Boolean(normalizedEm.active) !== Boolean(prevEmergency?.active) ||
          Number(normalizedEm.triggeredAt || 0) !== Number(prevEmergency?.triggeredAt || 0);
        if (isRemoteLiveDelta && emChanged) {
          this.emit('RADIO_EMERGENCY_STATE', {
            radioEmergency: normalizedEm,
            radioPtt: this.cloudState.radioPtt,
          });
        }
      }
      // Relay audio PTT/Emergenza via Firestore per device su account/istanze diversi senza WebSocket condiviso
      if (isRemoteLiveDelta && payload.radioAudioBurst && typeof payload.radioAudioBurst === 'object') {
        const burst = payload.radioAudioBurst;
        const burstId = String(burst.burstId || '');
        const burstTs = Number(burst.ts || 0);
        const isFreshBurst = burstId && burstId !== this.lastProcessedCloudBurstId && (!burstTs || Date.now() - burstTs < 6000);
        if (isFreshBurst && Array.isArray(burst.chunks) && burst.chunks.length > 0) {
          this.lastProcessedCloudBurstId = burstId;
          for (const ch of burst.chunks) {
            if (!ch || !ch.payloadBase64) continue;
            const spkId = String(ch.speakerId || '');
            const seqNum = Number(ch.seq || 0);
            const lastWsSeq = spkId ? (this.seenWsAudioSeqBySpeaker.get(spkId) || 0) : 0;
            if (seqNum > 0 && seqNum <= lastWsSeq) {
              continue; // Già ricevuto via WebSocket diretto: evita duplicazione
            }
            if (spkId && seqNum > lastWsSeq) {
              this.seenWsAudioSeqBySpeaker.set(spkId, seqNum);
            }
            this.emit('PTT_AUDIO_CHUNK', {
              channelId: ch.channelId || 'general',
              groupId: ch.channelId && ch.channelId !== 'general' && ch.channelId !== 'emergency' ? ch.channelId : undefined,
              speakerId: spkId,
              speakerName: ch.speakerName || '',
              role: ch.role || 'volontario',
              isEmergency: Boolean(ch.isEmergency || ch.channelId === 'emergency'),
              codec: ch.codec || 'adpcm24',
              payloadBase64: ch.payloadBase64,
              sampleRate: Number(ch.sampleRate) || 24000,
              seq: seqNum,
            });
          }
        }
      }
    }

    this.emit('POLL_SYNC', { ...this.cloudState });
  }

  private scheduleConfigDebounceTimer(debounceMs: number) {
    const delayMs = Math.max(this.CONFIG_DEBOUNCE_MS, debounceMs);
    if (this.shardDirtyTimers['config']) {
      // Se è già attivo un timer (5s o 60s) e la nuova richiesta è a bassa priorità (>= 60s), accoda sul timer esistente
      if (delayMs >= this.CONFIG_LOW_PRIORITY_DEBOUNCE_MS && this.configDebounceTargetAt > 0) {
        this.emitSyncBadgeState();
        return;
      }
      clearTimeout(this.shardDirtyTimers['config']);
      delete this.shardDirtyTimers['config'];
    }
    this.configDebounceTargetAt = Date.now() + delayMs;
    this.shardDirtyTimers['config'] = setTimeout(() => {
      delete this.shardDirtyTimers['config'];
      this.configDebounceTargetAt = 0;
      this.flushShardToFirestoreWithRetry('config');
    }, delayMs);
    this.emitSyncBadgeState();
  }

  private scheduleShardWrite(
    shardId: SyncShardId,
    patch: Record<string, any>,
    options?: { debounceMs?: number }
  ) {
    Object.assign(this.cloudState, patch);
    if (shardId === 'config') {
      this.persistConfigShardCacheToLocalStorage();
    }
    if (isDemoModeActive()) {
      return;
    }

    const hasFirestoreWriter = Boolean(this.firebaseSession.isAuthorized);
    const hasPinSyncWriter = Boolean(this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured');

    const isReadOnlyPinVolunteerShard =
      !hasFirestoreWriter &&
      ((this.pinSyncActive && this.pinSyncAccessLevel === 'volunteer') ||
        (shardId === 'volontari' && !this.hasLocalOperatorSession())) &&
      !this.VOLUNTEER_SAFE_PIN_SHARDS.has(shardId);

    // Registra lo shard come modificato localmente per proteggerlo da sovrascritture cloud finché il salvataggio non è confermato
    // (esclude gli shard solo-operatore quando il dispositivo è connesso come semplice volontario solo PIN)
    if (PERSISTENT_DATA_SHARDS.has(shardId) && !isReadOnlyPinVolunteerShard) {
      if (hasFirestoreWriter || hasPinSyncWriter || this.isCloudAuthStillInitializing()) {
        this.markShardDirtyLocal(shardId, 'pending_sync', undefined, false);
      } else {
        const msg =
          this.pinSyncStorageMode === 'unconfigured'
            ? 'Accesso solo PIN senza database Postgres su Vercel: modifica protetta in locale finché non colleghi Postgres o Cloud Sync Google.'
            : 'Cloud Sync non collegato: modifica protetta in locale e non ancora inviata al server.';
        this.markShardDirtyLocal(shardId, 'no_cloud_session', msg, true);
      }
    }

    if (isReadOnlyPinVolunteerShard) {
      return;
    }

    // Sincronizza istantaneamente sul backend Cloud Postgres PIN Sync (anche in dual-write per operatori Google!)
    const canPinWriteShardNow =
      hasPinSyncWriter &&
      (this.pinSyncAccessLevel === 'operator' || this.VOLUNTEER_SAFE_PIN_SHARDS.has(shardId));

    if (canPinWriteShardNow) {
      this.schedulePinSyncShardWrite(shardId);
    } else if (
      !hasPinSyncWriter &&
      this.pinSyncStorageMode !== 'unconfigured' &&
      (hasFirestoreWriter || this.hasLocalPinSession())
    ) {
      void this.activatePinCloudSync(false).then((res) => {
        if (
          res.active &&
          (res.accessLevel === 'operator' || this.VOLUNTEER_SAFE_PIN_SHARDS.has(shardId))
        ) {
          this.schedulePinSyncShardWrite(shardId);
        } else if (!res.active && !hasFirestoreWriter && PERSISTENT_DATA_SHARDS.has(shardId)) {
          if (res.accessLevel === 'volunteer' && !this.VOLUNTEER_SAFE_PIN_SHARDS.has(shardId)) {
            return;
          }
          this.markShardDirtyLocal(
            shardId,
            'no_cloud_session',
            res.error || 'Accesso solo PIN: collega Neon Postgres su Vercel oppure attiva Cloud Sync Google.',
            true
          );
        }
      });
    }

    if (!hasFirestoreWriter) return;

    // Se il primo snapshot di questo shard non è ancora arrivato da Firestore, accoda con sicurezza
    if (!this.shardLoadedFromCloud[shardId]) {
      this.pendingInitialWrites.add(shardId);
      return;
    }

    if (this.shardRetryTimers[shardId]) {
      clearTimeout(this.shardRetryTimers[shardId]);
      delete this.shardRetryTimers[shardId];
    }

    if (shardId === 'config') {
      const patchKeys = Object.keys(patch || {});
      const isLowPriorityConfigOnly =
        patchKeys.length > 0 &&
        patchKeys.every((k) => k === 'auditLog' || /^promemoria.*Inviat/i.test(k));
      const debounceMs =
        typeof options?.debounceMs === 'number'
          ? Math.max(this.CONFIG_DEBOUNCE_MS, options.debounceMs)
          : isLowPriorityConfigOnly
          ? this.CONFIG_LOW_PRIORITY_DEBOUNCE_MS
          : this.CONFIG_DEBOUNCE_MS;

      if (this.firestoreFlushInFlight['config']) {
        this.firestoreNeedsFollowup['config'] = true;
        this.configFollowupDebounceMs =
          this.configFollowupDebounceMs > 0
            ? Math.min(this.configFollowupDebounceMs, debounceMs)
            : debounceMs;
        this.emitSyncBadgeState();
        return;
      }

      this.scheduleConfigDebounceTimer(debounceMs);
      return;
    }

    // Salvataggio Cloud ISTANTANEO (leading-edge 0ms) per gli altri shard operativi:
    // raggruppa solo le chiamate sincrone nello stesso tick e, se una scrittura è già in volo, accoda 1 solo follow-up immediato.
    if (this.firestoreFlushInFlight[shardId]) {
      this.firestoreNeedsFollowup[shardId] = true;
      return;
    }
    if (this.shardDirtyTimers[shardId]) {
      return;
    }
    this.shardDirtyTimers[shardId] = setTimeout(() => {
      delete this.shardDirtyTimers[shardId];
      this.flushShardToFirestoreWithRetry(shardId);
    }, 0);
    this.emitSyncBadgeState();
  }

  private getPinSyncEndpointUrl(): string {
    if (typeof window === 'undefined') return '/api/pin-sync';
    const base = this.getApiBaseUrl();
    return base ? `${base}/api/pin-sync` : '/api/pin-sync';
  }

  private hasLocalPinSession(): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      if (localStorage.getItem('CROCE_ORO_UTENTE_CENTRALE')) return true;
      if (localStorage.getItem('CROCE_ORO_VOLONTARIO_LOGGATO')) return true;
      const rawTurno = localStorage.getItem('CROCE_ORO_SESSIONE_TURNO');
      if (rawTurno) {
        const parsed = JSON.parse(rawTurno);
        if (parsed && parsed.attivo === true && typeof parsed.volontarioId === 'string' && parsed.volontarioId.trim()) {
          return true;
        }
      }
      const servicePhoneSession = getSessioneTelefonoServizio();
      if (servicePhoneSession && servicePhoneSession.attivo && isTelefonoServizioId(servicePhoneSession.telefonoId)) return true;
    } catch {}
    return false;
  }

  private buildPinSyncAuthHeaders(useToken = true): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (useToken && this.pinSyncToken) {
      headers['Authorization'] = `Bearer ${this.pinSyncToken}`;
      return headers;
    }
    // 1. Volontario / Operatore / Dirigente loggato via PIN (invia anche eventuali hash candidati aggiornati)
    const pinVol = this.getActivePinVolunteerIdentity();
    if (pinVol?.id && pinVol.pinHashes.length > 0) {
      headers['X-Croce-Oro-Vol-Id'] = pinVol.id;
      headers['X-Croce-Oro-Pin-Hash'] = pinVol.pinHashes[0];
      if (pinVol.pinHashes.length > 1) {
        headers['X-Croce-Oro-Pin-Hash-Alt'] = pinVol.pinHashes.slice(1, 3).join(',');
      }
    }
    // 2. Amministratore Centrale loggato via PIN (verificato lato server contro process.env.ADMIN_SYNC_PIN)
    if (typeof localStorage !== 'undefined') {
      try {
        const rawCentrale = localStorage.getItem('CROCE_ORO_UTENTE_CENTRALE');
        if (rawCentrale) {
          const parsed = JSON.parse(rawCentrale);
          const id = String(parsed?.id || '').trim();
          const isRootAdmin = id === 'vol-admin' || id === 'admin-centrale-root' || (!id && Boolean(parsed?.isAdmin));
          const cleanPin = typeof parsed?.pin === 'string' ? parsed.pin.trim() : '';
          if (isRootAdmin && cleanPin.length >= 4 && cleanPin.length <= 16) {
            const adminHash = sha256Hex(`pin:vol-admin:${cleanPin}`);
            if (adminHash) {
              headers['X-Croce-Oro-Admin-Pin-Hash'] = adminHash;
            }
          }
        }
      } catch {}
    }
    return headers;
  }

  private async pinSyncFetch(url: string, init: RequestInit): Promise<Response> {
    const runWithTimeout = async (headers: Record<string, string>): Promise<Response> => {
      if (init.signal || init.keepalive || typeof AbortController === 'undefined') {
        return authFetch(url, { ...init, headers, cache: 'no-store' });
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 22000);
      try {
        return await authFetch(url, { ...init, headers, signal: ctrl.signal, cache: 'no-store' });
      } finally {
        clearTimeout(timer);
      }
    };

    const firstHeaders = {
      ...this.buildPinSyncAuthHeaders(true),
      ...(init.headers && typeof init.headers === 'object' ? (init.headers as Record<string, string>) : {}),
    };
    let resp = await runWithTimeout(firstHeaders);
    // Se il token HMAC in memoria è scaduto o la funzione serverless ha ruotato la chiave, riautentica 1 volta automaticamente
    if (resp.status === 401 && this.pinSyncToken) {
      this.setPinSyncTokenState(null);
      const retryHeaders = {
        ...this.buildPinSyncAuthHeaders(false),
        ...(init.headers && typeof init.headers === 'object' ? (init.headers as Record<string, string>) : {}),
      };
      resp = await runWithTimeout(retryHeaders);
    }
    return resp;
  }

  private computePinSyncAuthSignature(): string {
    const headers = this.buildPinSyncAuthHeaders(true);
    if (headers['Authorization']) {
      return `tok:${headers['Authorization'].slice(-24)}`;
    }
    const volId = headers['X-Croce-Oro-Vol-Id'] || '';
    const pinHash = headers['X-Croce-Oro-Pin-Hash'] || '';
    const pinHashAlt = headers['X-Croce-Oro-Pin-Hash-Alt'] || '';
    const adminHash = headers['X-Croce-Oro-Admin-Pin-Hash'] || '';
    if (!volId && !pinHash && !adminHash) {
      return 'anon';
    }
    return `v:${volId}|p:${pinHash}|a:${pinHashAlt}|adm:${adminHash}`;
  }

  public async activatePinCloudSync(forcePull = true): Promise<{
    active: boolean;
    storageMode: 'postgres' | 'file' | 'unconfigured' | 'unknown';
    accessLevel: 'operator' | 'volunteer' | 'none';
    error?: string;
  }> {
    if (typeof window === 'undefined' || isDemoModeActive()) {
      return { active: false, storageMode: 'unknown', accessLevel: 'none' };
    }
    const authSignature = this.computePinSyncAuthSignature();
    if (this.pinSyncAuthInFlight && this.pinSyncAuthInFlightSignature === authSignature) {
      return this.pinSyncAuthInFlight;
    }

    const generation = ++this.pinSyncAuthGeneration;
    const isStale = () => generation !== this.pinSyncAuthGeneration;

    const runAuth = async (): Promise<{
      active: boolean;
      storageMode: 'postgres' | 'file' | 'unconfigured' | 'unknown';
      accessLevel: 'operator' | 'volunteer' | 'none';
      error?: string;
    }> => {
      try {
        const pinVolSnapshot = this.getActivePinVolunteerIdentity();
        const resp = await this.pinSyncFetch(this.getPinSyncEndpointUrl(), {
          method: 'POST',
          body: JSON.stringify({ action: 'auth' }),
        });
        const json: any = await resp.json().catch(() => null);
        if (isStale()) {
          return {
            active: this.pinSyncActive,
            storageMode: this.pinSyncStorageMode,
            accessLevel: this.pinSyncAccessLevel,
          };
        }
        if (json?.storageMode) {
          this.pinSyncStorageMode = json.storageMode;
        }
        if (json?.sessionToken) {
          this.setPinSyncTokenState(String(json.sessionToken));
        }
        if (json?.accessLevel) {
          this.pinSyncAccessLevel = json.accessLevel;
        }
        if (json?.actorName) {
          this.pinSyncActorName = String(json.actorName);
        }

        if (resp.ok && json?.ok && this.pinSyncStorageMode !== 'unconfigured') {
          if (pinVolSnapshot?.id && pinVolSnapshot.pinHashes[0]) {
            this.verifiedPinHashByVolId.set(pinVolSnapshot.id, pinVolSnapshot.pinHashes[0]);
          }
          this.pinSyncActive = true;
          this.startPinSyncPolling();
          this.recomputeConnectionStatus();
          if (!this.firebaseSession.isAuthorized && this.pinSyncAccessLevel === 'volunteer') {
            for (const sid of Object.keys(this.dirtyLocalShards) as SyncShardId[]) {
              if (!this.VOLUNTEER_SAFE_PIN_SHARDS.has(sid)) {
                this.markShardCloudSynced(sid);
              }
            }
          }
          // Se ci sono modifiche locali in sospeso prima di attivare PIN Sync, caricale subito su Postgres prima del pull
          if (Object.keys(this.dirtyLocalShards).length > 0) {
            void this.retryDirtyLocalShards();
          }
          if (forcePull) {
            await this.pullPinSyncShards(true);
            if (isStale()) {
              return {
                active: this.pinSyncActive,
                storageMode: this.pinSyncStorageMode,
                accessLevel: this.pinSyncAccessLevel,
              };
            }
          }
          if (!this.pinSyncReadyEmitted) {
            this.pinSyncReadyEmitted = true;
            this.emit('pin_sync_ready', {
              storageMode: this.pinSyncStorageMode,
              accessLevel: this.pinSyncAccessLevel,
              versions: json?.versions || {},
            });
          }
          return {
            active: true,
            storageMode: this.pinSyncStorageMode,
            accessLevel: this.pinSyncAccessLevel,
          };
        }

        // Se l'utente non ha ancora fatto login PIN, fai almeno una sonda leggera dello stato storage
        if (!json?.storageMode) {
          const probe = await fetch(`${this.getPinSyncEndpointUrl()}?action=status`, { cache: 'no-store' })
            .then((r) => r.json())
            .catch(() => null);
          if (isStale()) {
            return {
              active: this.pinSyncActive,
              storageMode: this.pinSyncStorageMode,
              accessLevel: this.pinSyncAccessLevel,
            };
          }
          if (probe?.storageMode) {
            this.pinSyncStorageMode = probe.storageMode;
          }
        }

        // Se il server Vercel non ha ancora Postgres collegato o ha restituito un errore, conserva il motivo reale
        const effectiveError =
          this.pinSyncStorageMode === 'unconfigured'
            ? 'Su Vercel manca ancora il database Postgres collegato (Vercel → Storage → Create Database → Neon Postgres + Redeploy).'
            : json?.error ||
              (resp.ok
                ? 'Risposta non valida dal server di sincronizzazione (/api/pin-sync).'
                : `Errore server sincronizzazione (HTTP ${resp.status}).`);

        this.pinSyncActive = false;
        if (this.hasLocalPinSession() && effectiveError) {
          this.lastError = effectiveError;
        }
        this.recomputeConnectionStatus();
        return {
          active: false,
          storageMode: this.pinSyncStorageMode,
          accessLevel: this.pinSyncAccessLevel,
          error: effectiveError,
        };
      } catch (err: any) {
        const errMsg =
          err?.name === 'AbortError'
            ? 'Timeout di connessione verso il server di sincronizzazione (/api/pin-sync).'
            : err?.message || 'Errore di rete verso il server di sincronizzazione.';
        if (!isStale()) {
          this.pinSyncActive = false;
          if (this.hasLocalPinSession()) {
            this.lastError = errMsg;
          }
          this.recomputeConnectionStatus();
        }
        return {
          active: false,
          storageMode: this.pinSyncStorageMode,
          accessLevel: this.pinSyncAccessLevel,
          error: errMsg,
        };
      }
    };

    this.pinSyncAuthInFlightSignature = authSignature;
    const authPromise = runAuth().finally(() => {
      if (isStale()) return;
      this.pinSyncAuthInFlight = null;
      this.pinSyncAuthInFlightSignature = null;
      this.pinSyncInitialCheckDone = true;
      if (!this.hasActiveCloudWriteChannel() && this.firebaseSession.ready) {
        this.escalatePendingShardsIfNoCloudChannel();
      } else {
        this.emitCloudSaveStatus();
      }
    });
    this.pinSyncAuthInFlight = authPromise;
    return authPromise;
  }

  private setPinSyncTokenState(token: string | null): void {
    this.pinSyncToken = token;
    setApiAuthPinSyncToken(token);
  }

  public deactivatePinCloudSync() {
    this.pinSyncAuthGeneration += 1;
    this.pinSyncAuthInFlight = null;
    this.pinSyncAuthInFlightSignature = null;
    this.setPinSyncTokenState(null);
    this.pinSyncActive = false;
    this.pinSyncAccessLevel = 'none';
    this.pinSyncActorName = null;
    this.pinSyncReadyEmitted = false;
    if (this.pinSyncPollTimer) {
      clearInterval(this.pinSyncPollTimer);
      this.pinSyncPollTimer = null;
    }
    this.recomputeConnectionStatus();
  }

  private startPinSyncPolling() {
    if (isDemoModeActive() || this.pinSyncPollTimer || typeof window === 'undefined') return;
    // Polling alleggerito ogni 15 secondi (riduce ~70% le chiamate Vercel/Postgres; ritorno in primo piano forza già un pull immediato)
    this.pinSyncPollTimer = setInterval(() => {
      if (!this.pinSyncActive || this.pinSyncStorageMode === 'unconfigured') return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void this.pullPinSyncShards(false);
    }, 15_000);
  }

  public async pullPinSyncShards(fullRefresh = false): Promise<{
    updatedShards: SyncShardId[];
    storageMode: string;
  }> {
    const updatedShards: SyncShardId[] = [];
    if (this.pinSyncInFlightPoll && !fullRefresh) {
      return { updatedShards, storageMode: this.pinSyncStorageMode };
    }
    this.pinSyncInFlightPoll = true;
    try {
      const versionPairs = fullRefresh
        ? ''
        : Object.entries(this.pinSyncShardVersions)
            .filter(([, v]) => typeof v === 'number' && v > 0)
            .map(([k, v]) => `${k}:${v}`)
            .join(',');
      const url = versionPairs
        ? `${this.getPinSyncEndpointUrl()}?versions=${encodeURIComponent(versionPairs)}`
        : this.getPinSyncEndpointUrl();
      const resp = await this.pinSyncFetch(url, { method: 'GET' });
      const json: any = await resp.json().catch(() => null);
      if (json?.sessionToken) {
        this.setPinSyncTokenState(String(json.sessionToken));
      }
      if (json?.storageMode) {
        this.pinSyncStorageMode = json.storageMode;
      }
      if (!resp.ok || !json?.ok) {
        return { updatedShards, storageMode: this.pinSyncStorageMode };
      }

      const shardsObj = json?.shards && typeof json.shards === 'object' ? json.shards : {};
      for (const sid of ALL_SHARD_IDS) {
        const entry = shardsObj[sid];
        if (!entry || !entry.payload || typeof entry.payload !== 'object') continue;
        const incomingVer = Number(entry.version) || 1;
        const prevVer = Number(this.pinSyncShardVersions[sid] || 0);
        if (!fullRefresh && incomingVer <= prevVer) continue;
        this.pinSyncShardVersions[sid] = incomingVer;
        // Protezione anti-sovrascrittura: se questo dispositivo ha modifiche locali non ancora salvate su Postgres,
        // NON sostituirle con i dati vecchi del server, ma rilancia il salvataggio delle modifiche locali!
        if (this.dirtyLocalShards[sid]) {
          this.hydrateDirtyShardFromLocalStorage(sid);
          this.schedulePinSyncShardWrite(sid);
          continue;
        }
        const isLiveDelta = prevVer > 0;
        this.applyCloudShardPayload(sid, entry.payload, isLiveDelta);
        updatedShards.push(sid);
      }

      return { updatedShards, storageMode: this.pinSyncStorageMode };
    } catch {
      return { updatedShards, storageMode: this.pinSyncStorageMode };
    } finally {
      this.pinSyncInFlightPoll = false;
    }
  }

  private schedulePinSyncShardWrite(shardId: SyncShardId) {
    if (this.pinSyncFlushInFlight[shardId]) {
      this.pinSyncNeedsFollowup[shardId] = true;
      return;
    }
    if (this.pinSyncWriteTimers[shardId]) {
      return;
    }
    // Salvataggio istantaneo (0ms leading-edge) con keepalive automatico per resistere a standby/chiusura app
    this.pinSyncWriteTimers[shardId] = setTimeout(() => {
      delete this.pinSyncWriteTimers[shardId];
      void this.flushShardToPinSync(shardId, false, true);
    }, 0);
  }

  private async sendPinSyncVolunteerAppend(
    kind: 'timbratura' | 'checklist' | 'servizio_archivio' | 'rifornimento' | 'guasto' | 'volontario_profilo',
    record: any
  ): Promise<boolean> {
    if (typeof window === 'undefined' || !record || typeof record !== 'object') return false;
    if (this.pinSyncStorageMode === 'unconfigured') return false;
    try {
      if (!this.pinSyncActive && this.hasLocalPinSession()) {
        const res = await this.activatePinCloudSync(false);
        if (!res.active || res.storageMode === 'unconfigured') return false;
      }
      if (!this.pinSyncActive) return false;

      const bodyStr = JSON.stringify({
        action: 'volunteer_append',
        kind,
        record,
      });
      const resp = await this.pinSyncFetch(this.getPinSyncEndpointUrl(), {
        method: 'POST',
        body: bodyStr,
        ...(bodyStr.length < 55000 ? { keepalive: true } : {}),
      });
      const json: any = await resp.json().catch(() => null);
      if (json?.sessionToken) {
        this.setPinSyncTokenState(String(json.sessionToken));
      }
      if (resp.ok && json?.ok) {
        if (json.shardId && typeof json.version === 'number') {
          this.pinSyncShardVersions[json.shardId as SyncShardId] = json.version;
          if (!this.firebaseSession.isAuthorized) {
            this.markShardCloudSynced(json.shardId as SyncShardId);
          }
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  private async flushShardToPinSync(shardId: SyncShardId, seedOnly = false, useKeepalive = false): Promise<boolean> {
    if (!this.pinSyncActive || this.pinSyncStorageMode === 'unconfigured') return false;
    if (this.pinSyncAccessLevel === 'volunteer' && !this.VOLUNTEER_SAFE_PIN_SHARDS.has(shardId)) {
      return false;
    }
    this.pinSyncFlushInFlight[shardId] = true;
    try {
      const payload = this.getShardPayloadFromCache(shardId);
      const nextVer = (this.pinSyncShardVersions[shardId] || 0) + 1;
      const bodyStr = JSON.stringify({
        action: 'write',
        shardId,
        version: nextVer,
        payload,
        seedOnly,
      });
      const resp = await this.pinSyncFetch(this.getPinSyncEndpointUrl(), {
        method: 'POST',
        body: bodyStr,
        ...(useKeepalive && bodyStr.length < 55000 ? { keepalive: true } : {}),
      });
      const json: any = await resp.json().catch(() => null);
      if (json?.sessionToken) {
        this.setPinSyncTokenState(String(json.sessionToken));
      }
      if (resp.ok && json?.ok) {
        if (typeof json.version === 'number') {
          this.pinSyncShardVersions[shardId] = json.version;
        }
        // NON rimuovere PENDING_AUTONOMOUS_MISSION_KEY al solo ACK Postgres:
        // su dispositivi solo-PIN uno snapshot Firestore/Express precedente potrebbe ancora avere activeMission: null
        // finché la Centrale non processa volunteer_ops o finché il servizio non viene archiviato/chiuso.
        // Salvataggio confermato su Postgres: libera lo stato dirty locale (se non ci sono errori Firestore pendenti)
        if (!this.firebaseSession.isAuthorized) {
          this.markShardCloudSynced(shardId);
        }
        return true;
      }
      const errMsg = json?.error || `Errore salvataggio server PIN (${resp.status})`;
      if (!this.firebaseSession.isAuthorized) {
        this.markShardDirtyLocal(shardId, 'network_or_write_error', errMsg, true);
      }
      return false;
    } catch (err: any) {
      if (!this.firebaseSession.isAuthorized) {
        this.markShardDirtyLocal(
          shardId,
          'network_or_write_error',
          err?.message || 'Errore di rete durante il salvataggio su Postgres.',
          true
        );
      }
      return false;
    } finally {
      this.pinSyncFlushInFlight[shardId] = false;
      if (this.pinSyncNeedsFollowup[shardId]) {
        delete this.pinSyncNeedsFollowup[shardId];
        this.schedulePinSyncShardWrite(shardId);
      }
    }
  }

  public async seedShardsToPinSync(shards: Partial<Record<SyncShardId, Record<string, any>>>): Promise<{
    ok: boolean;
    updatedShards: string[];
    storageMode: string;
    error?: string;
  }> {
    if (!this.pinSyncActive) {
      await this.activatePinCloudSync(false);
    }
    if (!this.pinSyncActive || this.pinSyncStorageMode === 'unconfigured') {
      return {
        ok: false,
        updatedShards: [],
        storageMode: this.pinSyncStorageMode,
        error:
          this.pinSyncStorageMode === 'unconfigured'
            ? 'Collega un database Postgres gratuito su Vercel Storage (Neon Postgres) per abilitare la sincronizzazione PIN in produzione.'
            : 'Accedi con un profilo Operatore/Dirigente prima di sincronizzare i database.',
      };
    }
    try {
      const resp = await this.pinSyncFetch(this.getPinSyncEndpointUrl(), {
        method: 'POST',
        body: JSON.stringify({ action: 'seed', shards }),
      });
      const json: any = await resp.json().catch(() => null);
      if (json?.sessionToken) {
        this.setPinSyncTokenState(String(json.sessionToken));
      }
      if (resp.ok && json?.ok) {
        const versions = json?.versions && typeof json.versions === 'object' ? json.versions : {};
        for (const [sid, ver] of Object.entries(versions)) {
          if (typeof ver === 'number') {
            this.pinSyncShardVersions[sid as SyncShardId] = ver;
          }
        }
        return {
          ok: true,
          updatedShards: Object.keys(versions),
          storageMode: json.storageMode || this.pinSyncStorageMode,
        };
      }
      return {
        ok: false,
        updatedShards: [],
        storageMode: json?.storageMode || this.pinSyncStorageMode,
        error: json?.error || 'Errore pubblicazione su server PIN.',
      };
    } catch (err: any) {
      return {
        ok: false,
        updatedShards: [],
        storageMode: this.pinSyncStorageMode,
        error: err?.message || 'Errore di rete verso il server PIN.',
      };
    }
  }

  public async mirrorLoadedCloudStateToPinSync(): Promise<void> {
    if (typeof window === 'undefined' || isDemoModeActive()) return;
    if (!this.pinSyncActive) {
      const res = await this.activatePinCloudSync(false);
      if (!res.active || res.accessLevel !== 'operator') return;
    }
    if (this.pinSyncAccessLevel !== 'operator' || this.pinSyncStorageMode === 'unconfigured') return;
    const shards: Partial<Record<SyncShardId, Record<string, any>>> = {};
    for (const sid of ALL_SHARD_IDS) {
      shards[sid] = this.getShardPayloadFromCache(sid);
    }
    await this.seedShardsToPinSync(shards);
  }

  private flushShardToFirestoreWithRetry(shardId: SyncShardId, attempt = 0) {
    this.firestoreFlushInFlight[shardId] = true;
    this.emitSyncBadgeState();
    this.withTimeout(
      this.flushShardToFirestore(shardId),
      35000,
      `Timeout salvataggio Firestore (${shardId})`
    )
      .then(() => {
        this.shardRetryCounts[shardId] = 0;
        this.markShardCloudSynced(shardId);
        if (this.lastError && this.lastError.includes(shardId)) {
          this.lastError = null;
          this.recomputeConnectionStatus();
        }
      })
      .catch((err) => {
        const errMsg = err?.message || `Errore scrittura cloud (${shardId})`;
        console.warn(`[Realtime] Scrittura Firestore shard ${shardId} non riuscita (tentativo ${attempt + 1}):`, errMsg);
        this.lastError = errMsg;
        this.recomputeConnectionStatus();
        const isQuota = this.isQuotaErrorMessage(errMsg);
        const isPermDenied = this.isPermissionDeniedErrorMessage(errMsg);
        if (!isQuota && !isPermDenied && attempt < 2 && this.firebaseSession.isAuthorized) {
          const backoffMs = attempt === 0 ? 1500 : 4500;
          if (this.shardRetryTimers[shardId]) {
            clearTimeout(this.shardRetryTimers[shardId]);
          }
          this.shardRetryTimers[shardId] = setTimeout(() => {
            delete this.shardRetryTimers[shardId];
            this.flushShardToFirestoreWithRetry(shardId, attempt + 1);
          }, backoffMs);
          this.emitSyncBadgeState();
        } else {
          // Tutti i tentativi falliti, quota Firebase esaurita o permessi negati definitivi: mantieni protetto in locale!
          const friendlyMsg = isQuota
            ? 'Quota giornaliera Firebase raggiunta: le modifiche restano protette in locale sul dispositivo.'
            : isPermDenied
            ? `Permessi Firestore negati (${errMsg}): le modifiche restano protette in locale.`
            : `Salvataggio Cloud non riuscito (${errMsg}): le modifiche restano protette in locale.`;
          this.markShardDirtyLocal(
            shardId,
            isQuota ? 'quota_exceeded' : 'network_or_write_error',
            friendlyMsg,
            true
          );
        }
      })
      .finally(() => {
        this.firestoreFlushInFlight[shardId] = false;
        if (this.firestoreNeedsFollowup[shardId] && this.firebaseSession.isAuthorized) {
          delete this.firestoreNeedsFollowup[shardId];
          if (shardId === 'config') {
            const nextDelay = this.configFollowupDebounceMs || this.CONFIG_DEBOUNCE_MS;
            this.configFollowupDebounceMs = 0;
            this.scheduleConfigDebounceTimer(nextDelay);
          } else {
            this.flushShardToFirestoreWithRetry(shardId, 0);
          }
        }
        this.emitSyncBadgeState();
      });
  }

  private getShardPayloadFromCache(shardId: SyncShardId): Record<string, any> {
    switch (shardId) {
      case 'mission': {
        const rawNotifiche = Array.isArray(this.cloudState.notifiche) ? this.cloudState.notifiche.slice(-40) : [];
        let audioKept = 0;
        let audioBytes = 0;
        const sanitizedNotifiche = new Array(rawNotifiche.length);
        for (let i = rawNotifiche.length - 1; i >= 0; i--) {
          const item = rawNotifiche[i];
          if (item && typeof item === 'object' && item.audioDataUrl) {
            const len = String(item.audioDataUrl).length;
            if (audioKept < 4 && audioBytes + len < 350000) {
              audioKept++;
              audioBytes += len;
              sanitizedNotifiche[i] = item;
            } else {
              const { audioDataUrl: _dropped, ...rest } = item;
              sanitizedNotifiche[i] = rest;
            }
          } else {
            sanitizedNotifiche[i] = item;
          }
        }
        return {
          activeMission: this.cloudState.activeMission ?? null,
          letturaConfermata: Boolean(this.cloudState.letturaConfermata),
          operativeTimes: this.cloudState.operativeTimes || {},
          datiDestinazione: this.cloudState.datiDestinazione ?? null,
          kmInizio: this.cloudState.kmInizio || '',
          kmFine: this.cloudState.kmFine || '',
          ringing: this.cloudState.ringing || { active: false, source: '', soundType: 'telefono', timestamp: 0 },
          gpsPosition: this.cloudState.gpsPosition || null,
          posizioniVolontariLive:
            this.cloudState.posizioniVolontariLive && typeof this.cloudState.posizioniVolontariLive === 'object'
              ? this.cloudState.posizioniVolontariLive
              : {},
          notificheServiziProgrammati: Array.isArray(this.cloudState.notificheServiziProgrammati)
            ? this.cloudState.notificheServiziProgrammati.slice(0, 60)
            : loadNotificheServiziProgrammati().slice(0, 60),
          notificheServiziProgrammatiUpdatedAt:
            this.cloudState.notificheServiziProgrammatiUpdatedAt || getNotificheServiziProgrammatiUpdatedAt() || 0,
          activeShift: this.cloudState.activeShift || { attivo: false },
          loggedSessions: this.cloudState.loggedSessions || {},
          notifiche: sanitizedNotifiche.filter(Boolean),
          radioPttEnabled: Boolean(this.cloudState.radioPtt?.enabled ?? this.cloudState.radioPttEnabled),
          radioPttToggledBy: this.cloudState.radioPtt?.toggledBy || this.cloudState.radioPttToggledBy || null,
          radioPttToggledAt: this.cloudState.radioPtt?.toggledAt || this.cloudState.radioPttToggledAt || 0,
          radioPttActiveSpeaker: this.cloudState.radioPtt?.activeSpeaker || null,
          radioGroupSpeakers: this.cloudState.radioGroupSpeakers || {},
          radioEmergency: this.cloudState.radioEmergency || { active: false },
          codiciServiziChiusi: this.getCodiciServiziChiusiCached(),
          radioAudioBurst: null,
        };
      }
      case 'volontari':
        return {
          volontari: Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [],
          volontariEliminatiIds: normalizeDeletedIds(this.cloudState.volontariEliminatiIds),
          ...(this.cloudState.sollecitoFirmaPin ? { sollecitoFirmaPin: this.cloudState.sollecitoFirmaPin } : {}),
        };
      case 'servizi':
        return {
          serviziArchivio: Array.isArray(this.cloudState.serviziArchivio) ? this.cloudState.serviziArchivio : [],
          codiciEliminati: Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : [],
          corsiFormazione: stripLegacyCorsi(this.cloudState.corsiFormazione),
          noteDiDebito: Array.isArray(this.cloudState.noteDiDebito) ? this.cloudState.noteDiDebito : [],
          ricevuteContabilita: Array.isArray(this.cloudState.ricevuteContabilita) ? this.cloudState.ricevuteContabilita : [],
          tessereAssociative: Array.isArray(this.cloudState.tessereAssociative) ? this.cloudState.tessereAssociative : [],
          ...(Array.isArray(this.cloudState.altreEntrateUscite) ? { altreEntrateUscite: this.cloudState.altreEntrateUscite } : {}),
          ...(Array.isArray(this.cloudState.costiGestione) ? { costiGestione: this.cloudState.costiGestione } : {}),
        };
      case 'turni':
        return {
          turni: Array.isArray(this.cloudState.turni) ? normalizzaTurniSedi(this.cloudState.turni) : [],
        };
      case 'bacheca':
        return {
          bacheca: Array.isArray(this.cloudState.bacheca) ? normalizzaComunicazioniBacheca(this.cloudState.bacheca) : [],
          bachecaEliminatiIds: normalizeDeletedIds(this.cloudState.bachecaEliminatiIds),
          notificheBachecaRecenti: Array.isArray(this.cloudState.notificheBachecaRecenti) ? this.cloudState.notificheBachecaRecenti : [],
          giornaleBordo: Array.isArray(this.cloudState.giornaleBordo) ? this.cloudState.giornaleBordo : [],
        };
      case 'magazzino':
        return {
          magazzinoParti: Array.isArray(this.cloudState.magazzinoParti) ? this.cloudState.magazzinoParti : [],
          magazzinoMezzi: Array.isArray(this.cloudState.magazzinoMezzi) ? this.cloudState.magazzinoMezzi : [],
          magazzinoMezziUpdatedAt:
            typeof this.cloudState.magazzinoMezziUpdatedAt === 'number' && this.cloudState.magazzinoMezziUpdatedAt > 0
              ? this.cloudState.magazzinoMezziUpdatedAt
              : getLocalMagazzinoMezziUpdatedAt() || undefined,
          magazzinoVestiario: Array.isArray(this.cloudState.magazzinoVestiario) ? this.cloudState.magazzinoVestiario : [],
          attrezzatureOperative: Array.isArray(this.cloudState.attrezzatureOperative) ? this.cloudState.attrezzatureOperative : [],
          movimentiMagazzino: Array.isArray(this.cloudState.movimentiMagazzino) ? this.cloudState.movimentiMagazzino : [],
          ...(Array.isArray(this.cloudState.manutenzioniMezzi) ? { manutenzioniMezzi: this.cloudState.manutenzioniMezzi } : {}),
        };
      case 'timbrature': {
        const sediCurr = Array.isArray(this.cloudState.sedi)
          ? normalizzaListaSediAssociative(this.cloudState.sedi)
          : undefined;
        return {
          timbrature: Array.isArray(this.cloudState.timbrature) ? this.cloudState.timbrature : [],
          luoghiTimbratura: Array.isArray(this.cloudState.luoghiTimbratura)
            ? normalizzaListaLuoghiTimbratura(this.cloudState.luoghiTimbratura, sediCurr)
            : [],
        };
      }
      case 'indirizzi':
        return {
          indirizziCollezionati: Array.isArray(this.cloudState.indirizziCollezionati) ? this.cloudState.indirizziCollezionati : [],
          contatti: Array.isArray(this.cloudState.contatti) ? this.cloudState.contatti : [],
        };
      case 'checklists':
        return {
          checklistsTemplates: Array.isArray(this.cloudState.checklistsTemplates) ? this.cloudState.checklistsTemplates : [],
          checklistsCompilate: Array.isArray(this.cloudState.checklistsCompilate) ? this.cloudState.checklistsCompilate : [],
        };
      case 'config':
        return {
          sedi: Array.isArray(this.cloudState.sedi) ? normalizzaListaSediAssociative(this.cloudState.sedi) : [],
          datiCartaIntestata: this.cloudState.datiCartaIntestata || null,
          radioGroups: Array.isArray(this.cloudState.radioGroups) ? this.cloudState.radioGroups : [],
          publicAppUrl: this.cloudState.publicAppUrl || getConfiguredPublicUrl() || '',
          costiServizio: Array.isArray(this.cloudState.costiServizio) ? this.cloudState.costiServizio : undefined,
          mezziFlotta: Array.isArray(this.cloudState.mezziFlotta) ? this.cloudState.mezziFlotta : undefined,
          mezziFlottaUpdatedAt: this.cloudState.mezziFlottaUpdatedAt || undefined,
          catalogoMansioni: Array.isArray(this.cloudState.catalogoMansioni) ? this.cloudState.catalogoMansioni : undefined,
          categorieMansioni: Array.isArray(this.cloudState.categorieMansioni) ? this.cloudState.categorieMansioni : undefined,
          mansioniConfigUpdatedAt: this.cloudState.mansioniConfigUpdatedAt || undefined,
          customEmojiIcons: Array.isArray(this.cloudState.customEmojiIcons) ? this.cloudState.customEmojiIcons : undefined,
          customEmojiIconsUpdatedAt: this.cloudState.customEmojiIconsUpdatedAt || undefined,
          nomiDatabase: this.cloudState.nomiDatabase && typeof this.cloudState.nomiDatabase === 'object' ? this.cloudState.nomiDatabase : undefined,
          nomiDatabaseUpdatedAt: this.cloudState.nomiDatabaseUpdatedAt || undefined,
          tipologieMezzo: Array.isArray(this.cloudState.tipologieMezzo) ? this.cloudState.tipologieMezzo : undefined,
          tipologieMezzoUpdatedAt: this.cloudState.tipologieMezzoUpdatedAt || undefined,
          tipologieSede: Array.isArray(this.cloudState.tipologieSede) ? this.cloudState.tipologieSede : undefined,
          tipologieSedeUpdatedAt: this.cloudState.tipologieSedeUpdatedAt || undefined,
          tipiTurno: Array.isArray(this.cloudState.tipiTurno) ? this.cloudState.tipiTurno : undefined,
          tipiTurnoUpdatedAt: this.cloudState.tipiTurnoUpdatedAt || undefined,
          scadenzeFiscaliOdv: Array.isArray(this.cloudState.scadenzeFiscaliOdv) ? this.cloudState.scadenzeFiscaliOdv : undefined,
          configScadenzeFiscaliOdv:
            this.cloudState.configScadenzeFiscaliOdv && typeof this.cloudState.configScadenzeFiscaliOdv === 'object'
              ? this.cloudState.configScadenzeFiscaliOdv
              : undefined,
          scadenzeFiscaliUpdatedAt: this.cloudState.scadenzeFiscaliUpdatedAt || undefined,
          auleFormazione: Array.isArray(this.cloudState.auleFormazione) ? this.cloudState.auleFormazione : undefined,
          auleFormazioneUpdatedAt: this.cloudState.auleFormazioneUpdatedAt || undefined,
          impostazioniMacroCategorie:
            this.cloudState.impostazioniMacroCategorie && typeof this.cloudState.impostazioniMacroCategorie === 'object'
              ? this.cloudState.impostazioniMacroCategorie
              : undefined,
          impostazioniMacroCategorieUpdatedAt: this.cloudState.impostazioniMacroCategorieUpdatedAt || undefined,
          richiesteModificaDocumenti: Array.isArray(this.cloudState.richiesteModificaDocumenti)
            ? this.cloudState.richiesteModificaDocumenti
            : undefined,
          richiesteModificaDocumentiUpdatedAt: this.cloudState.richiesteModificaDocumentiUpdatedAt || undefined,
          listaAnimali: Array.isArray(this.cloudState.listaAnimali) ? this.cloudState.listaAnimali : undefined,
          listaAnimaliUpdatedAt: this.cloudState.listaAnimaliUpdatedAt || undefined,
          categorieDotazioneMezzi: Array.isArray(this.cloudState.categorieDotazioneMezzi)
            ? this.cloudState.categorieDotazioneMezzi
            : undefined,
          categorieDotazioneMezziUpdatedAt: this.cloudState.categorieDotazioneMezziUpdatedAt || undefined,
          rubricaNumeriUtili: Array.isArray(this.cloudState.rubricaNumeriUtili) ? this.cloudState.rubricaNumeriUtili : undefined,
          rubricaNumeriUtiliUpdatedAt: this.cloudState.rubricaNumeriUtiliUpdatedAt || undefined,
          modelliAttestatiCategoria:
            this.cloudState.modelliAttestatiCategoria && typeof this.cloudState.modelliAttestatiCategoria === 'object'
              ? sanitizzaModelliPerCloud(this.cloudState.modelliAttestatiCategoria)
              : undefined,
          modelliAttestatiUpdatedAt: this.cloudState.modelliAttestatiUpdatedAt || undefined,
          galleriaLoghiAttestati: Array.isArray(this.cloudState.galleriaLoghiAttestati)
            ? sanitizzaGalleriaPerCloud(this.cloudState.galleriaLoghiAttestati)
            : undefined,
          galleriaLoghiAttestatiUpdatedAt: this.cloudState.galleriaLoghiAttestatiUpdatedAt || undefined,
          prestampatiAttestati: Array.isArray(this.cloudState.prestampatiAttestati)
            ? sanitizzaPrestampatiPerCloud(this.cloudState.prestampatiAttestati)
            : undefined,
          prestampatiAttestatiUpdatedAt: this.cloudState.prestampatiAttestatiUpdatedAt || undefined,
          promemoriaCompleanniInviati:
            this.cloudState.promemoriaCompleanniInviati && typeof this.cloudState.promemoriaCompleanniInviati === 'object'
              ? this.cloudState.promemoriaCompleanniInviati
              : undefined,
          promemoriaTurniInviati:
            this.cloudState.promemoriaTurniInviati && typeof this.cloudState.promemoriaTurniInviati === 'object'
              ? this.cloudState.promemoriaTurniInviati
              : undefined,
          promemoriaScadenzeFiscaliInviate:
            this.cloudState.promemoriaScadenzeFiscaliInviate && typeof this.cloudState.promemoriaScadenzeFiscaliInviate === 'object'
              ? this.cloudState.promemoriaScadenzeFiscaliInviate
              : undefined,
          promemoriaScadenzeMezziInviate:
            this.cloudState.promemoriaScadenzeMezziInviate && typeof this.cloudState.promemoriaScadenzeMezziInviate === 'object'
              ? this.cloudState.promemoriaScadenzeMezziInviate
              : undefined,
          promemoriaTurniScopertiInviati:
            this.cloudState.promemoriaTurniScopertiInviati && typeof this.cloudState.promemoriaTurniScopertiInviati === 'object'
              ? this.cloudState.promemoriaTurniScopertiInviati
              : undefined,
          libriSocialiVerbali: Array.isArray(this.cloudState.libriSocialiVerbali) ? this.cloudState.libriSocialiVerbali : undefined,
          libriSocialiDelibere: Array.isArray(this.cloudState.libriSocialiDelibere) ? this.cloudState.libriSocialiDelibere : undefined,
          libriSocialiUpdatedAt: this.cloudState.libriSocialiUpdatedAt || undefined,
          richiesteReintegroMagazzino: Array.isArray(this.cloudState.richiesteReintegroMagazzino)
            ? this.cloudState.richiesteReintegroMagazzino.slice(0, 250)
            : undefined,
          richiesteReintegroUpdatedAt: this.cloudState.richiesteReintegroUpdatedAt || undefined,
          rifornimentiMezzi: Array.isArray(this.cloudState.rifornimentiMezzi)
            ? this.cloudState.rifornimentiMezzi.slice(0, 180)
            : undefined,
          rifornimentiUpdatedAt: this.cloudState.rifornimentiUpdatedAt || undefined,
          metodiPagamentoCarburante: Array.isArray(this.cloudState.metodiPagamentoCarburante)
            ? this.cloudState.metodiPagamentoCarburante.slice(0, 60)
            : undefined,
          metodiPagamentoCarburanteUpdatedAt: this.cloudState.metodiPagamentoCarburanteUpdatedAt || undefined,
          segnalazioniGuastiMezzi: Array.isArray(this.cloudState.segnalazioniGuastiMezzi)
            ? this.cloudState.segnalazioniGuastiMezzi.slice(0, 80)
            : undefined,
          segnalazioniGuastiUpdatedAt: this.cloudState.segnalazioniGuastiUpdatedAt || undefined,
          documentiAssociativiSop: Array.isArray(this.cloudState.documentiAssociativiSop)
            ? this.cloudState.documentiAssociativiSop.slice(0, 60)
            : undefined,
          documentiSopUpdatedAt: this.cloudState.documentiSopUpdatedAt || undefined,
          telefoniServizio: Array.isArray(this.cloudState.telefoniServizio)
            ? this.cloudState.telefoniServizio.slice(0, 80)
            : undefined,
          telefoniServizioUpdatedAt: this.cloudState.telefoniServizioUpdatedAt || undefined,
          convocazioniAssemblee: Array.isArray(this.cloudState.convocazioniAssemblee)
            ? this.cloudState.convocazioniAssemblee.slice(0, 50)
            : undefined,
          sondaggiRapidi: Array.isArray(this.cloudState.sondaggiRapidi)
            ? this.cloudState.sondaggiRapidi.slice(0, 60)
            : undefined,
          assembleeSondaggiUpdatedAt: this.cloudState.assembleeSondaggiUpdatedAt || undefined,
          linkRisorse: Array.isArray(this.cloudState.linkRisorse)
            ? normalizzaListaLinkRisorse(this.cloudState.linkRisorse).slice(0, 160)
            : undefined,
          linkRisorseUpdatedAt: this.cloudState.linkRisorseUpdatedAt || undefined,
        };
    }
  }

  private async flushShardToFirestore(
    shardId: SyncShardId,
    options?: { preferRest?: boolean; keepalive?: boolean }
  ) {
    if (!this.firebaseSession.isAuthorized) return;
    const payload = this.getShardPayloadFromCache(shardId);
    const configSig = shardId === 'config' ? computeConfigPayloadSignature(payload) : '';
    if (
      shardId === 'config' &&
      this.shardExists['config'] &&
      this.lastSyncedConfigPayloadSig &&
      configSig &&
      configSig === this.lastSyncedConfigPayloadSig
    ) {
      this.syncBadgeInFlightShards.delete(shardId);
      this.markShardCloudSynced('config');
      return;
    }

    this.syncBadgeInFlightShards.add(shardId);
    this.emitSyncBadgeState();
    try {
      const newVer = await writeShardDoc(
        shardId,
        payload,
        this.shardVersions[shardId] || 0,
        this.shardExists[shardId],
        options
      );
      this.shardExists[shardId] = true;
      this.shardVersions[shardId] = newVer;
      if (shardId === 'config' && configSig) {
        this.lastSyncedConfigPayloadSig = configSig;
      }
      this.syncBadgeInFlightShards.delete(shardId);
      this.markShardCloudSynced(shardId);
      if (shardId === 'volontari' && Array.isArray(payload?.volontari)) {
        syncPinResetProfilesFirestore(payload.volontari, this.pinResetProfilesReconciling).catch(() => {});
        syncPublicVolunteerRosterFirestore(payload.volontari, payload.volontariEliminatiIds).catch(() => {});
      }
      if (shardId === 'turni' || shardId === 'config') {
        const currTurni = shardId === 'turni' && Array.isArray(payload?.turni)
          ? payload.turni
          : Array.isArray(this.cloudState.turni)
            ? this.cloudState.turni
            : [];
        const currSedi = shardId === 'config' && Array.isArray(payload?.sedi)
          ? payload.sedi
          : Array.isArray(this.cloudState.sedi)
            ? this.cloudState.sedi
            : [];
        if (currTurni.length > 0 || currSedi.length > 0) {
          syncPublicBoardFirestore(currTurni, currSedi).catch(() => {});
        }
      }
      if (shardId === 'bacheca' || shardId === 'timbrature' || shardId === 'config') {
        const overrides: { bacheca?: any[]; sedi?: any[]; timbrature?: any[] } = {};
        if (shardId === 'bacheca' && Array.isArray(payload?.bacheca)) overrides.bacheca = payload.bacheca;
        if (shardId === 'config' && Array.isArray(payload?.sedi)) overrides.sedi = payload.sedi;
        if (shardId === 'timbrature' && Array.isArray(payload?.timbrature)) overrides.timbrature = payload.timbrature;
        // force=false: pubblica su public_raspberry solo se la firma dei dati è realmente cambiata
        this.publishRaspberryBoardNow(overrides, false).catch(() => {});
      }
    } finally {
      this.syncBadgeInFlightShards.delete(shardId);
      this.emitSyncBadgeState();
    }
  }

  /**
   * Riconcilia automaticamente eventuali nuovi account creati localmente (prima del login Google, offline o su altro host)
   * con lo shard `volontari` su Cloud Firestore ed Express, evitando che restino confinati sul solo dispositivo locale.
   */
  public async reconcileLocalVolontariWithCloud(localVolontari: any[], localDeletedIds: string[] = []): Promise<boolean> {
    if (!Array.isArray(localVolontari) || localVolontari.length === 0) return false;
    const deletedIds = normalizeDeletedIds([
      ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
      ...localDeletedIds,
    ]);
    const cloudList = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
    const cloudIds = new Set(cloudList.map((v: any) => v?.id).filter(Boolean));
    const missingInCloud = localVolontari.filter(
      (v: any) => v && v.id && !v.isPublicRosterOnly && !deletedIds.includes(v.id) && !cloudIds.has(v.id)
    );

    if (missingInCloud.length === 0) return false;

    const merged = mergeVolontariListsSafe(cloudList, localVolontari, deletedIds);
    this.cloudState.volontari = merged;
    this.cloudState.volontariEliminatiIds = deletedIds;

    if (this.firebaseSession.isAuthorized) {
      await this.flushShardToFirestore('volontari');
    }
    this.pushVolontariToExpressIfNeeded(merged, deletedIds);
    this.emit('VOLONTARI_UPDATED', { volontari: merged, volontariEliminatiIds: deletedIds });
    return true;
  }

  public getServiziArchivioCached(): any[] {
    return Array.isArray(this.cloudState.serviziArchivio) ? this.cloudState.serviziArchivio : [];
  }

  public getCodiciEliminatiCached(): string[] {
    return Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : [];
  }

  public getServiziCestinoCached(): any[] {
    if (Array.isArray(this.cloudState.serviziCestino)) {
      return this.cloudState.serviziCestino;
    }
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem('CROCE_ORO_SERVIZI_CESTINO');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.cloudState.serviziCestino = parsed;
            return parsed;
          }
        }
      } catch {}
    }
    return [];
  }

  private saveServiziCestinoLocal(list: any[]): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem('CROCE_ORO_SERVIZI_CESTINO', JSON.stringify(list.slice(0, 100)));
    } catch {}
  }

  private sanitizeItemForCestino(item: any, eliminatoDa?: string): any {
    const clone: any = { ...item };
    if (typeof clone.pdfBase64 === 'string' && clone.pdfBase64.length > 200_000) {
      delete clone.pdfBase64;
    }
    const nowMs = Date.now();
    return {
      ...clone,
      eliminatoAtMs: Number(clone.eliminatoAtMs || nowMs),
      eliminatoIl: clone.eliminatoIl || new Date(nowMs).toLocaleString('it-IT', { timeZone: 'Europe/Rome' }),
      eliminatoDa: eliminatoDa || clone.eliminatoDa || 'Amministratore',
    };
  }

  public restoreServiceFromCestino(itemOrCodice: any): boolean {
    const targetCod = typeof itemOrCodice === 'string'
      ? itemOrCodice.trim()
      : String(itemOrCodice?.codice || '').trim();
    const targetId = typeof itemOrCodice === 'object' && itemOrCodice?.id ? String(itemOrCodice.id).trim() : '';
    const currentCestino = this.getServiziCestinoCached();
    const matched = currentCestino.find((x: any) =>
      (targetCod && x?.codice === targetCod) || (targetId && x?.id === targetId)
    ) || (typeof itemOrCodice === 'object' ? itemOrCodice : null);
    if (!matched || (!matched.codice && !matched.id)) return false;

    const cleanCode = String(matched.codice || '').trim();
    const { eliminatoAtMs: _eMs, eliminatoIl: _eIl, eliminatoDa: _eDa, ...cleanItem } = matched;

    const nextCestino = currentCestino.filter((x: any) =>
      !((cleanCode && x?.codice === cleanCode) || (cleanItem.id && x?.id === cleanItem.id))
    );
    const currentArch = Array.isArray(this.cloudState.serviziArchivio) ? [...this.cloudState.serviziArchivio] : [];
    const nextArch = [
      cleanItem,
      ...currentArch.filter((s: any) => !((cleanCode && s?.codice === cleanCode) || (cleanItem.id && s?.id === cleanItem.id))),
    ];
    const nextElim = (Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : [])
      .filter((c: any) => String(c || '').trim() !== cleanCode);

    // Mantieni il codice in codiciServiziChiusi così un servizio ripristinato non ri-notifica mai come missione attiva
    const nextClosed = cleanCode
      ? this.addCodiciServiziChiusi([cleanCode])
      : this.getCodiciServiziChiusiCached();

    this.cloudState.serviziCestino = nextCestino;
    this.cloudState.serviziArchivio = nextArch;
    this.cloudState.codiciEliminati = nextElim;
    this.saveServiziCestinoLocal(nextCestino);
    saveServiziArchivioToLocalStorage(nextArch);

    this.scheduleShardWrite('servizi', {
      serviziArchivio: nextArch,
      codiciEliminati: nextElim,
      serviziCestino: nextCestino,
    });
    this.scheduleShardWrite('mission', { codiciServiziChiusi: nextClosed });
    if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
      void this.flushShardToPinSync('servizi', false, true);
      void this.flushShardToPinSync('mission', false, true);
    }

    this.emit('SERVIZI_ARCHIVIO_UPDATED', {
      serviziArchivio: nextArch,
      codiciEliminati: nextElim,
    });
    this.emit('SERVIZI_CESTINO_UPDATED', { serviziCestino: nextCestino });
    return true;
  }

  public deleteServicesFromCestinoPermanently(idsOrCodici: string[]): void {
    const rmSet = new Set((idsOrCodici || []).map((x) => String(x || '').trim()).filter(Boolean));
    if (rmSet.size === 0) return;
    const currentCestino = this.getServiziCestinoCached();
    const nextCestino = currentCestino.filter((x: any) => !rmSet.has(String(x?.codice || '').trim()) && !rmSet.has(String(x?.id || '').trim()));
    this.cloudState.serviziCestino = nextCestino;
    this.saveServiziCestinoLocal(nextCestino);
    this.scheduleShardWrite('servizi', { serviziCestino: nextCestino });
    if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
      void this.flushShardToPinSync('servizi', false, true);
    }
    this.emit('SERVIZI_CESTINO_UPDATED', { serviziCestino: nextCestino });
  }

  private readCodiciServiziChiusiLocal(): string[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(this.CODICI_SERVIZI_CHIUSI_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return Array.from(new Set(parsed.map((c: any) => String(c || '').trim()).filter(Boolean))).slice(-180);
    } catch {
      return [];
    }
  }

  private saveCodiciServiziChiusiLocal(list: string[]): string[] {
    const normalized = Array.from(new Set((list || []).map((c) => String(c || '').trim()).filter(Boolean))).slice(-180);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(this.CODICI_SERVIZI_CHIUSI_KEY, JSON.stringify(normalized));
      } catch {}
    }
    return normalized;
  }

  public addCodiciServiziChiusi(codes: Array<string | undefined | null>, removeCode?: string): string[] {
    const base = new Set<string>([
      ...this.readCodiciServiziChiusiLocal(),
      ...(Array.isArray(this.cloudState.codiciServiziChiusi) ? this.cloudState.codiciServiziChiusi : []),
    ]);
    for (const c of codes) {
      const clean = String(c || '').trim();
      if (clean) base.add(clean);
    }
    if (removeCode) {
      base.delete(String(removeCode).trim());
    }
    const saved = this.saveCodiciServiziChiusiLocal(Array.from(base));
    this.cloudState.codiciServiziChiusi = saved;
    return saved;
  }

  public getCodiciServiziChiusiCached(): string[] {
    const archCodes = (Array.isArray(this.cloudState.serviziArchivio) ? this.cloudState.serviziArchivio : [])
      .filter(
        (x: any) =>
          x &&
          x.codice &&
          !x.inAttesaInizio &&
          (Boolean(x.inAttesaKm) || Boolean(x.tempi?.rientro) || Number(x.kmFine || 0) > 0 || Boolean(x.pdfBase64) || Boolean(x.annullata))
      )
      .map((x: any) => String(x.codice).trim());
    return Array.from(
      new Set<string>([
        ...this.readCodiciServiziChiusiLocal(),
        ...(Array.isArray(this.cloudState.codiciServiziChiusi) ? this.cloudState.codiciServiziChiusi : []),
        ...(Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : []),
        ...archCodes,
      ].filter(Boolean))
    ).slice(-180);
  }

  public isServiceClosedCode(codice?: string | null): boolean {
    const clean = String(codice || '').trim();
    if (!clean) return false;
    if (this.getCodiciEliminatiCached().includes(clean)) return true;
    if (this.getCodiciServiziChiusiCached().includes(clean)) return true;
    return false;
  }

  /**
   * Riconcilia in modo non distruttivo eventuali servizi presenti in locale o ricostruiti dalle notifiche
   * con lo shard `servizi` su Cloud Firestore, senza mai riesumare servizi eliminati manualmente.
   */
  public async reconcileLocalServiziWithCloud(localServizi: any[]): Promise<any[]> {
    const codiciElim = this.getCodiciEliminatiCached();
    const cloudList = this.getServiziArchivioCached();
    const merged = mergeServiziArchivioSafe(cloudList, Array.isArray(localServizi) ? localServizi : [], codiciElim);
    const cloudKeys = new Set(cloudList.map((s: any) => getServizioKey(s)).filter(Boolean));
    const addedCount = merged.filter((s: any) => !cloudKeys.has(getServizioKey(s))).length;

    if (addedCount > 0 || merged.length !== cloudList.length) {
      this.cloudState.serviziArchivio = merged;
      saveServiziArchivioToLocalStorage(merged);
      if (this.firebaseSession.isAuthorized && addedCount > 0) {
        await this.flushShardToFirestore('servizi');
      }
      this.emit('SERVIZI_ARCHIVIO_UPDATED', {
        serviziArchivio: merged,
        codiciEliminati: codiciElim,
      });
    }
    return merged;
  }

  /**
   * Forza una lettura diretta dello shard `servizi` dal server Cloud Firestore (bypass cache)
   * per recuperare immediatamente tutti i fogli di viaggio salvati in cloud.
   */
  public async refreshServiziFromCloud(): Promise<{
    servizi: any[];
    codiciEliminati: string[];
    fromCloud: boolean;
  }> {
    let fromCloud = false;
    if (this.firebaseSession.isAuthorized) {
      await this.refreshShardFromServer('servizi');
      fromCloud = true;
    } else {
      if (!this.pinSyncActive) {
        await this.activatePinCloudSync(false);
      }
      if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
        const res = await this.pullPinSyncShards(true);
        fromCloud = res.updatedShards.length > 0 || this.pinSyncActive;
      }
    }
    return {
      servizi: this.getServiziArchivioCached(),
      codiciEliminati: this.getCodiciEliminatiCached(),
      fromCloud,
    };
  }

  // Metodi pubblici gestione Firebase Cloud Sync
  public getFirebaseSession(): FirebaseSessionState {
    return this.firebaseSession;
  }

  public async connectGoogleCloudSync(): Promise<FirebaseSessionState> {
    if (isDemoModeActive()) return this.firebaseSession;
    await signInWithGoogleCloudSync();
    // onAuthStateChanged aggiornerà session & listener automaticamente
    return this.firebaseSession;
  }

  public async disconnectGoogleCloudSync(): Promise<void> {
    this.detachFirestoreShardListeners();
    await signOutCloudSync();
    this.recomputeConnectionStatus();
  }

  public async requestOperatorCloudAccess(): Promise<void> {
    await richiediAbilitazioneOperatore();
  }

  public async fetchOperatorRequests(): Promise<OperatorRequestRecord[]> {
    return fetchOperatorRequestsForAdmin();
  }

  public async fetchApprovedOperators(): Promise<ApprovedOperatorRecord[]> {
    return fetchApprovedOperatorsForAdmin();
  }

  public async approvaOperatore(uid: string, email: string, displayName: string): Promise<void> {
    await approvaOperatoreCloud(uid, email, displayName);
  }

  public async revocaOperatore(uid: string): Promise<void> {
    await revocaOperatoreCloud(uid);
  }

  public async testCloudHealth(): Promise<{ firestoreReachable: boolean; error?: string }> {
    const res = await testFirestoreConnection();
    return { firestoreReachable: res.reachable, error: res.error };
  }

  public async forceRefreshFromCloud(): Promise<{ loadedCount: number; shardsRead: SyncShardId[] }> {
    if (!this.firebaseSession.isAuthorized) {
      if (!this.pinSyncActive) {
        await this.activatePinCloudSync(false);
      }
      if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
        const pinRes = await this.pullPinSyncShards(true);
        return { loadedCount: pinRes.updatedShards.length, shardsRead: pinRes.updatedShards };
      }
      if (this.pinSyncStorageMode === 'unconfigured') {
        throw new Error(
          'Database Postgres non ancora collegato su Vercel: aggiungi Vercel Storage (Neon Postgres) per scaricare i dati solo con PIN.'
        );
      }
      throw new Error('Accedi con il tuo PIN Operatore/Dirigente (oppure con Google) prima di scaricare i dati.');
    }
    const shardsRead: SyncShardId[] = [];
    const results = await Promise.allSettled(
      ALL_SHARD_IDS.map(async (shardId) => {
        const res = await readShardDocFromServer(shardId);
        this.shardLoadedFromCloud[shardId] = true;
        this.shardExists[shardId] = res.exists;
        if (res.exists && res.data) {
          const incomingVer = typeof res.data.version === 'number' ? res.data.version : 1;
          if (incomingVer > this.shardVersions[shardId]) {
            this.shardVersions[shardId] = incomingVer;
          }
          if (res.data.payload && typeof res.data.payload === 'object') {
            this.applyCloudShardPayload(shardId, res.data.payload, false);
            if (shardId === 'config' && !this.dirtyLocalShards['config']) {
              this.lastSyncedConfigPayloadSig = computeConfigPayloadSignature(res.data.payload);
            }
            shardsRead.push(shardId);
          }
        }
      })
    );
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
    if (failed) {
      this.lastError = failed.reason?.message || 'Errore lettura dal cloud';
    } else {
      this.lastError = null;
    }
    this.recomputeConnectionStatus();
    return { loadedCount: shardsRead.length, shardsRead };
  }

  // Popola automaticamente SOLO gli shard completamente assenti su Firestore (!shardExists)
  // senza mai sovrascrivere dati cloud già presenti creati da altri dispositivi.
  public async seedMissingShardsFromLocal(snapshot: Partial<Record<string, any>>): Promise<string[]> {
    if (!this.firebaseSession.isAuthorized) return [];
    const seeded: string[] = [];

    const candidates: Array<{ id: SyncShardId; hasData: boolean; patch: Record<string, any> }> = [
      {
        id: 'volontari',
        hasData: Array.isArray(snapshot.volontari) && snapshot.volontari.length > 0,
        patch: {
          volontari: snapshot.volontari || [],
          volontariEliminatiIds: normalizeDeletedIds(
            snapshot.volontariEliminatiIds ?? this.cloudState.volontariEliminatiIds
          ),
        },
      },
      {
        id: 'servizi',
        hasData:
          (Array.isArray(snapshot.serviziArchivio) && snapshot.serviziArchivio.length > 0) ||
          (Array.isArray(snapshot.corsiFormazione) && stripLegacyCorsi(snapshot.corsiFormazione).length > 0) ||
          (Array.isArray(snapshot.noteDiDebito) && snapshot.noteDiDebito.length > 0) ||
          (Array.isArray(snapshot.ricevuteContabilita) && snapshot.ricevuteContabilita.length > 0) ||
          (Array.isArray(snapshot.tessereAssociative) && snapshot.tessereAssociative.length > 0),
        patch: {
          serviziArchivio: snapshot.serviziArchivio || [],
          codiciEliminati: snapshot.codiciEliminati || [],
          corsiFormazione: stripLegacyCorsi(snapshot.corsiFormazione),
          noteDiDebito: snapshot.noteDiDebito || [],
          ricevuteContabilita: snapshot.ricevuteContabilita || [],
          tessereAssociative: snapshot.tessereAssociative || [],
        },
      },
      {
        id: 'turni',
        hasData: Array.isArray(snapshot.turni) && snapshot.turni.length > 0,
        patch: { turni: snapshot.turni || [] },
      },
      {
        id: 'bacheca',
        hasData:
          (Array.isArray(snapshot.bacheca) && snapshot.bacheca.length > 0) ||
          (Array.isArray(snapshot.giornaleBordo) && snapshot.giornaleBordo.length > 0),
        patch: {
          bacheca: snapshot.bacheca || [],
          bachecaEliminatiIds: normalizeDeletedIds(
            snapshot.bachecaEliminatiIds ?? this.cloudState.bachecaEliminatiIds
          ),
          giornaleBordo: snapshot.giornaleBordo || [],
        },
      },
      {
        id: 'magazzino',
        hasData:
          (Array.isArray(snapshot.magazzinoParti) && snapshot.magazzinoParti.length > 0) ||
          (Array.isArray(snapshot.magazzinoMezzi) && snapshot.magazzinoMezzi.length > 0) ||
          (Array.isArray(snapshot.magazzinoVestiario) && snapshot.magazzinoVestiario.length > 0) ||
          (Array.isArray(snapshot.attrezzatureOperative) && snapshot.attrezzatureOperative.length > 0) ||
          (Array.isArray(snapshot.movimentiMagazzino) && snapshot.movimentiMagazzino.length > 0) ||
          (Array.isArray(snapshot.manutenzioniMezzi) && snapshot.manutenzioniMezzi.length > 0),
        patch: {
          magazzinoParti: snapshot.magazzinoParti || [],
          magazzinoMezzi: snapshot.magazzinoMezzi || [],
          magazzinoMezziUpdatedAt: getLocalMagazzinoMezziUpdatedAt() || Date.now(),
          magazzinoVestiario: snapshot.magazzinoVestiario || [],
          attrezzatureOperative: snapshot.attrezzatureOperative || [],
          movimentiMagazzino: snapshot.movimentiMagazzino || [],
          ...(Array.isArray(snapshot.manutenzioniMezzi) ? { manutenzioniMezzi: snapshot.manutenzioniMezzi } : {}),
        },
      },
      {
        id: 'timbrature',
        hasData:
          (Array.isArray(snapshot.timbrature) && snapshot.timbrature.length > 0) ||
          (Array.isArray(snapshot.luoghiTimbratura) && snapshot.luoghiTimbratura.length > 0),
        patch: {
          timbrature: snapshot.timbrature || [],
          luoghiTimbratura: snapshot.luoghiTimbratura || [],
        },
      },
      {
        id: 'indirizzi',
        hasData:
          (Array.isArray(snapshot.indirizziCollezionati) && snapshot.indirizziCollezionati.length > 0) ||
          (Array.isArray(snapshot.contatti) && snapshot.contatti.length > 0),
        patch: {
          indirizziCollezionati: snapshot.indirizziCollezionati || [],
          contatti: snapshot.contatti || [],
        },
      },
      {
        id: 'checklists',
        hasData:
          (Array.isArray(snapshot.checklistsTemplates) && snapshot.checklistsTemplates.length > 0) ||
          (Array.isArray(snapshot.checklistsCompilate) && snapshot.checklistsCompilate.length > 0),
        patch: {
          checklistsTemplates: snapshot.checklistsTemplates || [],
          checklistsCompilate: snapshot.checklistsCompilate || [],
        },
      },
      {
        id: 'config',
        hasData:
          (Array.isArray(snapshot.sedi) && snapshot.sedi.length > 0) ||
          (Array.isArray(snapshot.costiServizio) && snapshot.costiServizio.length > 0) ||
          (Array.isArray(snapshot.mezziFlotta) && snapshot.mezziFlotta.length > 0) ||
          (Array.isArray(snapshot.catalogoMansioni) && snapshot.catalogoMansioni.length > 0) ||
          (Array.isArray(snapshot.categorieMansioni) && snapshot.categorieMansioni.length > 0) ||
          (Array.isArray(snapshot.customEmojiIcons) && snapshot.customEmojiIcons.length > 0) ||
          (Array.isArray(snapshot.tipologieMezzo) && snapshot.tipologieMezzo.length > 0) ||
          (Array.isArray(snapshot.tipologieSede) && snapshot.tipologieSede.length > 0) ||
          (Array.isArray(snapshot.tipiTurno) && snapshot.tipiTurno.length > 0) ||
          (Array.isArray(snapshot.scadenzeFiscaliOdv) && snapshot.scadenzeFiscaliOdv.length > 0) ||
          (Array.isArray(snapshot.auleFormazione) && snapshot.auleFormazione.length > 0) ||
          Boolean(snapshot.nomiDatabase && Object.keys(snapshot.nomiDatabase).length > 0) ||
          (Array.isArray(snapshot.rubricaNumeriUtili) && snapshot.rubricaNumeriUtili.length > 0) ||
          Boolean(getConfiguredPublicUrl()),
        patch: {
          sedi: snapshot.sedi || [],
          costiServizio: snapshot.costiServizio,
          mezziFlotta: snapshot.mezziFlotta,
          mezziFlottaUpdatedAt: Date.now(),
          catalogoMansioni: snapshot.catalogoMansioni,
          categorieMansioni: snapshot.categorieMansioni,
          mansioniConfigUpdatedAt: getMansioniConfigUpdatedAt() || Date.now(),
          customEmojiIcons: snapshot.customEmojiIcons ?? getCustomEmojiIcons(),
          customEmojiIconsUpdatedAt: getCustomEmojiIconsUpdatedAt() || Date.now(),
          tipologieMezzo: snapshot.tipologieMezzo,
          tipologieMezzoUpdatedAt: getTipologieMezzoUpdatedAt() || Date.now(),
          tipologieSede: snapshot.tipologieSede,
          tipologieSedeUpdatedAt: getTipologieSedeUpdatedAt() || Date.now(),
          tipiTurno: snapshot.tipiTurno,
          tipiTurnoUpdatedAt: getTipiTurnoUpdatedAt() || Date.now(),
          scadenzeFiscaliOdv: snapshot.scadenzeFiscaliOdv,
          configScadenzeFiscaliOdv: snapshot.configScadenzeFiscaliOdv,
          scadenzeFiscaliUpdatedAt: getScadenzeFiscaliUpdatedAt() || Date.now(),
          auleFormazione: snapshot.auleFormazione,
          auleFormazioneUpdatedAt: getAuleFormazioneUpdatedAt() || Date.now(),
          nomiDatabase: snapshot.nomiDatabase,
          nomiDatabaseUpdatedAt: getNomiDatabaseUpdatedAt() || Date.now(),
          rubricaNumeriUtili: snapshot.rubricaNumeriUtili,
          rubricaNumeriUtiliUpdatedAt: getRubricaNumeriUtiliUpdatedAt() || Date.now(),
          publicAppUrl: this.cloudState.publicAppUrl || getConfiguredPublicUrl() || '',
        },
      },
    ];

    for (const c of candidates) {
      if (this.shardLoadedFromCloud[c.id] && !this.shardExists[c.id] && c.hasData) {
        try {
          Object.assign(this.cloudState, c.patch);
          await this.flushShardToFirestore(c.id);
          seeded.push(c.id);
        } catch (err: any) {
          console.warn(`[Realtime] Auto-seed shard ${c.id} non riuscito:`, err?.message);
        }
      }
    }

    return seeded;
  }

  // Consente di allineare manualmente o all'avvio i dati locali verso Cloud Firestore e/o Server PIN (senza Google)
  public async pushAllLocalStateToCloud(snapshot: Partial<Record<string, any>>): Promise<{ updatedShards: string[] }> {
    const canFirestore = this.firebaseSession.isAuthorized;
    if (!canFirestore && !this.pinSyncActive) {
      await this.activatePinCloudSync(false);
    }
    const canPinSync = this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured' && this.pinSyncAccessLevel === 'operator';
    if (!canFirestore && !canPinSync) {
      if (this.pinSyncStorageMode === 'unconfigured') {
        throw new Error(
          'Database Postgres non ancora collegato su Vercel: aggiungi Vercel Storage (Neon Postgres) per pubblicare i dati senza Google.'
        );
      }
      throw new Error('Accedi con il tuo PIN Operatore/Dirigente (oppure con Google) prima di pubblicare i dati.');
    }
    const updatedShards: string[] = [];

    const mapShardData: Array<{ id: SyncShardId; patch: Record<string, any> }> = [
      {
        id: 'mission',
        patch: {
          activeMission: snapshot.activeMission ?? this.cloudState.activeMission ?? null,
          letturaConfermata: snapshot.letturaConfermata ?? this.cloudState.letturaConfermata ?? false,
          operativeTimes: snapshot.operativeTimes ?? this.cloudState.operativeTimes ?? {},
          datiDestinazione: snapshot.datiDestinazione ?? this.cloudState.datiDestinazione ?? null,
          kmInizio: snapshot.kmInizio ?? this.cloudState.kmInizio ?? '',
          kmFine: snapshot.kmFine ?? this.cloudState.kmFine ?? '',
          activeShift: snapshot.activeShift ?? this.cloudState.activeShift ?? { attivo: false },
          gpsPosition: snapshot.gpsPosition ?? this.cloudState.gpsPosition ?? null,
        },
      },
      {
        id: 'volontari',
        patch: (() => {
          const deletedIds = normalizeDeletedIds([
            ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
            ...(Array.isArray(snapshot.volontariEliminatiIds) ? snapshot.volontariEliminatiIds : []),
          ]);
          const deletedSet = new Set(deletedIds);
          const rawList = Array.isArray(snapshot.volontari)
            ? snapshot.volontari
            : (Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : []);
          return {
            volontari: rawList.filter((v: any) => !v?.id || !deletedSet.has(String(v.id).trim())),
            volontariEliminatiIds: deletedIds,
          };
        })(),
      },
      {
        id: 'servizi',
        patch: {
          serviziArchivio: snapshot.serviziArchivio || this.cloudState.serviziArchivio || [],
          codiciEliminati: snapshot.codiciEliminati || this.cloudState.codiciEliminati || [],
          corsiFormazione: stripLegacyCorsi(snapshot.corsiFormazione ?? this.cloudState.corsiFormazione ?? []),
          noteDiDebito: snapshot.noteDiDebito ?? this.cloudState.noteDiDebito ?? [],
          ricevuteContabilita: snapshot.ricevuteContabilita ?? this.cloudState.ricevuteContabilita ?? [],
          tessereAssociative: snapshot.tessereAssociative ?? this.cloudState.tessereAssociative ?? [],
          altreEntrateUscite: snapshot.altreEntrateUscite ?? this.cloudState.altreEntrateUscite ?? [],
          costiGestione: snapshot.costiGestione ?? this.cloudState.costiGestione ?? [],
        },
      },
      { id: 'turni', patch: { turni: normalizzaTurniSedi(snapshot.turni || this.cloudState.turni || []) } },
      {
        id: 'bacheca',
        patch: (() => {
          const deletedIds = normalizeDeletedIds([
            ...(Array.isArray(this.cloudState.bachecaEliminatiIds) ? this.cloudState.bachecaEliminatiIds : []),
            ...(Array.isArray(snapshot.bachecaEliminatiIds) ? snapshot.bachecaEliminatiIds : []),
          ]);
          return {
            bacheca: mergeComunicazioniBachecaSafe(
              this.cloudState.bacheca,
              snapshot.bacheca || [],
              deletedIds
            ),
            bachecaEliminatiIds: deletedIds,
            notificheBachecaRecenti: mergeNotificheBachecaRecenti(
              this.cloudState.notificheBachecaRecenti,
              snapshot.notificheBachecaRecenti
            ),
            giornaleBordo: snapshot.giornaleBordo || this.cloudState.giornaleBordo || [],
          };
        })(),
      },
      {
        id: 'magazzino',
        patch: {
          magazzinoParti: snapshot.magazzinoParti || this.cloudState.magazzinoParti || [],
          magazzinoMezzi: Array.isArray(snapshot.magazzinoMezzi)
            ? snapshot.magazzinoMezzi
            : (this.cloudState.magazzinoMezzi || []),
          magazzinoMezziUpdatedAt:
            getLocalMagazzinoMezziUpdatedAt() || this.cloudState.magazzinoMezziUpdatedAt || Date.now(),
          magazzinoVestiario: snapshot.magazzinoVestiario || this.cloudState.magazzinoVestiario || [],
          attrezzatureOperative: snapshot.attrezzatureOperative || this.cloudState.attrezzatureOperative || [],
          movimentiMagazzino: snapshot.movimentiMagazzino || this.cloudState.movimentiMagazzino || [],
          manutenzioniMezzi: snapshot.manutenzioniMezzi || this.cloudState.manutenzioniMezzi || [],
        },
      },
      {
        id: 'timbrature',
        patch: {
          timbrature: snapshot.timbrature || this.cloudState.timbrature || [],
          luoghiTimbratura: normalizzaListaLuoghiTimbratura(
            snapshot.luoghiTimbratura || this.cloudState.luoghiTimbratura || [],
            normalizzaListaSediAssociative(snapshot.sedi || this.cloudState.sedi || [])
          ),
        },
      },
      {
        id: 'indirizzi',
        patch: {
          indirizziCollezionati: snapshot.indirizziCollezionati || this.cloudState.indirizziCollezionati || [],
          contatti: snapshot.contatti || this.cloudState.contatti || [],
        },
      },
      {
        id: 'checklists',
        patch: {
          checklistsTemplates: snapshot.checklistsTemplates || this.cloudState.checklistsTemplates || [],
          checklistsCompilate: snapshot.checklistsCompilate || this.cloudState.checklistsCompilate || [],
        },
      },
      {
        id: 'config',
        patch: {
          sedi: normalizzaListaSediAssociative(snapshot.sedi || this.cloudState.sedi || []),
          costiServizio: snapshot.costiServizio ?? this.cloudState.costiServizio,
          mezziFlotta: snapshot.mezziFlotta ?? this.cloudState.mezziFlotta,
          mezziFlottaUpdatedAt: Date.now(),
          catalogoMansioni: snapshot.catalogoMansioni ?? this.cloudState.catalogoMansioni,
          categorieMansioni: snapshot.categorieMansioni ?? this.cloudState.categorieMansioni,
          mansioniConfigUpdatedAt: getMansioniConfigUpdatedAt() || Date.now(),
          customEmojiIcons: snapshot.customEmojiIcons ?? this.cloudState.customEmojiIcons ?? getCustomEmojiIcons(),
          customEmojiIconsUpdatedAt: getCustomEmojiIconsUpdatedAt() || Date.now(),
          tipologieMezzo: snapshot.tipologieMezzo ?? this.cloudState.tipologieMezzo,
          tipologieMezzoUpdatedAt: getTipologieMezzoUpdatedAt() || Date.now(),
          tipologieSede: snapshot.tipologieSede ?? this.cloudState.tipologieSede,
          tipologieSedeUpdatedAt: getTipologieSedeUpdatedAt() || Date.now(),
          tipiTurno: snapshot.tipiTurno ?? this.cloudState.tipiTurno,
          tipiTurnoUpdatedAt: getTipiTurnoUpdatedAt() || Date.now(),
          scadenzeFiscaliOdv: snapshot.scadenzeFiscaliOdv ?? this.cloudState.scadenzeFiscaliOdv,
          configScadenzeFiscaliOdv: snapshot.configScadenzeFiscaliOdv ?? this.cloudState.configScadenzeFiscaliOdv,
          scadenzeFiscaliUpdatedAt: getScadenzeFiscaliUpdatedAt() || Date.now(),
          auleFormazione: snapshot.auleFormazione ?? this.cloudState.auleFormazione,
          auleFormazioneUpdatedAt: getAuleFormazioneUpdatedAt() || Date.now(),
          nomiDatabase: snapshot.nomiDatabase ?? this.cloudState.nomiDatabase,
          nomiDatabaseUpdatedAt: getNomiDatabaseUpdatedAt() || Date.now(),
          rubricaNumeriUtili: snapshot.rubricaNumeriUtili ?? this.cloudState.rubricaNumeriUtili,
          rubricaNumeriUtiliUpdatedAt: getRubricaNumeriUtiliUpdatedAt() || Date.now(),
          publicAppUrl: this.cloudState.publicAppUrl || getConfiguredPublicUrl() || '',
        },
      },
    ];

    const pinShardsPayload: Partial<Record<SyncShardId, Record<string, any>>> = {};
    for (const item of mapShardData) {
      Object.assign(this.cloudState, item.patch);
      pinShardsPayload[item.id] = this.getShardPayloadFromCache(item.id);
      if (canFirestore) {
        await this.flushShardToFirestore(item.id);
      }
      updatedShards.push(item.id);
    }

    if (canPinSync) {
      const seedRes = await this.seedShardsToPinSync(pinShardsPayload);
      if (!canFirestore && !seedRes.ok) {
        throw new Error(seedRes.error || 'Impossibile pubblicare i dati sul server PIN.');
      }
    }

    return { updatedShards };
  }

  // Risolve l'URL base dell'API sia su browser web che all'interno dell'app APK scaricata dal Play Store
  public getApiBaseUrl(): string {
    if (typeof window === 'undefined') return '';

    // 1. Controllo override manuale impostato dall'utente
    const customUrl = localStorage.getItem('CROCE_ORO_SERVER_URL');
    if (customUrl && customUrl.trim()) {
      return customUrl.trim().replace(/\/$/, '');
    }

    // 2. Controllo se ci troviamo già su un dominio Cloud Run valido
    const origin = window.location.origin;
    if (origin && origin.includes('.run.app')) {
      return origin;
    }

    // 3. Se l'app è installata su Android (file://, capacitor://, o localhost dell'emulatore)
    if (
      window.location.protocol === 'file:' ||
      window.location.protocol === 'capacitor:' ||
      (window.location.hostname === 'localhost' && window.location.port !== '3000') ||
      window.location.hostname === '127.0.0.1'
    ) {
      return this.DEFAULT_CLOUD_URL;
    }

    // 4. Hosting web standard (Vercel, dominio associativo o localhost:3000)
    return origin;
  }

  // URL del backend Push same-origin (funziona nativamente sia su www.croceoro.org/Vercel sia su Cloud Run/Express,
  // evitando il redirect HTTP 302 verso /__cookie_check.html su richieste cross-origin verso ais-pre)
  public getPushBackendBaseUrl(): string {
    if (typeof window === 'undefined') return '';
    const customUrl = localStorage.getItem('CROCE_ORO_SERVER_URL');
    if (customUrl && customUrl.trim()) {
      return customUrl.trim().replace(/\/$/, '');
    }
    const origin = window.location.origin;
    if (origin && (origin.startsWith('https://') || origin.startsWith('http://'))) {
      return origin.replace(/\/$/, '');
    }
    return this.getApiBaseUrl() || this.DEFAULT_CLOUD_URL;
  }

  public getWebSocketUrl(): string {
    // Su hosting statico Vercel (www.croceoro.org) la sincronizzazione e la radio usano Firestore Live + radio_slots (zero WS cross-origin 302)
    if (this.isServerlessStaticHost()) {
      return '';
    }
    const baseUrl = this.getApiBaseUrl();
    if (!baseUrl) return '';
    if (baseUrl.startsWith('https:')) {
      return baseUrl.replace(/^https:/, 'wss:');
    }
    if (baseUrl.startsWith('http:')) {
      return baseUrl.replace(/^http:/, 'ws:');
    }
    return `wss://${window.location.host}`;
  }

  public getConnectionInfo(): ConnectionInfo {
    return {
      connected: this.isConnected,
      status: this.connectionStatus,
      transport: this.currentTransport,
      serverUrl: this.getApiBaseUrl(),
      firestoreActive: this.firestoreActive,
      websocketActive: this.wsConnected,
      httpActive: this.httpPollingOk,
      pinSyncActive: this.pinSyncActive,
      pinSyncStorageMode: this.pinSyncStorageMode,
      pinSyncAccessLevel: this.pinSyncAccessLevel,
      pinSyncActorName: this.pinSyncActorName,
      firebaseStatus: this.firebaseSession.status,
      firebaseEmail: this.firebaseSession.email,
      firebaseUid: this.firebaseSession.uid,
      firebaseIsAdmin: this.firebaseSession.isAdmin,
      lastError: this.lastError || getLastFirebaseAuthError(),
    };
  }

  public connect() {
    if (typeof window === 'undefined' || isDemoModeActive()) return;

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    if (!this.firestoreActive) {
      this.connectionStatus = 'connecting';
      this.emitConnectionChange();
    }

    try {
      const url = this.getWebSocketUrl();
      if (!url) return;
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        this.wsConnected = true;
        this.lastWsMessageAt = Date.now();
        this.awaitingPongSince = 0;
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        this.recomputeConnectionStatus();
        // Invia subito identità client prima ancora del check async Opus così i gruppi radio sono immediatamente autorizzati!
        try {
          this.ws?.send(JSON.stringify({ type: 'PTT_CLIENT_CAPS', data: { ...this.localRadioClientMeta } }));
        } catch {}
        this.reportOpusCapability();
        this.emit('WS_RECONNECTED', { ts: Date.now() });
        if (this.offlineQueue.length > 0) {
          setTimeout(() => {
            this.flushOfflineQueue().catch(() => {});
          }, 500);
        }
      };

      this.ws.onmessage = (event) => {
        this.lastWsMessageAt = Date.now();
        this.awaitingPongSince = 0;
        try {
          const payload = JSON.parse(event.data);
          if (payload && payload.type) {
            if (payload.type === 'PONG') {
              return;
            }
            if (payload.type === 'INIT_SYNC' && payload.state) {
              const mergedState = this.mergeIncomingExpressState(payload.state);
              this.emit('INIT_SYNC', { ...payload, state: mergedState });
              return;
            }
            if (payload.type === 'VOLONTARI_UPDATED' && Array.isArray(payload.volontari)) {
              const deletedIds = normalizeDeletedIds([
                ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
                ...(Array.isArray(payload.volontariEliminatiIds) ? payload.volontariEliminatiIds : []),
              ]);
              if (payload.loggedSessions && typeof payload.loggedSessions === 'object') {
                this.cloudState.loggedSessions = mergeLoggedSessionsSafe(
                  this.cloudState.loggedSessions,
                  payload.loggedSessions
                );
              }
              const currentVols = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
              const mergedVols = mergeVolontariListsSafe(currentVols, payload.volontari, deletedIds);
              this.cloudState.volontariEliminatiIds = deletedIds;
              this.cloudState.volontari = mergedVols;
              if (this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['volontari']) {
                if (this.computeVolontariSig(mergedVols) !== this.computeVolontariSig(currentVols)) {
                  this.scheduleShardWrite('volontari', { volontari: mergedVols, volontariEliminatiIds: deletedIds });
                }
              }
              this.emit('VOLONTARI_UPDATED', {
                ...payload,
                volontari: mergedVols,
                volontariEliminatiIds: deletedIds,
                loggedSessions: this.cloudState.loggedSessions,
              });
              return;
            }
            if ((payload.type === 'SHIFT_UPDATED' || payload.type === 'LOGGED_SESSIONS_UPDATED') && payload.loggedSessions && typeof payload.loggedSessions === 'object') {
              const prevSessJson = JSON.stringify(this.cloudState.loggedSessions || {});
              const mergedSessions = mergeLoggedSessionsSafe(this.cloudState.loggedSessions, payload.loggedSessions);
              this.cloudState.loggedSessions = mergedSessions;
              if (Array.isArray(payload.volontari) && payload.volontari.length > 0) {
                const deletedIds = normalizeDeletedIds(this.cloudState.volontariEliminatiIds);
                this.cloudState.volontari = mergeVolontariListsSafe(
                  Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [],
                  payload.volontari,
                  deletedIds
                );
              }
              if (this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['mission']) {
                if (JSON.stringify(mergedSessions) !== prevSessJson) {
                  this.scheduleShardWrite('mission', { loggedSessions: mergedSessions });
                }
              }
              this.emit(payload.type, { ...payload, loggedSessions: mergedSessions });
              return;
            }
            if (payload.type === 'PTT_AUDIO_CHUNK' && payload.speakerId && Number(payload.seq || 0) > 0) {
              const prevSeq = this.seenWsAudioSeqBySpeaker.get(String(payload.speakerId)) || 0;
              if (Number(payload.seq) > prevSeq) {
                this.seenWsAudioSeqBySpeaker.set(String(payload.speakerId), Number(payload.seq));
              }
            }
            if (payload.type === 'MANSIONI_CONFIG_UPDATED') {
              this.cloudState.catalogoMansioni = payload.catalogoMansioni ?? this.cloudState.catalogoMansioni;
              this.cloudState.categorieMansioni = payload.categorieMansioni ?? this.cloudState.categorieMansioni;
              if (payload.updatedAt) this.cloudState.mansioniConfigUpdatedAt = payload.updatedAt;
              applicaMansioniConfigDaSync(payload.catalogoMansioni, payload.categorieMansioni, payload.updatedAt);
              if (Array.isArray(payload.customEmojiIcons)) {
                this.cloudState.customEmojiIcons = payload.customEmojiIcons;
                if (payload.customEmojiIconsUpdatedAt || payload.updatedAt) {
                  this.cloudState.customEmojiIconsUpdatedAt = payload.customEmojiIconsUpdatedAt || payload.updatedAt;
                }
                applicaCustomEmojiIconsDaSync(
                  payload.customEmojiIcons,
                  payload.customEmojiIconsUpdatedAt || payload.updatedAt
                );
              }
            } else if (payload.type === 'NOMI_DATABASE_UPDATED' && payload.nomiDatabase) {
              this.cloudState.nomiDatabase = payload.nomiDatabase;
              if (payload.updatedAt) this.cloudState.nomiDatabaseUpdatedAt = payload.updatedAt;
              applicaNomiDatabaseDaSync(payload.nomiDatabase, payload.updatedAt);
            } else if (payload.type === 'SOLLECITO_FIRMA_PIN_UPDATED' && payload.sollecitoFirmaPin) {
              this.cloudState.sollecitoFirmaPin = payload.sollecitoFirmaPin;
              if (this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['volontari']) {
                this.scheduleShardWrite('volontari', { sollecitoFirmaPin: payload.sollecitoFirmaPin });
              }
            } else if (payload.type === 'MEZZI_FLOTTA_UPDATED' && Array.isArray(payload.mezziFlotta)) {
              this.cloudState.mezziFlotta = payload.mezziFlotta;
              if (payload.updatedAt) this.cloudState.mezziFlottaUpdatedAt = payload.updatedAt;
            } else if (payload.type === 'TIPOLOGIE_MEZZO_UPDATED' && Array.isArray(payload.tipologieMezzo)) {
              this.cloudState.tipologieMezzo = payload.tipologieMezzo;
              if (payload.updatedAt) this.cloudState.tipologieMezzoUpdatedAt = payload.updatedAt;
              applicaTipologieMezzoDaSync(payload.tipologieMezzo, payload.updatedAt);
            } else if (payload.type === 'TIPOLOGIE_SEDE_UPDATED' && Array.isArray(payload.tipologieSede)) {
              this.cloudState.tipologieSede = payload.tipologieSede;
              if (payload.updatedAt) this.cloudState.tipologieSedeUpdatedAt = payload.updatedAt;
              applicaTipologieSedeDaSync(payload.tipologieSede, payload.updatedAt);
            } else if (payload.type === 'TIPI_TURNO_UPDATED' && Array.isArray(payload.tipiTurno)) {
              this.cloudState.tipiTurno = payload.tipiTurno;
              if (payload.updatedAt) this.cloudState.tipiTurnoUpdatedAt = payload.updatedAt;
              applicaTipiTurnoDaSync(payload.tipiTurno, payload.updatedAt);
            } else if (payload.type === 'SCADENZE_FISCALI_ODV_UPDATED') {
              if (Array.isArray(payload.scadenze)) this.cloudState.scadenzeFiscaliOdv = payload.scadenze;
              if (payload.config) this.cloudState.configScadenzeFiscaliOdv = payload.config;
              if (payload.updatedAt) this.cloudState.scadenzeFiscaliUpdatedAt = payload.updatedAt;
              applicaScadenzeFiscaliDaSync(payload.scadenze, payload.config, payload.updatedAt);
            } else if (payload.type === 'AULE_FORMAZIONE_UPDATED' && Array.isArray(payload.aule)) {
              this.cloudState.auleFormazione = payload.aule;
              if (payload.updatedAt) this.cloudState.auleFormazioneUpdatedAt = payload.updatedAt;
              applicaAuleFormazioneDaSync(payload.aule, payload.updatedAt);
            } else if (payload.type === 'METODI_PAGAMENTO_UPDATED' && Array.isArray(payload.metodi)) {
              this.cloudState.metodiPagamentoCustom = payload.metodi;
              if (payload.updatedAt) this.cloudState.metodiPagamentoCustomUpdatedAt = payload.updatedAt;
              applicaMetodiPagamentoDaSync(payload.metodi, payload.updatedAt);
            } else if (payload.type === 'RIFORNIMENTI_MEZZI_UPDATED' && Array.isArray(payload.lista || payload.rifornimenti)) {
              const merged = mergeRifornimentiCloud(payload.lista || payload.rifornimenti, payload.updatedAt);
              this.cloudState.rifornimentiMezzi = merged.lista;
              this.cloudState.rifornimentiUpdatedAt = merged.updatedAt;
            } else if (payload.type === 'METODI_PAGAMENTO_CARBURANTE_UPDATED' && Array.isArray(payload.lista)) {
              const merged = mergeMetodiPagamentoCarburanteCloud(payload.lista, payload.updatedAt);
              this.cloudState.metodiPagamentoCarburante = merged.lista;
              this.cloudState.metodiPagamentoCarburanteUpdatedAt = merged.updatedAt;
            } else if (payload.type === 'CATEGORIE_COSTI_SERVIZIO_UPDATED' && Array.isArray(payload.categorie)) {
              this.cloudState.categorieCostiServizio = payload.categorie;
              if (payload.updatedAt) this.cloudState.categorieCostiServizioUpdatedAt = payload.updatedAt;
              applicaCategorieCostiServizioDaSync(payload.categorie, payload.updatedAt);
            } else if (payload.type === 'REGOLA_SCADENZE_MEZZI_UPDATED' && payload.regola) {
              this.cloudState.regolaScadenzeMezzi = payload.regola;
              applicaRegolaNotificaScadenzeDaSync(payload.regola);
            } else if (payload.type === 'RUBRICA_NUMERI_UTILI_UPDATED' && Array.isArray(payload.rubrica)) {
              this.cloudState.rubricaNumeriUtili = payload.rubrica;
              if (payload.updatedAt) this.cloudState.rubricaNumeriUtiliUpdatedAt = payload.updatedAt;
              applicaRubricaNumeriUtiliDaSync(payload.rubrica, payload.updatedAt);
            } else if (payload.type === 'MODELLI_ATTESTATI_UPDATED' && payload.modelliAttestatiCategoria) {
              this.cloudState.modelliAttestatiCategoria = payload.modelliAttestatiCategoria;
              if (payload.updatedAt) this.cloudState.modelliAttestatiUpdatedAt = payload.updatedAt;
              applicaModelliAttestatiDaSync(payload.modelliAttestatiCategoria, payload.updatedAt);
            } else if (payload.type === 'GALLERIA_ATTESTATI_UPDATED' && Array.isArray(payload.galleriaLoghiAttestati)) {
              const applied = applicaGalleriaLoghiAttestatiDaSync(payload.galleriaLoghiAttestati, payload.updatedAt);
              this.cloudState.galleriaLoghiAttestati = applied;
              if (payload.updatedAt) this.cloudState.galleriaLoghiAttestatiUpdatedAt = payload.updatedAt;
            } else if (payload.type === 'PRESTAMPATI_ATTESTATI_UPDATED' && Array.isArray(payload.prestampatiAttestati)) {
              const applied = applicaPrestampatiAttestatiDaSync(payload.prestampatiAttestati, payload.updatedAt);
              this.cloudState.prestampatiAttestati = applied;
              if (payload.updatedAt) this.cloudState.prestampatiAttestatiUpdatedAt = payload.updatedAt;
            }
            this.emit(payload.type, payload);
          }
        } catch (err) {
          console.error('[Realtime] Errore parsing messaggio:', err);
        }
      };

      this.ws.onclose = () => {
        this.handleDisconnect();
      };

      this.ws.onerror = () => {
        this.handleDisconnect();
        if (this.ws) {
          try {
            this.ws.close();
          } catch {}
        }
      };
    } catch (err) {
      console.error('[Realtime] Errore connessione WS:', err);
      this.handleDisconnect();
    }
  }

  private mergeIncomingExpressState(incomingState: Record<string, any>): Record<string, any> {
    if (!incomingState || typeof incomingState !== 'object') return this.cloudState;
    const prevVols = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
    const incomingVols = Array.isArray(incomingState.volontari) ? incomingState.volontari : [];
    const deletedIds = normalizeDeletedIds([
      ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
      ...(Array.isArray(incomingState.volontariEliminatiIds) ? incomingState.volontariEliminatiIds : []),
    ]);

    const prevSessions = this.cloudState.loggedSessions && typeof this.cloudState.loggedSessions === 'object'
      ? this.cloudState.loggedSessions
      : {};
    const incomingSessions = incomingState.loggedSessions && typeof incomingState.loggedSessions === 'object'
      ? incomingState.loggedSessions
      : {};
    const mergedSessions = mergeLoggedSessionsSafe(prevSessions, incomingSessions);

    const mergedVols = mergeVolontariListsSafe(prevVols, incomingVols, deletedIds).map((v: any) => {
      const sess = v?.id ? mergedSessions[v.id] : undefined;
      if (sess && Number(sess.updatedAt || 0) >= Number(v.loggatoUpdatedAt || 0)) {
        if (Boolean(v.loggato) !== Boolean(sess.loggato) || Number(v.loggatoUpdatedAt || 0) < Number(sess.updatedAt || 0)) {
          return { ...v, loggato: Boolean(sess.loggato), loggatoUpdatedAt: Number(sess.updatedAt || Date.now()) };
        }
      }
      return v;
    });

    // Protezione anti-sovrascrittura totale: impedisce a Express (es. data/croce_oro_db.json con turni demo di ottobre)
    // di sovrascrivere turni o database reali già presenti su Firestore o localStorage!
    let savedLocalTurni: any[] = [];
    if (typeof window !== 'undefined') {
      try {
        const rawLocalTurni = localStorage.getItem('CROCE_ORO_TURNI_SEDI');
        if (rawLocalTurni) {
          const parsed = JSON.parse(rawLocalTurni);
          if (Array.isArray(parsed)) savedLocalTurni = parsed;
        }
      } catch {}
    }
    const currentTurniBase =
      Array.isArray(this.cloudState.turni) && this.cloudState.turni.length > 0
        ? this.cloudState.turni
        : savedLocalTurni;
    const safeTurni = mergeTurniSediSafe(currentTurniBase, incomingState.turni);

    const localStorageKeyByStateKey: Record<string, string> = {
      turni: 'CROCE_ORO_TURNI_SEDI',
      sedi: 'CROCE_ORO_SEDI_COMPLETE',
      serviziArchivio: 'CROCE_ORO_SERVIZI_ARCHIVIO',
      timbrature: 'CROCE_ORO_TIMBRATURE',
      luoghiTimbratura: 'CROCE_ORO_LUOGHI_TIMBRATURA',
      corsiFormazione: 'CROCE_ORO_CORSI',
      noteDiDebito: 'CROCE_ORO_NOTE_DEBITO',
      ricevuteContabilita: 'CROCE_ORO_RICEVUTE_CONTABILITA',
      tessereAssociative: 'CROCE_ORO_TESSERE',
      altreEntrateUscite: 'CROCE_ORO_ALTRE_ENTRATE_USCITE',
      costiGestione: 'CROCE_ORO_COSTI_GESTIONE',
      costiServizio: 'CROCE_ORO_COSTI_SERVIZIO',
      bacheca: 'CROCE_ORO_BACHECA_COMUNICAZIONI',
      giornaleBordo: 'CROCE_ORO_GIORNALE_BORDO',
      magazzinoParti: 'CROCE_ORO_MAGAZZINO_PARTI_MEZZI',
      magazzinoMezzi: 'CROCE_ORO_MAGAZZINO_MEZZI',
      magazzinoVestiario: 'CROCE_ORO_MAG_VESTIARIO',
      attrezzatureOperative: 'CROCE_ORO_ATTREZZATURE',
      movimentiMagazzino: 'CROCE_ORO_MOVIMENTI_MAG',
      manutenzioniMezzi: 'CROCE_ORO_MANUTENZIONI',
      mezziFlotta: 'CROCE_ORO_MEZZI_FLOTTA',
      checklistsTemplates: 'CROCE_ORO_CHECKLISTS_TEMPLATES',
      checklistsCompilate: 'CROCE_ORO_CHECKLISTS_COMPILATE',
      contatti: 'CROCE_ORO_CONTATTI_ESTERNI',
      indirizziCollezionati: 'CROCE_ORO_INDIRIZZI_COLLEZIONATI',
    };

    const readProtectedLocalArray = (stateKey: string): any[] | null => {
      if (typeof window === 'undefined') return null;
      const lsKey = localStorageKeyByStateKey[stateKey];
      if (!lsKey) return null;
      try {
        const raw = localStorage.getItem(lsKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
      return null;
    };

    // Protezione tassativa anti-reset su aggiornamento versione:
    // Se il browser ha già i database salvati in localStorage o già caricati da Cloud Firestore,
    // uno snapshot Express riavviato/vuoto (es. dopo deploy o restart server) NON deve MAI sovrascriverli!
    for (const [k, v] of Object.entries(incomingState)) {
      if (k === 'volontari' || k === 'volontariEliminatiIds' || k === 'loggedSessions' || k === 'turni') continue;

      if (k === 'magazzinoMezzi') {
        const localTs = Math.max(
          getLocalMagazzinoMezziUpdatedAt(),
          typeof this.cloudState.magazzinoMezziUpdatedAt === 'number' ? this.cloudState.magazzinoMezziUpdatedAt : 0
        );
        const incomingTs =
          typeof incomingState.magazzinoMezziUpdatedAt === 'number' && Number.isFinite(incomingState.magazzinoMezziUpdatedAt)
            ? incomingState.magazzinoMezziUpdatedAt
            : 0;
        if (localTs > 0 && (incomingTs === 0 || incomingTs < localTs)) {
          // Rispetta lo stato locale/cloud più recente (incluso lo svuotamento [] dopo eliminazione!)
          continue;
        }
        if (Array.isArray(v) && (incomingTs >= localTs && (incomingTs > 0 || v.length > 0))) {
          this.cloudState.magazzinoMezzi = v;
          if (incomingTs > 0) this.cloudState.magazzinoMezziUpdatedAt = incomingTs;
        }
        continue;
      }

      const isProtectedKey = Object.prototype.hasOwnProperty.call(localStorageKeyByStateKey, k);
      if (isProtectedKey) {
        const currentArr = Array.isArray(this.cloudState[k]) ? this.cloudState[k] : [];
        if (currentArr.length > 0) {
          // Abbiamo già dati in memoria (da Cloud o sessione attiva): non permettere ad Express di sovrascriverli
          continue;
        }
        const localArr = readProtectedLocalArray(k);
        if (localArr && localArr.length > 0) {
          // Idrata dalla copia locale salvata sul dispositivo invece di accettare lo stato iniziale di Express
          this.cloudState[k] = localArr;
          continue;
        }
        // Solo se sia Cloud che localStorage sono completamente vuoti, accetta dati non vuoti da Express
        if (Array.isArray(v) && v.length > 0) {
          this.cloudState[k] = v;
        }
        continue;
      }

      if (this.firestoreActive) {
        if (this.cloudState[k] === undefined || (Array.isArray(this.cloudState[k]) && this.cloudState[k].length === 0)) {
          this.cloudState[k] = v;
        }
      } else {
        this.cloudState[k] = v;
      }
    }

    if (safeTurni.length > 0 && !isOnlyDemoSeedTurni(safeTurni)) {
      this.cloudState.turni = safeTurni;
    } else if (!Array.isArray(this.cloudState.turni) || this.cloudState.turni.length === 0) {
      if (safeTurni.length > 0) {
        this.cloudState.turni = safeTurni;
      }
    }

    this.cloudState.loggedSessions = mergedSessions;
    this.cloudState.volontariEliminatiIds = deletedIds;
    this.cloudState.volontari = mergedVols;
    if (Array.isArray(this.cloudState.corsiFormazione)) {
      this.cloudState.corsiFormazione = stripLegacyCorsi(this.cloudState.corsiFormazione);
    }
    if (Array.isArray(this.cloudState.mezziFlotta) && this.cloudState.mezziFlotta.length > 0) {
      const ordinati = [...this.cloudState.mezziFlotta].sort((a: any, b: any) =>
        String(a?.sigla || '').localeCompare(String(b?.sigla || ''), 'it', { numeric: true, sensitivity: 'base' })
      );
      this.cloudState.mezziFlotta = ordinati;
      try {
        localStorage.setItem('CROCE_ORO_MEZZI_FLOTTA', JSON.stringify(ordinati));
      } catch {}
    }
    if (Array.isArray(this.cloudState.catalogoMansioni) || Array.isArray(this.cloudState.categorieMansioni)) {
      applicaMansioniConfigDaSync(
        this.cloudState.catalogoMansioni,
        this.cloudState.categorieMansioni,
        this.cloudState.mansioniConfigUpdatedAt
      );
    }
    if (Array.isArray(this.cloudState.customEmojiIcons)) {
      applicaCustomEmojiIconsDaSync(
        this.cloudState.customEmojiIcons,
        this.cloudState.customEmojiIconsUpdatedAt || this.cloudState.mansioniConfigUpdatedAt
      );
    }
    if (this.cloudState.nomiDatabase && typeof this.cloudState.nomiDatabase === 'object' && !Array.isArray(this.cloudState.nomiDatabase)) {
      applicaNomiDatabaseDaSync(this.cloudState.nomiDatabase, this.cloudState.nomiDatabaseUpdatedAt);
    }
    if (Array.isArray(this.cloudState.tipologieMezzo) && this.cloudState.tipologieMezzo.length > 0) {
      applicaTipologieMezzoDaSync(this.cloudState.tipologieMezzo, this.cloudState.tipologieMezzoUpdatedAt);
    }
    if (Array.isArray(this.cloudState.tipologieSede) && this.cloudState.tipologieSede.length > 0) {
      applicaTipologieSedeDaSync(this.cloudState.tipologieSede, this.cloudState.tipologieSedeUpdatedAt);
    }
    if (Array.isArray(this.cloudState.tipiTurno)) {
      applicaTipiTurnoDaSync(this.cloudState.tipiTurno, this.cloudState.tipiTurnoUpdatedAt);
    }
    if (Array.isArray(this.cloudState.scadenzeFiscaliOdv) || this.cloudState.configScadenzeFiscaliOdv) {
      applicaScadenzeFiscaliDaSync(
        this.cloudState.scadenzeFiscaliOdv,
        this.cloudState.configScadenzeFiscaliOdv,
        this.cloudState.scadenzeFiscaliUpdatedAt
      );
    }
    if (Array.isArray(this.cloudState.auleFormazione)) {
      applicaAuleFormazioneDaSync(this.cloudState.auleFormazione, this.cloudState.auleFormazioneUpdatedAt);
    }
    if (Array.isArray(this.cloudState.metodiPagamentoCustom)) {
      applicaMetodiPagamentoDaSync(this.cloudState.metodiPagamentoCustom, this.cloudState.metodiPagamentoCustomUpdatedAt);
    }
    if (
      Array.isArray(this.cloudState.rifornimentiMezzi) &&
      (this.cloudState.rifornimentiMezzi.length > 0 || (this.cloudState.rifornimentiUpdatedAt || 0) > 0)
    ) {
      mergeRifornimentiCloud(
        this.cloudState.rifornimentiMezzi,
        this.cloudState.rifornimentiUpdatedAt
      );
    }
    if (
      Array.isArray(this.cloudState.metodiPagamentoCarburante) &&
      (this.cloudState.metodiPagamentoCarburante.length > 0 || (this.cloudState.metodiPagamentoCarburanteUpdatedAt || 0) > 0)
    ) {
      mergeMetodiPagamentoCarburanteCloud(
        this.cloudState.metodiPagamentoCarburante,
        this.cloudState.metodiPagamentoCarburanteUpdatedAt
      );
    }
    if (Array.isArray(this.cloudState.categorieCostiServizio) && this.cloudState.categorieCostiServizio.length > 0) {
      applicaCategorieCostiServizioDaSync(this.cloudState.categorieCostiServizio, this.cloudState.categorieCostiServizioUpdatedAt);
    }
    if (this.cloudState.regolaScadenzeMezzi && typeof this.cloudState.regolaScadenzeMezzi === 'object') {
      applicaRegolaNotificaScadenzeDaSync(this.cloudState.regolaScadenzeMezzi);
    }
    if (Array.isArray(this.cloudState.rubricaNumeriUtili)) {
      applicaRubricaNumeriUtiliDaSync(this.cloudState.rubricaNumeriUtili, this.cloudState.rubricaNumeriUtiliUpdatedAt);
    }
    if (this.cloudState.modelliAttestatiCategoria && typeof this.cloudState.modelliAttestatiCategoria === 'object' && !Array.isArray(this.cloudState.modelliAttestatiCategoria)) {
      applicaModelliAttestatiDaSync(this.cloudState.modelliAttestatiCategoria, this.cloudState.modelliAttestatiUpdatedAt);
    }

    // Ponte bidirezionale: se Express ha nuovi account, firme, PIN o stati login più recenti rispetto a Firestore, sincronizza verso Firestore
    if (this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['volontari']) {
      if (this.computeVolontariSig(mergedVols) !== this.computeVolontariSig(prevVols)) {
        this.scheduleShardWrite('volontari', { volontari: mergedVols, volontariEliminatiIds: deletedIds });
      }
    }
    if (this.firebaseSession.isAuthorized && this.shardLoadedFromCloud['mission']) {
      if (JSON.stringify(mergedSessions) !== JSON.stringify(prevSessions)) {
        this.scheduleShardWrite('mission', { loggedSessions: mergedSessions });
      }
    }

    // E viceversa: se Firestore aveva account assenti su Express, o se Express contiene ancora account eliminati
    // o non ha ancora tutte le tombstone di eliminazione, riallinea immediatamente Express
    const incIds = new Set(incomingVols.map((v: any) => v?.id).filter(Boolean));
    const incDeletedSet = new Set(normalizeDeletedIds(incomingState.volontariEliminatiIds));
    const expressHasDeletedZombie = incomingVols.some(
      (v: any) => v?.id && deletedIds.includes(String(v.id).trim())
    );
    const expressMissingTombstones = deletedIds.some((id) => !incDeletedSet.has(id));
    if (
      expressHasDeletedZombie ||
      expressMissingTombstones ||
      prevVols.some((v: any) => v?.id && !deletedIds.includes(v.id) && !incIds.has(v.id))
    ) {
      this.pushVolontariToExpressIfNeeded(mergedVols, deletedIds);
    }

    return {
      ...incomingState,
      ...this.cloudState,
      volontari: mergedVols,
      volontariEliminatiIds: deletedIds,
      corsiFormazione: stripLegacyCorsi(this.cloudState.corsiFormazione ?? incomingState.corsiFormazione),
    };
  }

  private handleDisconnect() {
    this.wsConnected = false;
    this.recomputeConnectionStatus();
    if (!this.isServerlessStaticHost()) {
      this.scheduleReconnect();
    }
  }

  private emitConnectionChange() {
    this.emit('connection_change', this.getConnectionInfo());
  }

  private scheduleReconnect() {
    if (!this.reconnectTimer) {
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this.connect();
      }, 4000);
    }
  }

  // Polling automatico di sicurezza su backend Express (su Vercel statico usa solo listener Firestore live + rete di sicurezza ogni 15 min)
  private startFallbackPolling() {
    if (typeof window === 'undefined' || isDemoModeActive()) return;
    if (this.isServerlessStaticHost()) {
      // Su hosting statico Vercel (www.croceoro.org) i listener Firestore onSnapshot (incl. pin_reset_profiles) sono già in tempo reale.
      // Mantiene solo una verifica di sicurezza ogni 15 minuti a tab visibile invece di interrogare Firestore ogni 20 secondi!
      this.pollTimer = setInterval(() => {
        if (this.firebaseSession.isAuthorized && document.visibilityState === 'visible') {
          this.reconcileCompletedPinResets().catch(() => {});
        }
      }, 15 * 60 * 1000);
      return;
    }

    let pollCount = 0;
    let lastPollSignature = '';

    const runPoll = async () => {
      pollCount++;
      if (this.firebaseSession.isAuthorized && pollCount % 120 === 0 && document.visibilityState === 'visible') {
        this.reconcileCompletedPinResets().catch(() => {});
      }

      if (!this.wsConnected || pollCount % 4 === 0) {
        try {
          const baseUrl = this.getApiBaseUrl();
          const res = await fetch(`${baseUrl}/api/sync`, {
            headers: { Accept: 'application/json' },
            cache: 'no-store',
          });
          if (!res.ok) {
            this.httpPollingOk = false;
            this.lastError = `Server HTTP ${res.status}`;
            this.recomputeConnectionStatus();
            return;
          }
          const data = await res.json();
          if (data && data.state) {
            this.httpPollingOk = true;
            this.lastError = null;
            const mergedState = this.mergeIncomingExpressState(data.state);
            this.recomputeConnectionStatus();
            let nextSig = '';
            try {
              nextSig = JSON.stringify(mergedState);
            } catch {}
            if (!nextSig || nextSig !== lastPollSignature) {
              lastPollSignature = nextSig;
              this.emit('POLL_SYNC', mergedState);
            }
          } else {
            // Backend serverless privo di stato in-memory (es. Vercel senza Firebase Auth attiva)
            this.httpPollingOk = false;
            this.recomputeConnectionStatus();
          }
        } catch (err: any) {
          this.httpPollingOk = false;
          this.lastError = err?.message || 'Errore di rete';
          this.recomputeConnectionStatus();
        }
      }
    };

    runPoll();
    this.pollTimer = setInterval(runPoll, 2500);
  }

  public on(event: string, handler: MessageHandler) {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler);

    // Replay immediato se l'elenco volontari (shard privato o roster pubblico zero-PII)
    // è già arrivato dal Cloud prima del mount del componente React
    if (
      event === 'VOLONTARI_UPDATED' &&
      Array.isArray(this.cloudState.volontari) &&
      this.cloudState.volontari.length > 0
    ) {
      const snapshotVols = this.cloudState.volontari;
      const snapshotDeleted = Array.isArray(this.cloudState.volontariEliminatiIds)
        ? this.cloudState.volontariEliminatiIds
        : [];
      Promise.resolve().then(() => {
        if (this.handlers.get(event)?.has(handler)) {
          try {
            handler({
              volontari: snapshotVols,
              volontariEliminatiIds: snapshotDeleted,
            });
          } catch {}
        }
      });
    }

    return () => {
      const set = this.handlers.get(event);
      if (set) {
        set.delete(handler);
      }
    };
  }

  private emit(event: string, data: any) {
    const set = this.handlers.get(event);
    if (set) {
      set.forEach((fn) => {
        try {
          fn(data);
        } catch (err) {
          console.error(`[Realtime] Errore nel gestore ${event}:`, err);
        }
      });
    }
  }

  private applyLocalEventToShards(type: string, data: any) {
    const nowTime = formatTimeItaly(undefined, false);

    switch (type) {
      case 'DISPATCH_MISSION': {
        const isAutonomo = Boolean(data?.autonomoVolontario);
        const isManualReopen = Boolean(data?._manualDispatch);
        const dispatchCod = String(data?.codice || '').trim();
        if (dispatchCod) {
          if (isManualReopen) {
            this.addCodiciServiziChiusi([], dispatchCod);
          } else if (this.isServiceClosedCode(dispatchCod)) {
            break;
          }
        }
        const kmInizioIniziale = String(data?.kmInizio ?? '');
        this.cloudState.activeMission = data;
        this.cloudState.letturaConfermata = isAutonomo;
        this.cloudState.kmInizio = kmInizioIniziale;
        this.cloudState.ringing = isAutonomo
          ? { active: false, source: '', soundType: 'telefono', timestamp: Date.now() }
          : {
              active: true,
              source: `Centrale Operativa (${data?.codice || 'Nuova Scheda'})`,
              soundType: data?.urgenza === 'ROSSO' ? 'sirena' : 'telefono',
              timestamp: Date.now(),
            };
        if (isAutonomo) {
          this.savePendingAutonomousMission(data);
        } else {
          this.clearPendingAutonomousMission();
        }
        this.scheduleShardWrite('mission', {
          activeMission: data,
          letturaConfermata: isAutonomo,
          operativeTimes: {},
          datiDestinazione: null,
          kmInizio: kmInizioIniziale,
          kmFine: '',
          ringing: this.cloudState.ringing,
          codiciServiziChiusi: this.getCodiciServiziChiusiCached(),
        });
        // Per servizi autonomi: invia subito su Postgres senza attendere il debounce di 200ms (protezione standby immediato)
        if (isAutonomo && this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
          if (this.pinSyncWriteTimers['mission']) {
            clearTimeout(this.pinSyncWriteTimers['mission']);
            delete this.pinSyncWriteTimers['mission'];
          }
          void this.flushShardToPinSync('mission', false, true);
        }
        this.writeRadioLiveStateToCloud('general');
        break;
      }
      case 'CONFIRM_MISSION_READ':
        this.scheduleShardWrite('mission', {
          letturaConfermata: true,
          ringing: { active: false, source: '', soundType: 'telefono', timestamp: Date.now() },
        });
        break;
      case 'TRIGGER_RING': {
        const ringTs = Date.now();
        const nextRing = {
          active: true,
          source: data?.source || 'Centrale',
          soundType: data?.soundType || 'telefono',
          timestamp: ringTs,
        };
        this.lastRadioRingTimestamp = ringTs;
        this.cloudState.ringing = nextRing;
        this.scheduleShardWrite('mission', { ringing: nextRing });
        this.writeRadioLiveStateToCloud('general');
        break;
      }
      case 'STOP_RING': {
        const stopTs = Date.now();
        const nextRing = { active: false, source: '', soundType: 'telefono', timestamp: stopTs };
        this.lastRadioRingTimestamp = stopTs;
        this.cloudState.ringing = nextRing;
        this.scheduleShardWrite('mission', { ringing: nextRing });
        this.writeRadioLiveStateToCloud('general');
        break;
      }
      case 'UPDATE_OPERATIVE_TIMES': {
        const mergedTimes = mergeOperativeTimesImmutable(this.cloudState.operativeTimes, data?.times);
        this.cloudState.operativeTimes = mergedTimes;
        this.scheduleShardWrite('mission', {
          operativeTimes: mergedTimes,
        });
        if (this.cloudState.activeMission?.autonomoVolontario || this.readPendingAutonomousMission()) {
          this.updatePendingAutonomousMissionState({ times: mergedTimes });
          if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
            if (this.pinSyncWriteTimers['mission']) {
              clearTimeout(this.pinSyncWriteTimers['mission']);
              delete this.pinSyncWriteTimers['mission'];
            }
            void this.flushShardToPinSync('mission', false, true);
          }
          this.writeRadioLiveStateToCloud('general');
        }
        break;
      }
      case 'UPDATE_KM': {
        const patchMission: Record<string, any> = {
          kmInizio: data?.kmInizio ?? this.cloudState.kmInizio ?? '',
          kmFine: data?.kmFine ?? this.cloudState.kmFine ?? '',
        };
        if (data?.campiCompilatiDa && this.cloudState.activeMission) {
          patchMission.activeMission = {
            ...this.cloudState.activeMission,
            campiCompilatiDa: {
              ...(this.cloudState.activeMission.campiCompilatiDa || {}),
              ...data.campiCompilatiDa,
            },
          };
        }
        this.scheduleShardWrite('mission', patchMission);
        if (this.cloudState.activeMission?.autonomoVolontario || this.readPendingAutonomousMission()) {
          this.updatePendingAutonomousMissionState({
            mission: patchMission.activeMission,
            kmInizio: patchMission.kmInizio,
          });
        }
        break;
      }
      case 'UPDATE_MISSION_DRAFT_DATA': {
        if (this.cloudState.activeMission) {
          const prevM = this.cloudState.activeMission;
          const nextM: any = { ...prevM };
          if (data?.manovreEffettuatePatologie !== undefined) {
            nextM.manovreEffettuatePatologie = data.manovreEffettuatePatologie;
          }
          if (data?.noteNonVet !== undefined) {
            nextM.noteNonVet = data.noteNonVet;
          }
          if (data?.capoServizioId !== undefined) {
            nextM.capoServizioId = data.capoServizioId;
          }
          if (data?.capoServizioNome !== undefined) {
            nextM.capoServizioNome = data.capoServizioNome;
          }
          if (data?.convalidaCapoServizio !== undefined) {
            nextM.convalidaCapoServizio = data.convalidaCapoServizio;
          }
          if (data?.presaVisioneCentraleAutonomo !== undefined) {
            nextM.presaVisioneCentraleAutonomo = data.presaVisioneCentraleAutonomo;
          }
          if (data?.campiCompilatiDa && typeof data.campiCompilatiDa === 'object') {
            nextM.campiCompilatiDa = {
              ...(prevM.campiCompilatiDa || {}),
              ...data.campiCompilatiDa,
            };
          }
          this.scheduleShardWrite('mission', { activeMission: nextM });
        }
        break;
      }
      case 'SEND_RADIO_MESSAGE': {
        const hasAudio = Boolean(data?.audioDataUrl && typeof data.audioDataUrl === 'string');
        const label = data?.testo || (hasAudio ? `🎙️ Messaggio Audio (${Number(data.audioDurationSec) || 1}s)` : '');
        const nomeSuffix = data?.mittenteNome ? ` (${data.mittenteNome})` : '';
        const groupSuffix = data?.groupName ? ` • GRUPPO: ${data.groupName}` : '';
        const msgObj = {
          id: data?.clientMsgId ? String(data.clientMsgId) : `rad-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          orario: nowTime,
          testo: `RADIO [${data?.mittente || 'RADIO'}${nomeSuffix}${groupSuffix}]: ${label}`,
          tipo: data?.mittente === 'CENTRALE' ? 'centrale' : 'mezzo',
          createdAtMs: Date.now(),
          ...(data?.groupId ? { groupId: data.groupId, groupName: data.groupName } : {}),
          ...(hasAudio
            ? {
                audioDataUrl: data.audioDataUrl,
                audioDurationSec: Number(data.audioDurationSec) || 1,
                audioMimeType: data.audioMimeType || 'audio/mp4',
                mittenteNome: data.mittenteNome,
              }
            : {}),
        };
        const merged = this.mergeRadioNotificheById(this.cloudState.notifiche || [], [msgObj]);
        this.cloudState.notifiche = merged;
        this.scheduleShardWrite('mission', { notifiche: merged.slice(-40) });
        // Pubblica su radio_slots/chat_feed: consegna istantanea bidirezionale per Centrale, Volontari PIN e Telefoni di Servizio
        this.writeRadioChatFeedToCloud(msgObj);
        this.emit('RADIO_CHAT_FEED_UPDATED', { notifiche: merged, isLocalOptimistic: true });

        // Invia notifica Push Web per messaggi radio testuali e clip vocali (anche su hosting statico Vercel e da volontari PIN/Telefoni di Servizio)
        const msgChId = data?.groupId ? String(data.groupId) : 'general';
        const targetGrpObj =
          msgChId !== 'general' && Array.isArray(this.cloudState.radioGroups)
            ? this.cloudState.radioGroups.find((g: any) => String(g?.id || '') === msgChId)
            : null;
        const senderLabel = String(data?.mittenteNome || data?.mittente || 'Radio');
        this.dispatchRadioPushAlert({
          tipo: 'radio_message',
          channelId: msgChId,
          title: data?.groupName
            ? `🔒 RADIO ${String(data.groupName).toUpperCase()}: ${senderLabel}`
            : hasAudio
            ? `🎙️ VOCALE RADIO: ${senderLabel}`
            : `📻 MESSAGGIO RADIO: ${senderLabel}`,
          body: hasAudio
            ? `${senderLabel} ha inviato un messaggio vocale (${Number(data.audioDurationSec) || 1}s). Tocca per ascoltare.`
            : label.slice(0, 180),
          speakerName: senderLabel,
          isEmergency: false,
          allowedMemberIds: Array.isArray(targetGrpObj?.memberIds) ? targetGrpObj.memberIds.map(String) : undefined,
        }).catch(() => {});
        break;
      }
      case 'TOGGLE_RADIO_PTT_LIVE': {
        if (data?.role === 'admin') {
          const nextEnabled = Boolean(data?.enabled);
          const toggledBy = String(data?.operatorName || 'Operatore Centrale');
          const toggledAt = Date.now();
          this.cloudState.radioPtt = {
            enabled: nextEnabled,
            toggledBy,
            toggledAt,
            codecMode: 'adpcm-24k',
            activeSpeaker: nextEnabled ? (this.cloudState.radioPtt?.activeSpeaker || null) : null,
          };
          this.cloudState.radioPttEnabled = nextEnabled;
          this.cloudState.radioPttToggledAt = toggledAt;
          this.emit('RADIO_PTT_STATE', { radioPtt: this.cloudState.radioPtt, isLocalOptimistic: true });
          this.scheduleShardWrite('mission', {
            radioPtt: this.cloudState.radioPtt,
            radioPttEnabled: nextEnabled,
            radioPttToggledBy: toggledBy,
            radioPttToggledAt: toggledAt,
            ...(!nextEnabled ? { radioPttActiveSpeaker: null } : {}),
          });
          this.writeRadioLiveStateToCloud('general');
          if (nextEnabled) {
            this.dispatchRadioPushAlert({
              tipo: 'radio_channel_on',
              channelId: 'general',
              title: '📻 RADIO GENERALE (TUTTI) ATTIVATA',
              body: `${toggledBy} ha acceso il canale radio generale. Apri per ascoltare o parlare in diretta.`,
              speakerName: toggledBy,
              isEmergency: false,
            }).catch(() => {});
          }
        }
        break;
      }
      case 'CREATE_RADIO_GROUP': {
        if (data?.role === 'admin' && data?.name) {
          const cleanName = String(data.name).trim();
          const reqId = String(data.id || `grp-${Date.now()}`);
          const current = Array.isArray(this.cloudState.radioGroups) ? [...this.cloudState.radioGroups] : [];
          const exists = current.some(
            (g: any) =>
              g.id === reqId ||
              String(g.name || '').trim().toLowerCase() === cleanName.toLowerCase()
          );
          if (!exists && cleanName) {
            current.push({
              id: reqId,
              name: cleanName,
              enabled: Boolean(data.enabled),
              memberIds: Array.isArray(data.memberIds) ? data.memberIds.map(String) : [],
              createdBy: String(data.operatorName || 'Operatore Centrale'),
              createdAt: Date.now(),
              activeSpeaker: null,
            });
            this.lastRadioGroupsUpdatedAt = Date.now();
            this.cloudState.radioGroups = current;
            this.emit('RADIO_GROUPS_UPDATED', { radioGroups: current, isLocalOptimistic: true });
            this.scheduleShardWrite('config', { radioGroups: current });
            this.writeRadioLiveStateToCloud(reqId);
          }
        }
        break;
      }
      case 'UPDATE_RADIO_GROUP_MEMBERS': {
        if (data?.role === 'admin' && data?.groupId) {
          const current = (Array.isArray(this.cloudState.radioGroups) ? this.cloudState.radioGroups : []).map((g: any) =>
            g.id === data.groupId
              ? {
                  ...g,
                  name: data.name ? String(data.name).trim() : g.name,
                  memberIds: Array.isArray(data.memberIds) ? data.memberIds.map(String) : g.memberIds,
                }
              : g
          );
          this.lastRadioGroupsUpdatedAt = Date.now();
          this.cloudState.radioGroups = current;
          this.emit('RADIO_GROUPS_UPDATED', { radioGroups: current, isLocalOptimistic: true });
          this.scheduleShardWrite('config', { radioGroups: current });
          this.writeRadioLiveStateToCloud(String(data.groupId));
        }
        break;
      }
      case 'TOGGLE_RADIO_GROUP_LIVE': {
        if (data?.role === 'admin' && data?.groupId) {
          const toggledBy = String(data.operatorName || 'Operatore Centrale');
          const nextEnabled = Boolean(data.enabled);
          let targetGrp: any = null;
          const current = (Array.isArray(this.cloudState.radioGroups) ? this.cloudState.radioGroups : []).map((g: any) => {
            if (g.id === data.groupId) {
              targetGrp = {
                ...g,
                enabled: nextEnabled,
                toggledBy,
                toggledAt: Date.now(),
                activeSpeaker: nextEnabled ? g.activeSpeaker : null,
              };
              return targetGrp;
            }
            return g;
          });
          this.lastRadioGroupsUpdatedAt = Date.now();
          this.cloudState.radioGroups = current;
          this.emit('RADIO_GROUPS_UPDATED', {
            radioGroups: current,
            toggledGroupId: String(data.groupId),
            toggledEnabled: nextEnabled,
            toggledBy,
            isLocalOptimistic: true,
          });
          this.scheduleShardWrite('config', { radioGroups: current });
          this.writeRadioLiveStateToCloud(String(data.groupId));
          if (nextEnabled && targetGrp) {
            this.dispatchRadioPushAlert({
              tipo: 'radio_channel_on',
              channelId: String(targetGrp.id),
              title: `🔒 RADIO GRUPPO "${targetGrp.name}" ATTIVATA`,
              body: `${toggledBy} ha acceso il canale riservato del gruppo ${targetGrp.name}.`,
              speakerName: toggledBy,
              isEmergency: false,
              allowedMemberIds: Array.isArray(targetGrp.memberIds) ? targetGrp.memberIds : [],
            }).catch(() => {});
          }
        }
        break;
      }
      case 'DELETE_RADIO_GROUP': {
        if (data?.role === 'admin' && data?.groupId) {
          const current = (Array.isArray(this.cloudState.radioGroups) ? this.cloudState.radioGroups : []).filter(
            (g: any) => g.id !== data.groupId
          );
          this.lastRadioGroupsUpdatedAt = Date.now();
          this.cloudState.radioGroups = current;
          this.emit('RADIO_GROUPS_UPDATED', { radioGroups: current, isLocalOptimistic: true });
          this.scheduleShardWrite('config', { radioGroups: current });
          this.writeRadioLiveStateToCloud('general');
        }
        break;
      }
      case 'TRIGGER_RADIO_EMERGENCY': {
        if (data?.role === 'admin') {
          const nextActive = data?.active !== false;
          const opName = String(data?.operatorName || 'Operatore Centrale');
          const nextEm = {
            active: nextActive,
            triggeredBy: opName,
            triggeredAt: Date.now(),
            message: nextActive ? String(data?.message || 'ALLERTA EMERGENZA RADIO CENTRALE') : '',
          };
          const nextRadioPtt = {
            ...(this.cloudState.radioPtt || { enabled: false, activeSpeaker: null }),
            activeSpeaker: nextActive ? (this.cloudState.radioPtt?.activeSpeaker || null) : null,
          };
          this.cloudState.radioEmergency = nextEm;
          this.cloudState.radioPtt = nextRadioPtt;
          this.emit('RADIO_EMERGENCY_STATE', {
            radioEmergency: nextEm,
            radioPtt: nextRadioPtt,
            isLocalOptimistic: true,
          });
          this.scheduleShardWrite('mission', {
            radioEmergency: nextEm,
            radioPtt: nextRadioPtt,
            ...(!nextActive ? { radioAudioBurst: null } : {}),
          });
          this.writeRadioLiveStateToCloud('emergency');
          if (nextActive) {
            this.dispatchRadioPushAlert({
              tipo: 'radio_emergency',
              channelId: 'emergency',
              title: '🚨 EMERGENZA RADIO CENTRALE OPERATIVA',
              body: `${opName} ha attivato il canale di EMERGENZA PRIORITARIA. Apri subito per ascoltare!`,
              speakerName: opName,
              isEmergency: true,
            }).catch(() => {});
          }
        }
        break;
      }
      case 'PTT_START': {
        const chId = String(data?.channelId || 'general');
        const isEmerg = Boolean(data?.isEmergency || chId === 'emergency');
        const incomingVolId = String(data?.volontarioId || '').trim();
        if (incomingVolId && incomingVolId !== 'vol-admin' && incomingVolId !== 'admin-centrale-root') {
          this.localRadioClientMeta.volontarioId = incomingVolId;
        }
        const txId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        this.activeRadioTxId = txId;
        this.radioTxRecordedChunks = [];
        this.pttCloudChunkBuffer = [];
        if (this.pttCloudFlushTimer) {
          clearTimeout(this.pttCloudFlushTimer);
          this.pttCloudFlushTimer = null;
        }
        const spk = {
          speakerId: String(data?.speakerId || ''),
          speakerName: String(data?.speakerName || (data?.role === 'admin' ? 'Centrale Operativa' : 'Volontario')),
          role: (data?.role === 'admin' ? 'admin' : 'volontario') as 'admin' | 'volontario',
          isCentralePriority: data?.role === 'admin',
          channelId: isEmerg ? 'emergency' : chId,
          isEmergency: isEmerg,
          startedAt: Date.now(),
          lastChunkAt: Date.now(),
          txId,
        };
        this.activeRadioTxMeta = {
          txId,
          channelId: isEmerg ? 'emergency' : chId,
          speakerId: spk.speakerId,
          speakerName: spk.speakerName,
          role: spk.role,
          isEmergency: isEmerg,
          startedAt: spk.startedAt,
        };

        let grpMembers: string[] | undefined;
        let grpName = '';
        if (!isEmerg && chId !== 'general') {
          const grpObj =
            data?.groupSnapshot ||
            (Array.isArray(this.cloudState.radioGroups)
              ? this.cloudState.radioGroups.find((g: any) => String(g?.id || '') === chId)
              : null);
          if (grpObj) {
            grpMembers = Array.isArray(grpObj.memberIds) ? grpObj.memberIds.map(String) : [];
            grpName = String(grpObj.name || 'Gruppo');
          }
          const nextGroupSpeakers = {
            ...(this.cloudState.radioGroupSpeakers || {}),
            [chId]: spk,
          };
          this.cloudState.radioGroupSpeakers = nextGroupSpeakers;
          this.scheduleShardWrite('mission', {
            radioGroupSpeakers: nextGroupSpeakers,
          });
        } else {
          const nextRadioPtt = {
            ...(this.cloudState.radioPtt || { enabled: false, activeSpeaker: null }),
            activeSpeaker: spk,
          };
          this.cloudState.radioPtt = nextRadioPtt;
          if (isEmerg) {
            this.cloudState.radioEmergency = {
              active: true,
              triggeredBy: spk.speakerName,
              triggeredAt: Date.now(),
              message: `TRASMISSIONE VOCALE EMERGENZA IN CORSO (${spk.speakerName})`,
            };
          }
          this.scheduleShardWrite('mission', {
            radioPtt: nextRadioPtt,
            radioPttActiveSpeaker: spk,
            ...(isEmerg ? { radioEmergency: this.cloudState.radioEmergency } : {}),
          });
        }

        // Scrittura istantanea (<150ms) sul doc leggero radio_slots/live_state
        this.writeRadioLiveStateToCloud(isEmerg ? 'emergency' : chId, txId);

        // Risveglio Push ad alta priorità per dispositivi con app chiusa / schermo bloccato
        this.dispatchRadioPushAlert({
          tipo: isEmerg ? 'radio_emergency' : 'radio_ptt',
          channelId: isEmerg ? 'emergency' : chId,
          title: isEmerg
            ? `🚨 EMERGENZA VOCALE: ${spk.speakerName}`
            : grpName
            ? `🔒 RADIO ${grpName}: ${spk.speakerName}`
            : `📻 RADIO LIVE: ${spk.speakerName}`,
          body: isEmerg
            ? `${spk.speakerName} sta trasmettendo in EMERGENZA! Tocca per ascoltare subito.`
            : `${spk.speakerName} sta parlando in diretta via Walkie-Talkie. Tocca per ascoltare.`,
          speakerName: spk.speakerName,
          isEmergency: isEmerg,
          transmissionId: txId,
          allowedMemberIds: grpMembers,
        }).catch(() => {});
        break;
      }
      case 'PTT_STOP': {
        if (this.pttCloudFlushTimer) {
          clearTimeout(this.pttCloudFlushTimer);
          this.pttCloudFlushTimer = null;
        }
        // FLUSH obbligatorio dei pacchetti finali (non troncare mai l'ultima parola!)
        this.flushPttChunksToRadioRing(true);
        // Salva il messaggio vocale completo in radio_slots/last_tx per replay immediato su risveglio background
        this.saveLastTxToRadioCloud();

        const chIdStop = String(data?.channelId || this.activeRadioTxMeta?.channelId || '');
        const patchStop: Record<string, any> = { radioAudioBurst: null };
        const currSpk = this.cloudState.radioPtt?.activeSpeaker;
        if (!currSpk || currSpk.speakerId === data?.speakerId) {
          patchStop.radioPtt = {
            ...(this.cloudState.radioPtt || { enabled: false, activeSpeaker: null }),
            activeSpeaker: null,
          };
          patchStop.radioPttActiveSpeaker = null;
          this.cloudState.radioPtt = patchStop.radioPtt;
        }
        if (chIdStop && chIdStop !== 'general' && chIdStop !== 'emergency') {
          patchStop.radioGroupSpeakers = {
            ...(this.cloudState.radioGroupSpeakers || {}),
            [chIdStop]: null,
          };
          this.cloudState.radioGroupSpeakers = patchStop.radioGroupSpeakers;
        } else if (this.cloudState.radioGroupSpeakers && typeof this.cloudState.radioGroupSpeakers === 'object') {
          const nextGrpSpk = { ...this.cloudState.radioGroupSpeakers };
          let changed = false;
          Object.keys(nextGrpSpk).forEach((gid) => {
            if (nextGrpSpk[gid]?.speakerId === data?.speakerId) {
              nextGrpSpk[gid] = null;
              changed = true;
            }
          });
          if (changed) {
            patchStop.radioGroupSpeakers = nextGrpSpk;
            this.cloudState.radioGroupSpeakers = nextGrpSpk;
          }
        }
        this.writeRadioLiveStateToCloud(chIdStop || 'general', this.activeRadioTxId);
        this.activeRadioTxMeta = null;
        this.radioTxRecordedChunks = [];
        this.scheduleShardWrite('mission', patchStop);
        break;
      }
      case 'UPDATE_GPS': {
        const patch: Record<string, any> = { gpsPosition: data };
        const volIdGps = data?.volontarioId ? String(data.volontarioId).trim() : '';
        if (volIdGps && typeof data?.lat === 'number' && typeof data?.lng === 'number') {
          const entry = {
            volontarioId: volIdGps,
            volontarioNome: String(data?.volontarioNome || ''),
            lat: data.lat,
            lng: data.lng,
            accuracy: typeof data?.accuracy === 'number' ? data.accuracy : (typeof data?.accuratezza === 'number' ? data.accuratezza : 0),
            speed: typeof data?.speed === 'number' ? data.speed : (typeof data?.velocita === 'number' ? data.velocita : 0),
            orario: String(data?.orario || formatTimeItaly()),
            mezzo: String(data?.mezzo || ''),
            inServizio: Boolean(data?.inServizio),
            timestampMs: Number(data?.timestampMs || Date.now()),
          };
          const prevMap = this.cloudState.posizioniVolontariLive && typeof this.cloudState.posizioniVolontariLive === 'object'
            ? { ...this.cloudState.posizioniVolontariLive }
            : {};
          prevMap[volIdGps] = entry;
          this.cloudState.posizioniVolontariLive = prevMap;
          patch.posizioniVolontariLive = prevMap;
          this.emit('VOLONTARI_GPS_UPDATED', { posizioni: prevMap });
          this.writeRadioLiveStateToCloud('general');
        }
        this.scheduleShardWrite('mission', patch);
        break;
      }
      case 'UPDATE_SHIFT': {
        const nowTs = Number(data?.updatedAt) || Date.now();
        const volId = data?.volontarioId ? String(data.volontarioId).trim() : '';
        const prevEntry = volId ? this.cloudState.loggedSessions?.[volId] : undefined;
        const isLogged = Boolean(data?.attivo);
        const loginAt = isLogged
          ? (typeof data?.loginAt === 'number' && data.loginAt > 0 ? data.loginAt : prevEntry?.loginAt || nowTs)
          : prevEntry?.loginAt;
        const logoutAt = !isLogged
          ? (typeof data?.logoutAt === 'number' && data.logoutAt > 0 ? data.logoutAt : nowTs)
          : prevEntry?.logoutAt;
        const logoutReason = !isLogged
          ? String(data?.logoutReason || prevEntry?.logoutReason || 'Uscita manuale dall\'app').trim()
          : prevEntry?.logoutReason;
        const appVersion = String(data?.appVersion || prevEntry?.appVersion || '').trim() || undefined;
        const patchSess = volId
          ? {
              [volId]: {
                loggato: isLogged,
                updatedAt: nowTs,
                ...(loginAt ? { loginAt } : {}),
                ...(logoutAt ? { logoutAt } : {}),
                ...(logoutReason ? { logoutReason } : {}),
                ...(appVersion ? { appVersion } : {}),
                volontarioNome: data?.volontarioNome || undefined,
                mezzoScelto: isLogged ? (data?.mezzoScelto || '') : '',
                orarioInizio: data?.orarioInizio || undefined,
              },
            }
          : {};
        const nextLoggedSessions = mergeLoggedSessionsSafe(this.cloudState.loggedSessions, patchSess);
        if (volId && Array.isArray(this.cloudState.volontari) && this.cloudState.volontari.length > 0) {
          const nextVols = this.cloudState.volontari.map((v: any) =>
            v?.id === volId
              ? {
                  ...v,
                  loggato: isLogged,
                  loggatoUpdatedAt: nowTs,
                  ...(loginAt ? { ultimoLoginAt: loginAt } : {}),
                  ...(logoutAt ? { ultimoLogoutAt: logoutAt } : {}),
                  ...(logoutReason ? { ultimoLogoutMotivo: logoutReason } : {}),
                  ...(appVersion ? { appVersion } : {}),
                }
              : v
          );
          this.cloudState.volontari = nextVols;
          if (this.firebaseSession.isAuthorized || (this.pinSyncActive && this.pinSyncAccessLevel === 'operator')) {
            this.scheduleShardWrite('volontari', { volontari: nextVols });
          }
        }
        this.scheduleShardWrite('mission', {
          activeShift: data,
          loggedSessions: nextLoggedSessions,
        });
        if (volId && volId !== 'vol-admin' && volId !== 'admin-centrale-root') {
          if (!this.firebaseSession.isAuthorized) {
            this.pushVolunteerPresenceToCloud({
              volunteerId: volId,
              loggato: isLogged,
              lastHeartbeatMs: nowTs,
              volontarioNome: data?.volontarioNome || '',
              mezzoScelto: isLogged ? (data?.mezzoScelto || '') : '',
              orarioInizio: data?.orarioInizio || '',
              qualificaTurno: data?.qualificaTurno || '',
              loginAtMs: loginAt,
              logoutAtMs: logoutAt,
              logoutReason,
              appVersion,
              force: true,
            });
          } else if (!isLogged) {
            aggiornaPresenzaVolontarioDaOperatoreFirestore(volId, false, nowTs, logoutReason).catch(() => {});
          }
        }
        break;
      }
      case 'SESSION_HEARTBEAT': {
        const nowTs = Number(data?.updatedAt) || Date.now();
        const volId = data?.volontarioId ? String(data.volontarioId).trim() : '';
        if (volId) {
          const isLogged = data?.loggato !== false;
          const prevEntry = this.cloudState.loggedSessions?.[volId];
          const loginAt = isLogged
            ? (typeof data?.loginAt === 'number' && data.loginAt > 0 ? data.loginAt : prevEntry?.loginAt || nowTs)
            : prevEntry?.loginAt;
          const logoutAt = !isLogged
            ? (typeof data?.logoutAt === 'number' && data.logoutAt > 0 ? data.logoutAt : nowTs)
            : prevEntry?.logoutAt;
          const logoutReason = !isLogged
            ? String(data?.logoutReason || prevEntry?.logoutReason || 'Uscita manuale dall\'app').trim()
            : prevEntry?.logoutReason;
          const appVersion = String(data?.appVersion || prevEntry?.appVersion || '').trim() || undefined;
          const nextLoggedSessions = mergeLoggedSessionsSafe(this.cloudState.loggedSessions, {
            [volId]: {
              loggato: isLogged,
              updatedAt: nowTs,
              ...(loginAt ? { loginAt } : {}),
              ...(logoutAt ? { logoutAt } : {}),
              ...(logoutReason ? { logoutReason } : {}),
              ...(appVersion ? { appVersion } : {}),
              volontarioNome: data?.volontarioNome || undefined,
              mezzoScelto: isLogged ? (data?.mezzoScelto || '') : '',
              orarioInizio: data?.orarioInizio || undefined,
            },
          });
          this.scheduleShardWrite('mission', { loggedSessions: nextLoggedSessions });
          if (Array.isArray(this.cloudState.volontari) && this.cloudState.volontari.length > 0) {
            const nextVols = this.cloudState.volontari.map((v: any) =>
              v?.id === volId
                ? {
                    ...v,
                    loggato: isLogged,
                    loggatoUpdatedAt: nowTs,
                    ...(loginAt ? { ultimoLoginAt: loginAt } : {}),
                    ...(logoutAt ? { ultimoLogoutAt: logoutAt } : {}),
                    ...(logoutReason ? { ultimoLogoutMotivo: logoutReason } : {}),
                    ...(appVersion ? { appVersion } : {}),
                  }
                : v
            );
            this.cloudState.volontari = nextVols;
            if (this.firebaseSession.isAuthorized || (this.pinSyncActive && this.pinSyncAccessLevel === 'operator')) {
              this.scheduleShardWrite('volontari', { volontari: nextVols });
            }
          }
          if (volId !== 'vol-admin' && volId !== 'admin-centrale-root') {
            if (!this.firebaseSession.isAuthorized) {
              this.pushVolunteerPresenceToCloud({
                volunteerId: volId,
                loggato: isLogged,
                lastHeartbeatMs: nowTs,
                volontarioNome: data?.volontarioNome || '',
                mezzoScelto: isLogged ? (data?.mezzoScelto || '') : '',
                orarioInizio: data?.orarioInizio || '',
                qualificaTurno: data?.qualificaTurno || '',
                loginAtMs: loginAt,
                logoutAtMs: logoutAt,
                logoutReason,
                appVersion,
                force: !isLogged,
              });
            } else if (!isLogged) {
              aggiornaPresenzaVolontarioDaOperatoreFirestore(volId, false, nowTs, logoutReason).catch(() => {});
            }
          }
        }
        break;
      }
      case 'ATTESA_DESTINAZIONE_ARRIVO_SUL_POSTO':
        if (this.cloudState.activeMission) {
          this.scheduleShardWrite('mission', {
            activeMission: { ...this.cloudState.activeMission, inAttesaDestinazione: true },
          });
        }
        break;
      case 'UPDATE_DESTINATION_RETURN_CODE':
        if (this.cloudState.activeMission) {
          const nextMission = {
            ...this.cloudState.activeMission,
            destinazione: data?.destinazione,
            codiceRientro: data?.codiceRientro,
            datiProprietarioCentrale: data?.datiProprietarioCentrale ?? this.cloudState.activeMission.datiProprietarioCentrale,
            isStrutturaVeterinaria: data?.isStrutturaVeterinaria ?? this.cloudState.activeMission.isStrutturaVeterinaria,
            decisioneCentraleNonVet: data?.decisioneCentraleNonVet ?? this.cloudState.activeMission.decisioneCentraleNonVet,
            inAttesaDestinazione: false,
          };
          this.scheduleShardWrite('mission', {
            activeMission: nextMission,
          });
          if (nextMission.autonomoVolontario) {
            this.updatePendingAutonomousMissionState({ mission: nextMission });
            this.ensureAutonomousArchiveEntryFromMission(nextMission, this.cloudState.operativeTimes || {});
          }
        }
        break;
      case 'UPDATE_DECISIONE_NON_VET':
        if (this.cloudState.activeMission) {
          this.scheduleShardWrite('mission', {
            activeMission: { ...this.cloudState.activeMission, decisioneCentraleNonVet: data?.decisione },
          });
        }
        break;
      case 'UPDATE_MISSION_OBIETTIVO':
        if (this.cloudState.activeMission) {
          this.scheduleShardWrite('mission', {
            activeMission: {
              ...this.cloudState.activeMission,
              indirizzo: data?.indirizzo,
              isStrutturaVeterinariaPartenza: data?.isStrutturaVeterinariaPartenza,
            },
          });
        }
        break;
      case 'UPDATE_PROTEZIONE_CIVILE_INFO':
        if (this.cloudState.activeMission) {
          this.scheduleShardWrite('mission', {
            activeMission: {
              ...this.cloudState.activeMission,
              numeroSegreteriaSoupRt: data?.numeroSegreteriaSoupRt,
              allertaMeteo: data?.allertaMeteo,
            },
          });
        }
        break;
      case 'UPDATE_PROPRIETARIO_CENTRALE':
        if (this.cloudState.activeMission) {
          this.scheduleShardWrite('mission', {
            activeMission: {
              ...this.cloudState.activeMission,
              datiProprietarioCentrale: data?.datiProprietarioCentrale,
            },
          });
        }
        break;
      case 'UPDATE_MICROCHIP_INFO':
        if (this.cloudState.activeMission) {
          this.scheduleShardWrite('mission', {
            activeMission: {
              ...this.cloudState.activeMission,
              microchip: data?.microchip,
              noMicrochip: data?.noMicrochip,
              tipoAnimale: data?.tipo ?? this.cloudState.activeMission.tipoAnimale,
              tipoAnimaleAltro: data?.tipoAltro ?? this.cloudState.activeMission.tipoAnimaleAltro,
            },
          });
        }
        break;
      case 'UPDATE_DATI_DESTINAZIONE': {
        const patchDest: Record<string, any> = { datiDestinazione: data?.dati };
        if (this.cloudState.activeMission) {
          patchDest.activeMission = {
            ...this.cloudState.activeMission,
            datiDestinazione: data?.dati,
            ...(data?.campiCompilatiDa
              ? {
                  campiCompilatiDa: {
                    ...(this.cloudState.activeMission.campiCompilatiDa || {}),
                    ...data.campiCompilatiDa,
                  },
                }
              : {}),
          };
        }
        this.scheduleShardWrite('mission', patchDest);
        break;
      }
      case 'UPDATE_FOTO_DOCUMENTO':
        if (this.cloudState.activeMission) {
          this.scheduleShardWrite('mission', {
            activeMission: { ...this.cloudState.activeMission, fotoDocumento: data?.fotoDocumento },
          });
        }
        break;
      case 'CLEAR_MISSION': {
        const clearedCod = String(data?.codice || this.cloudState.activeMission?.codice || '').trim();
        if (clearedCod) {
          this.clearPendingAutonomousMission(clearedCod);
        } else {
          this.clearPendingAutonomousMission();
        }
        const nextClosed = this.addCodiciServiziChiusi([clearedCod]);
        this.scheduleShardWrite('mission', {
          activeMission: null,
          letturaConfermata: false,
          operativeTimes: {},
          datiDestinazione: null,
          kmInizio: '',
          kmFine: '',
          ringing: { active: false, source: '', soundType: 'telefono', timestamp: Date.now() },
          codiciServiziChiusi: nextClosed,
        });
        this.writeRadioLiveStateToCloud('general');
        break;
      }
      case 'ANNULLA_INTERVENTO': {
        this.clearPendingAutonomousMission(data?.codice);
        const list = Array.isArray(this.cloudState.serviziArchivio) ? [...this.cloudState.serviziArchivio] : [];
        const codiciElim = new Set(Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : []);
        if (data?.codice && !data?.schedaAperta) {
          codiciElim.add(data.codice);
        }
        const nextClosed = data?.codice ? this.addCodiciServiziChiusi([data.codice]) : this.getCodiciServiziChiusiCached();
        this.scheduleShardWrite('mission', {
          activeMission: null,
          letturaConfermata: false,
          operativeTimes: {},
          kmInizio: '',
          kmFine: '',
          ringing: { active: false, source: '', soundType: 'telefono', timestamp: Date.now() },
          codiciServiziChiusi: nextClosed,
        });
        this.scheduleShardWrite('servizi', {
          serviziArchivio: list,
          codiciEliminati: Array.from(codiciElim),
        });
        this.writeRadioLiveStateToCloud('general');
        break;
      }
      case 'ARCHIVE_SERVICE': {
        const isConcluded = Boolean(
          data?.codice &&
          !data?.inAttesaInizio &&
          (Boolean(data?.inAttesaKm) || Boolean(data?.tempi?.rientro) || Number(data?.kmFine || 0) > 0 || Boolean(data?.annullata))
        );
        if (isConcluded) {
          this.clearPendingAutonomousMission(data.codice);
          const nextClosed = this.addCodiciServiziChiusi([data.codice]);
          const activeCod = String(this.cloudState.activeMission?.codice || '').trim();
          const shouldClearActive = !activeCod || activeCod === data.codice;
          this.scheduleShardWrite('mission', {
            ...(shouldClearActive
              ? {
                  activeMission: null,
                  letturaConfermata: false,
                  operativeTimes: {},
                  datiDestinazione: null,
                  kmInizio: '',
                  kmFine: '',
                  ringing: { active: false, source: '', soundType: 'telefono', timestamp: Date.now() },
                }
              : {}),
            codiciServiziChiusi: nextClosed,
          });
          this.writeRadioLiveStateToCloud('general');
        } else if (data?.autonomoVolontario && data?.inAttesaInizio) {
          this.updatePendingAutonomousMissionState({
            archiveItem: data,
            times: data?.tempi,
          });
        }
        const baseCloud = Array.isArray(this.cloudState.serviziArchivio) ? this.cloudState.serviziArchivio : [];
        const baseList = baseCloud.length > 0 ? baseCloud : readServiziArchivioFromLocalStorage();
        const filtered = baseList.filter((x: any) => x.codice !== data?.codice && x.id !== data?.id);
        filtered.unshift(data);
        saveServiziArchivioToLocalStorage(filtered);
        this.scheduleShardWrite('servizi', { serviziArchivio: filtered });
        break;
      }
      case 'CENTRALE_UPDATE_KM': {
        const current = Array.isArray(this.cloudState.serviziArchivio) ? [...this.cloudState.serviziArchivio] : [];
        let matchedCod = String(data?.codice || '').trim();
        const updated = current.map((s: any) => {
          if (s.id === data?.id || (data?.codice && s.codice === data.codice)) {
            if (!matchedCod && s.codice) matchedCod = String(s.codice).trim();
            return {
              ...s,
              kmInizio: data.kmInizio,
              kmFine: data.kmFine,
              kmTotali: Math.max(0, Math.round((data.kmFine - data.kmInizio) * 10) / 10),
              inAttesaKm: false,
            };
          }
          return s;
        });
        saveServiziArchivioToLocalStorage(updated);
        this.scheduleShardWrite('servizi', { serviziArchivio: updated });
        if (matchedCod) {
          this.clearPendingAutonomousMission(matchedCod);
          const nextClosed = this.addCodiciServiziChiusi([matchedCod]);
          const isMatchActive = this.cloudState.activeMission?.codice === matchedCod;
          this.scheduleShardWrite('mission', {
            ...(isMatchActive
              ? {
                  activeMission: null,
                  letturaConfermata: false,
                  operativeTimes: {},
                  datiDestinazione: null,
                  kmInizio: '',
                  kmFine: '',
                  ringing: { active: false, source: '', soundType: 'telefono', timestamp: Date.now() },
                }
              : {}),
            codiciServiziChiusi: nextClosed,
          });
          this.writeRadioLiveStateToCloud('general');
        }
        break;
      }
      case 'CENTRALE_SIGN_SERVICES': {
        const baseCloud =
          Array.isArray(this.cloudState.serviziArchivio) && this.cloudState.serviziArchivio.length > 0
            ? [...this.cloudState.serviziArchivio]
            : readServiziArchivioFromLocalStorage();
        const idSet = new Set(
          (Array.isArray(data?.ids) ? data.ids : [])
            .map((v: any) => String(v || '').trim())
            .filter(Boolean)
        );
        const dataFirma =
          typeof data?.dataFirmaCentrale === 'string' && data.dataFirmaCentrale.trim()
            ? data.dataFirmaCentrale.trim()
            : formatDateTimeItaly();
        const operatoreNome =
          typeof data?.operatoreNome === 'string' && data.operatoreNome.trim()
            ? data.operatoreNome.trim()
            : 'Centrale Operativa';
        const updated = baseCloud.map((s: any) => {
          const sId = String(s?.id || '').trim();
          const sCod = String(s?.codice || '').trim();
          if ((sId && idSet.has(sId)) || (sCod && idSet.has(sCod))) {
            return {
              ...s,
              firmaOperatoreCentrale: data.firmaBase64,
              operatoreCentraleNome: operatoreNome,
              dataFirmaCentrale: dataFirma,
              visionatoDaCentrale: true,
            };
          }
          return s;
        });
        this.cloudState.serviziArchivio = updated;
        saveServiziArchivioToLocalStorage(updated);
        this.scheduleShardWrite('servizi', { serviziArchivio: updated });
        if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
          void this.flushShardToPinSync('servizi', false, true);
        }
        if (this.firebaseSession.isAuthorized) {
          void this.flushShardToFirestore('servizi');
        }
        this.emit('SERVIZI_ARCHIVIO_UPDATED', {
          serviziArchivio: updated,
          codiciEliminati: this.getCodiciEliminatiCached(),
        });
        break;
      }
      case 'CENTRALE_MARK_VIEWED': {
        const baseCloud =
          Array.isArray(this.cloudState.serviziArchivio) && this.cloudState.serviziArchivio.length > 0
            ? [...this.cloudState.serviziArchivio]
            : readServiziArchivioFromLocalStorage();
        const idSet = new Set(
          (Array.isArray(data?.ids) ? data.ids : [])
            .map((v: any) => String(v || '').trim())
            .filter(Boolean)
        );
        if (idSet.size === 0) break;
        let changed = false;
        const updated = baseCloud.map((s: any) => {
          const sId = String(s?.id || '').trim();
          const sCod = String(s?.codice || '').trim();
          if (((sId && idSet.has(sId)) || (sCod && idSet.has(sCod))) && !s.visionatoDaCentrale) {
            changed = true;
            return { ...s, visionatoDaCentrale: true };
          }
          return s;
        });
        if (!changed) break;
        this.cloudState.serviziArchivio = updated;
        saveServiziArchivioToLocalStorage(updated);
        this.scheduleShardWrite('servizi', { serviziArchivio: updated });
        if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
          void this.flushShardToPinSync('servizi', false, true);
        }
        if (this.firebaseSession.isAuthorized) {
          void this.flushShardToFirestore('servizi');
        }
        this.emit('SERVIZI_ARCHIVIO_UPDATED', {
          serviziArchivio: updated,
          codiciEliminati: this.getCodiciEliminatiCached(),
        });
        break;
      }
      case 'CENTRALE_UPDATE_ARCHIVED_SERVICE': {
        const current = Array.isArray(this.cloudState.serviziArchivio) ? [...this.cloudState.serviziArchivio] : [];
        const updated = current.map((s: any) =>
          s.id === data?.id || s.codice === data?.codice ? data : s
        );
        saveServiziArchivioToLocalStorage(updated);
        this.scheduleShardWrite('servizi', { serviziArchivio: updated });
        const closedUpdated = Boolean(
          data?.codice &&
          !data?.inAttesaInizio &&
          (Boolean(data?.inAttesaKm) || Boolean(data?.tempi?.rientro) || Number(data?.kmFine || 0) > 0 || Boolean(data?.annullata))
        );
        if (closedUpdated) {
          this.clearPendingAutonomousMission(data.codice);
          const nextClosed = this.addCodiciServiziChiusi([data.codice]);
          const isMatchActive = this.cloudState.activeMission?.codice === data.codice;
          this.scheduleShardWrite('mission', {
            ...(isMatchActive
              ? {
                  activeMission: null,
                  letturaConfermata: false,
                  operativeTimes: {},
                  datiDestinazione: null,
                  kmInizio: '',
                  kmFine: '',
                }
              : {}),
            codiciServiziChiusi: nextClosed,
          });
          this.writeRadioLiveStateToCloud('general');
        }
        break;
      }
      case 'DELETE_SERVICE': {
        if (data?.codice) {
          this.clearPendingAutonomousMission(data.codice);
        }
        const current = Array.isArray(this.cloudState.serviziArchivio) ? [...this.cloudState.serviziArchivio] : [];
        const removedItems = Array.isArray(data?.deletedItems) && data.deletedItems.length > 0
          ? data.deletedItems
          : current.filter((s: any) => s.id === data?.id || s.codice === data?.codice);
        const currentCestino = this.getServiziCestinoCached();
        const nextCestinoMap = new Map<string, any>();
        for (const it of removedItems) {
          const san = this.sanitizeItemForCestino(it, data?.eliminatoDa);
          const key = String(san.codice || san.id || '');
          if (key) nextCestinoMap.set(key, san);
        }
        for (const ex of currentCestino) {
          const key = String(ex?.codice || ex?.id || '');
          if (key && !nextCestinoMap.has(key)) nextCestinoMap.set(key, ex);
        }
        const nextCestino = Array.from(nextCestinoMap.values()).slice(0, 100);
        this.cloudState.serviziCestino = nextCestino;
        this.saveServiziCestinoLocal(nextCestino);

        const codiciElim = new Set(Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : []);
        if (data?.codice) codiciElim.add(data.codice);
        const nextClosed = data?.codice ? this.addCodiciServiziChiusi([data.codice]) : this.getCodiciServiziChiusiCached();
        const updated = current.filter((s: any) => s.id !== data?.id && s.codice !== data?.codice);
        const clearActive =
          this.cloudState.activeMission &&
          (this.cloudState.activeMission.codice === data?.codice || this.cloudState.activeMission.id === data?.id);
        this.cloudState.serviziArchivio = updated;
        this.cloudState.codiciEliminati = Array.from(codiciElim);
        saveServiziArchivioToLocalStorage(updated);
        this.scheduleShardWrite('servizi', {
          serviziArchivio: updated,
          codiciEliminati: Array.from(codiciElim),
          serviziCestino: nextCestino,
        });
        this.scheduleShardWrite('mission', {
          ...(clearActive ? { activeMission: null, letturaConfermata: false, operativeTimes: {} } : {}),
          codiciServiziChiusi: nextClosed,
        });
        if (clearActive) {
          this.clearPendingAutonomousMission(data?.codice);
        }
        this.emit('SERVIZI_CESTINO_UPDATED', { serviziCestino: nextCestino });
        this.writeRadioLiveStateToCloud('general');
        break;
      }
      case 'DELETE_SERVICES_BATCH': {
        const current = Array.isArray(this.cloudState.serviziArchivio) ? [...this.cloudState.serviziArchivio] : [];
        const idSet = new Set(Array.isArray(data?.ids) ? data.ids : []);
        const codSet = new Set(Array.isArray(data?.codici) ? data.codici : []);
        const removedItems = Array.isArray(data?.deletedItems) && data.deletedItems.length > 0
          ? data.deletedItems
          : current.filter((s: any) => idSet.has(s.id) || codSet.has(s.codice));
        const currentCestino = this.getServiziCestinoCached();
        const nextCestinoMap = new Map<string, any>();
        for (const it of removedItems) {
          const san = this.sanitizeItemForCestino(it, data?.eliminatoDa);
          const key = String(san.codice || san.id || '');
          if (key) nextCestinoMap.set(key, san);
        }
        for (const ex of currentCestino) {
          const key = String(ex?.codice || ex?.id || '');
          if (key && !nextCestinoMap.has(key)) nextCestinoMap.set(key, ex);
        }
        const nextCestino = Array.from(nextCestinoMap.values()).slice(0, 100);
        this.cloudState.serviziCestino = nextCestino;
        this.saveServiziCestinoLocal(nextCestino);

        const codiciElim = new Set(Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : []);
        codSet.forEach((c: any) => codiciElim.add(c));
        const nextClosed = this.addCodiciServiziChiusi(Array.from(codSet).map((c) => String(c || '')));
        const updated = current.filter((s: any) => !idSet.has(s.id) && !codSet.has(s.codice));
        const clearActive =
          this.cloudState.activeMission &&
          (idSet.has(this.cloudState.activeMission.id) || codSet.has(this.cloudState.activeMission.codice));
        this.cloudState.serviziArchivio = updated;
        this.cloudState.codiciEliminati = Array.from(codiciElim);
        saveServiziArchivioToLocalStorage(updated);
        this.scheduleShardWrite('servizi', {
          serviziArchivio: updated,
          codiciEliminati: Array.from(codiciElim),
          serviziCestino: nextCestino,
        });
        this.scheduleShardWrite('mission', {
          ...(clearActive ? { activeMission: null, letturaConfermata: false, operativeTimes: {} } : {}),
          codiciServiziChiusi: nextClosed,
        });
        this.emit('SERVIZI_CESTINO_UPDATED', { serviziCestino: nextCestino });
        this.writeRadioLiveStateToCloud('general');
        break;
      }
      case 'UPDATE_TURNI':
        if (Array.isArray(data?.turni)) {
          this.scheduleShardWrite('turni', { turni: data.turni });
        }
        break;
      case 'SUBMIT_CANDIDATURA_TURNO': {
        if (data?.turnoId && data?.candidatura?.id) {
          const baseTurni = Array.isArray(this.cloudState.turni) ? [...this.cloudState.turni] : [];
          let found = false;
          const updatedTurni = baseTurni.map((t: any) => {
            if (t?.id === data.turnoId) {
              found = true;
              const esistenti = Array.isArray(t.richiesteIscrizione) ? t.richiesteIscrizione : [];
              const already = esistenti.some((r: any) => r?.id === data.candidatura.id);
              return already
                ? t
                : { ...t, richiesteIscrizione: [...esistenti, data.candidatura] };
            }
            return t;
          });
          if (found) {
            this.scheduleShardWrite('turni', { turni: updatedTurni });
            this.emit('TURNI_UPDATED', { turni: updatedTurni });
          }
        }
        break;
      }
      case 'UPDATE_VOLONTARI_LIST':
        if (Array.isArray(data?.volontari)) {
          const deletedIds = normalizeDeletedIds([
            ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
            ...(Array.isArray(data.volontariEliminatiIds) ? data.volontariEliminatiIds : []),
          ]);
          const merged = mergeVolontariListsSafe(
            Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [],
            data.volontari,
            deletedIds
          );
          this.scheduleShardWrite('volontari', {
            volontari: merged,
            volontariEliminatiIds: deletedIds,
          });
        }
        break;
      case 'CREATE_VOLONTARIO': {
        const current = Array.isArray(this.cloudState.volontari) ? [...this.cloudState.volontari] : [];
        if (data) {
          const deletedIds = normalizeDeletedIds(this.cloudState.volontariEliminatiIds).filter((d) => d !== data.id);
          const merged = mergeVolontariListsSafe(current, [data], deletedIds);
          this.scheduleShardWrite('volontari', {
            volontari: merged,
            volontariEliminatiIds: deletedIds,
          });
        }
        break;
      }
      case 'UPDATE_VOLONTARIO': {
        const current = Array.isArray(this.cloudState.volontari) ? [...this.cloudState.volontari] : [];
        if (data?.id) {
          const deletedIds = normalizeDeletedIds(this.cloudState.volontariEliminatiIds);
          const merged = mergeVolontariListsSafe(current, [data], deletedIds);
          this.scheduleShardWrite('volontari', {
            volontari: merged,
            volontariEliminatiIds: deletedIds,
          });
        }
        break;
      }
      case 'SYNC_SOLLECITO_FIRMA_PIN': {
        if (data?.sollecitoFirmaPin && typeof data.sollecitoFirmaPin === 'object') {
          this.cloudState.sollecitoFirmaPin = data.sollecitoFirmaPin;
          this.scheduleShardWrite('volontari', {
            sollecitoFirmaPin: data.sollecitoFirmaPin,
          });
        }
        break;
      }
      case 'DELETE_VOLONTARIO': {
        if (data?.id || Array.isArray(data?.volontariEliminatiIds)) {
          const deletedIds = normalizeDeletedIds([
            ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
            ...(Array.isArray(data?.volontariEliminatiIds) ? data.volontariEliminatiIds : []),
            ...(data?.id ? [data.id] : []),
          ]);
          const deletedSet = new Set(deletedIds);
          const baseList = Array.isArray(data.volontari)
            ? data.volontari
            : (Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : []);
          const filtered = baseList.filter((v: any) => !v?.id || !deletedSet.has(String(v.id).trim()));
          Object.assign(this.cloudState, {
            volontari: filtered,
            volontariEliminatiIds: deletedIds,
          });
          if (this.firebaseSession.isAuthorized) {
            if (!this.shardLoadedFromCloud['volontari']) {
              this.pendingInitialWrites.add('volontari');
            } else {
              if (this.shardDirtyTimers['volontari']) {
                clearTimeout(this.shardDirtyTimers['volontari']);
                delete this.shardDirtyTimers['volontari'];
              }
              void this.flushShardToFirestoreWithRetry('volontari');
            }
          }
        }
        break;
      }
      case 'UPDATE_CHECKLISTS_TEMPLATES':
        if (Array.isArray(data?.templates)) {
          this.scheduleShardWrite('checklists', { checklistsTemplates: data.templates });
        }
        break;
      case 'SUBMIT_CHECKLIST_COMPILATA': {
        const current = Array.isArray(this.cloudState.checklistsCompilate) ? [...this.cloudState.checklistsCompilate] : [];
        if (data?.checklist) {
          current.unshift(data.checklist);
          this.scheduleShardWrite('checklists', { checklistsCompilate: current.slice(0, 200) });
        }
        break;
      }
      case 'UPDATE_LUOGHI_TIMBRATURA':
        if (Array.isArray(data?.luoghi)) {
          this.scheduleShardWrite('timbrature', { luoghiTimbratura: data.luoghi });
        }
        break;
      case 'UPDATE_TIMBRATURE':
        if (Array.isArray(data?.timbrature)) {
          this.scheduleShardWrite('timbrature', { timbrature: data.timbrature });
        }
        break;
      case 'UPDATE_BACHECA': {
        const patchBacheca: Record<string, any> = {};
        const deletedIds = normalizeDeletedIds([
          ...(Array.isArray(this.cloudState.bachecaEliminatiIds) ? this.cloudState.bachecaEliminatiIds : []),
          ...(Array.isArray(data?.bachecaEliminatiIds) ? data.bachecaEliminatiIds : []),
        ]);
        this.cloudState.bachecaEliminatiIds = deletedIds;
        patchBacheca.bachecaEliminatiIds = deletedIds;
        if (Array.isArray(data?.bacheca)) {
          const merged = mergeComunicazioniBachecaSafe(this.cloudState.bacheca, data.bacheca, deletedIds);
          this.cloudState.bacheca = merged;
          patchBacheca.bacheca = merged;
        }
        if (
          data?.notifica &&
          (data.notifica.tipo === 'nuovo_post' ||
            data.notifica.tipo === 'nuovo_corso' ||
            data.notifica.tipo === 'nuovo_sondaggio' ||
            data.notifica.tipo === 'nuova_convocazione')
        ) {
          const rec: NotificaBachecaRecord = {
            ...data.notifica,
            id: data.notifica.id || `bacheca-${data.notifica.tipo}-${data.notifica.postId || Date.now()}`,
            createdAt: Number(data.notifica.createdAt) || Date.now(),
            soloInApp: data.notifica.soloInApp === true,
          };
          const mergedRecenti = mergeNotificheBachecaRecenti(this.cloudState.notificheBachecaRecenti, [rec]);
          this.cloudState.notificheBachecaRecenti = mergedRecenti;
          patchBacheca.notificheBachecaRecenti = mergedRecenti;
        }
        if (Object.keys(patchBacheca).length > 0) {
          this.scheduleShardWrite('bacheca', patchBacheca);
        }
        break;
      }
      case 'NOTIFICA_BACHECA': {
        const rawNotif = data?.notifica || data;
        if (
          rawNotif &&
          rawNotif.postTitolo &&
          (rawNotif.tipo === 'nuovo_post' ||
            rawNotif.tipo === 'nuovo_corso' ||
            rawNotif.tipo === 'nuovo_sondaggio' ||
            rawNotif.tipo === 'nuova_convocazione' ||
            rawNotif.tipo === 'modifica_movimento_magazzino')
        ) {
          const rec: NotificaBachecaRecord = {
            ...rawNotif,
            id: rawNotif.id || `bacheca-${rawNotif.tipo}-${rawNotif.postId || Date.now()}`,
            createdAt: Number(rawNotif.createdAt) || Date.now(),
            soloInApp: rawNotif.soloInApp === true,
          };
          const mergedRecenti = mergeNotificheBachecaRecenti(this.cloudState.notificheBachecaRecenti, [rec]);
          this.cloudState.notificheBachecaRecenti = mergedRecenti;
          this.scheduleShardWrite('bacheca', { notificheBachecaRecenti: mergedRecenti });
        }
        break;
      }
      case 'UPDATE_GIORNALE_BORDO':
        if (Array.isArray(data?.giornaleBordo)) {
          this.scheduleShardWrite('bacheca', { giornaleBordo: data.giornaleBordo });
        }
        break;
      case 'ADD_GIORNALE_BORDO_VOCE': {
        const current = Array.isArray(this.cloudState.giornaleBordo) ? [...this.cloudState.giornaleBordo] : [];
        if (data?.voce) {
          const filtered = current.filter((v: any) => v.id !== data.voce.id);
          filtered.unshift(data.voce);
          this.scheduleShardWrite('bacheca', { giornaleBordo: filtered });
        }
        break;
      }
      case 'PRESA_VISIONE_GIORNALE_BORDO': {
        const current = Array.isArray(this.cloudState.giornaleBordo) ? [...this.cloudState.giornaleBordo] : [];
        const updated = current.map((v: any) =>
          v.id === data?.voceId
            ? {
                ...v,
                preseVisione: [
                  ...(Array.isArray(v.preseVisione) ? v.preseVisione : []),
                  { operatore: data.operatoreNome, orario: formatDateTimeItaly() },
                ],
              }
            : v
        );
        this.scheduleShardWrite('bacheca', { giornaleBordo: updated });
        break;
      }
      case 'UPDATE_MAGAZZINO_PARTI':
        if (Array.isArray(data?.magazzinoParti)) {
          this.scheduleShardWrite('magazzino', { magazzinoParti: data.magazzinoParti });
        }
        break;
      case 'UPDATE_MAGAZZINO_MEZZI':
        if (Array.isArray(data?.magazzinoMezzi)) {
          const ts =
            typeof data?.updatedAt === 'number' && Number.isFinite(data.updatedAt) && data.updatedAt > 0
              ? data.updatedAt
              : Math.max(Date.now(), getLocalMagazzinoMezziUpdatedAt() + 1);
          this.cloudState.magazzinoMezzi = data.magazzinoMezzi;
          this.cloudState.magazzinoMezziUpdatedAt = ts;
          saveLocalMagazzinoMezziUpdatedAt(ts);
          this.scheduleShardWrite('magazzino', {
            magazzinoMezzi: data.magazzinoMezzi,
            magazzinoMezziUpdatedAt: ts,
          });
          if (this.firebaseSession.isAuthorized) {
            this.flushShardToFirestore('magazzino').catch(() => {});
          }
        }
        break;
      case 'UPDATE_INDIRIZZI_COLLEZIONATI':
        if (Array.isArray(data?.indirizziCollezionati)) {
          this.scheduleShardWrite('indirizzi', { indirizziCollezionati: data.indirizziCollezionati });
        }
        break;
      case 'ADD_INDIRIZZO_COLLEZIONATO': {
        const current = Array.isArray(this.cloudState.indirizziCollezionati) ? [...this.cloudState.indirizziCollezionati] : [];
        if (data?.entry) {
          const idx = current.findIndex((i: any) => i.id === data.entry.id || i.indirizzo?.toLowerCase() === data.entry.indirizzo?.toLowerCase());
          if (idx >= 0) current[idx] = data.entry;
          else current.unshift(data.entry);
          this.scheduleShardWrite('indirizzi', { indirizziCollezionati: current });
        }
        break;
      }
      case 'UPDATE_CONTATTI':
        if (Array.isArray(data?.contatti)) {
          this.scheduleShardWrite('indirizzi', { contatti: data.contatti });
        }
        break;
      case 'UPDATE_CORSI':
        if (Array.isArray(data?.corsiFormazione)) {
          this.scheduleShardWrite('servizi', { corsiFormazione: stripLegacyCorsi(data.corsiFormazione) });
        }
        break;
      case 'UPDATE_MODELLI_ATTESTATI':
        if (data?.modelliAttestatiCategoria && typeof data.modelliAttestatiCategoria === 'object') {
          this.scheduleShardWrite('config', {
            modelliAttestatiCategoria: sanitizzaModelliPerCloud(data.modelliAttestatiCategoria),
            modelliAttestatiUpdatedAt: Number(data.updatedAt) || getModelliAttestatiUpdatedAt() || Date.now()
          });
        }
        break;
      case 'UPDATE_GALLERIA_ATTESTATI':
        if (Array.isArray(data?.galleriaLoghiAttestati)) {
          this.scheduleShardWrite('config', {
            galleriaLoghiAttestati: sanitizzaGalleriaPerCloud(data.galleriaLoghiAttestati),
            galleriaLoghiAttestatiUpdatedAt: Number(data.updatedAt) || getGalleriaLoghiAttestatiUpdatedAt() || Date.now()
          });
        }
        break;
      case 'UPDATE_PRESTAMPATI_ATTESTATI':
        if (Array.isArray(data?.prestampatiAttestati)) {
          this.scheduleShardWrite('config', {
            prestampatiAttestati: sanitizzaPrestampatiPerCloud(data.prestampatiAttestati),
            prestampatiAttestatiUpdatedAt: Number(data.updatedAt) || getPrestampatiAttestatiUpdatedAt() || Date.now()
          });
        }
        break;
      case 'UPDATE_NOTE_DEBITO':
        if (Array.isArray(data?.noteDiDebito)) {
          this.scheduleShardWrite('servizi', { noteDiDebito: data.noteDiDebito });
        }
        break;
      case 'UPDATE_RICEVUTE_CONTABILITA':
        if (Array.isArray(data?.ricevuteContabilita)) {
          this.scheduleShardWrite('servizi', { ricevuteContabilita: data.ricevuteContabilita });
        }
        break;
      case 'UPDATE_TESSERE':
        if (Array.isArray(data?.tessereAssociative)) {
          this.scheduleShardWrite('servizi', { tessereAssociative: data.tessereAssociative });
        }
        break;
      case 'UPDATE_ALTRE_ENTRATE_USCITE':
        if (Array.isArray(data?.altreEntrateUscite)) {
          this.scheduleShardWrite('servizi', { altreEntrateUscite: data.altreEntrateUscite });
        }
        break;
      case 'UPDATE_COSTI_GESTIONE':
        if (Array.isArray(data?.costiGestione)) {
          this.scheduleShardWrite('servizi', { costiGestione: data.costiGestione });
        }
        break;
      case 'UPDATE_COSTI_SERVIZIO':
        if (Array.isArray(data?.costiServizio)) {
          this.scheduleShardWrite('config', { costiServizio: data.costiServizio });
        }
        break;
      case 'UPDATE_CATEGORIE_COSTI_SERVIZIO':
        if (Array.isArray(data?.categorie)) {
          const ts = typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now();
          this.scheduleShardWrite('config', {
            categorieCostiServizio: data.categorie,
            categorieCostiServizioUpdatedAt: ts,
          });
        }
        break;
      case 'UPDATE_MAGAZZINO_VESTIARIO':
        if (Array.isArray(data?.magazzinoVestiario)) {
          this.scheduleShardWrite('magazzino', { magazzinoVestiario: data.magazzinoVestiario });
        }
        break;
      case 'UPDATE_ATTREZZATURE_MAGAZZINO':
        if (Array.isArray(data?.attrezzature)) {
          this.scheduleShardWrite('magazzino', { attrezzatureOperative: data.attrezzature });
        }
        break;
      case 'UPDATE_MOVIMENTI_MAGAZZINO':
        if (Array.isArray(data?.movimenti)) {
          this.scheduleShardWrite('magazzino', { movimentiMagazzino: data.movimenti });
        }
        break;
      case 'UPDATE_MANUTENZIONI':
        if (Array.isArray(data?.manutenzioniMezzi)) {
          this.scheduleShardWrite('magazzino', { manutenzioniMezzi: data.manutenzioniMezzi });
        }
        break;
      case 'UPDATE_MANSIONI_CONFIG':
        this.scheduleShardWrite('config', {
          ...(Array.isArray(data?.catalogoMansioni) ? { catalogoMansioni: data.catalogoMansioni } : {}),
          ...(Array.isArray(data?.categorieMansioni) ? { categorieMansioni: data.categorieMansioni } : {}),
          ...(Array.isArray(data?.customEmojiIcons) ? { customEmojiIcons: data.customEmojiIcons } : {}),
          ...(data?.customEmojiIconsUpdatedAt ? { customEmojiIconsUpdatedAt: data.customEmojiIconsUpdatedAt } : {}),
          mansioniConfigUpdatedAt: data?.updatedAt || Date.now(),
        });
        break;
      case 'UPDATE_NOMI_DATABASE':
        if (data?.nomiDatabase && typeof data.nomiDatabase === 'object') {
          this.scheduleShardWrite('config', {
            nomiDatabase: data.nomiDatabase,
            nomiDatabaseUpdatedAt: data?.updatedAt || Date.now(),
          });
        }
        break;
      case 'UPDATE_MEZZI_FLOTTA':
        if (Array.isArray(data?.mezziFlotta)) {
          this.scheduleShardWrite('config', {
            mezziFlotta: data.mezziFlotta,
            mezziFlottaUpdatedAt: data?.updatedAt || Date.now(),
          });
        }
        break;
      case 'UPDATE_TIPOLOGIE_MEZZO':
        if (Array.isArray(data?.tipologieMezzo)) {
          this.scheduleShardWrite('config', {
            tipologieMezzo: data.tipologieMezzo,
            tipologieMezzoUpdatedAt: data?.updatedAt || Date.now(),
          });
        }
        break;
      case 'UPDATE_TIPOLOGIE_SEDE':
        if (Array.isArray(data?.tipologieSede)) {
          this.scheduleShardWrite('config', {
            tipologieSede: data.tipologieSede,
            tipologieSedeUpdatedAt: data?.updatedAt || Date.now(),
          });
        }
        break;
      case 'UPDATE_TIPI_TURNO':
        if (Array.isArray(data?.tipiTurno)) {
          this.scheduleShardWrite('config', {
            tipiTurno: data.tipiTurno,
            tipiTurnoUpdatedAt: data?.updatedAt || Date.now(),
          });
        }
        break;
      case 'UPDATE_SCADENZE_FISCALI_ODV':
        this.scheduleShardWrite('config', {
          ...(Array.isArray(data?.scadenze) ? { scadenzeFiscaliOdv: data.scadenze } : {}),
          ...(data?.config ? { configScadenzeFiscaliOdv: data.config } : {}),
          scadenzeFiscaliUpdatedAt: data?.updatedAt || Date.now(),
        });
        break;
      case 'UPDATE_AULE_FORMAZIONE':
        if (Array.isArray(data?.aule)) {
          this.scheduleShardWrite('config', {
            auleFormazione: data.aule,
            auleFormazioneUpdatedAt: data?.updatedAt || Date.now(),
          });
        }
        break;
      case 'UPDATE_IMPOSTAZIONI_MACRO_CATEGORIE':
        if (data?.store && typeof data.store === 'object') {
          this.scheduleShardWrite('config', {
            impostazioniMacroCategorie: data.store,
            impostazioniMacroCategorieUpdatedAt: data?.updatedAt || Date.now(),
          });
        }
        break;
      case 'UPDATE_RICHIESTE_MODIFICA_DOCUMENTI':
        if (Array.isArray(data?.richieste)) {
          this.scheduleShardWrite('config', {
            richiesteModificaDocumenti: data.richieste,
            richiesteModificaDocumentiUpdatedAt: data?.updatedAt || Date.now(),
          });
        }
        break;
      case 'UPDATE_LISTA_ANIMALI':
        if (Array.isArray(data?.lista)) {
          const ts = data?.updatedAt || Date.now();
          this.cloudState.listaAnimali = data.lista;
          this.cloudState.listaAnimaliUpdatedAt = ts;
          this.scheduleShardWrite('config', {
            listaAnimali: data.lista,
            listaAnimaliUpdatedAt: ts,
          });
          this.writeRadioLiveStateToCloud('general');
        }
        break;
      case 'UPDATE_CATEGORIE_DOTAZIONE_MEZZI':
        if (Array.isArray(data?.lista)) {
          const ts = data?.updatedAt || Date.now();
          this.cloudState.categorieDotazioneMezzi = data.lista;
          this.cloudState.categorieDotazioneMezziUpdatedAt = ts;
          this.scheduleShardWrite('config', {
            categorieDotazioneMezzi: data.lista,
            categorieDotazioneMezziUpdatedAt: ts,
          });
        }
        break;
      case 'UPDATE_NOTIFICHE_SERVIZI_PROGRAMMATI':
        if (Array.isArray(data?.notifiche)) {
          const ts = data?.updatedAt || Date.now();
          const merged = mergeNotificheServiziProgrammati(
            this.cloudState.notificheServiziProgrammati || loadNotificheServiziProgrammati(),
            data.notifiche
          );
          this.cloudState.notificheServiziProgrammati = merged;
          this.cloudState.notificheServiziProgrammatiUpdatedAt = ts;
          this.scheduleShardWrite('mission', {
            notificheServiziProgrammati: merged.slice(0, 60),
            notificheServiziProgrammatiUpdatedAt: ts,
          });
          this.writeRadioLiveStateToCloud('general');
        }
        break;
      case 'UPDATE_RUBRICA_NUMERI_UTILI':
        if (Array.isArray(data?.rubrica)) {
          this.scheduleShardWrite('config', {
            rubricaNumeriUtili: data.rubrica,
            rubricaNumeriUtiliUpdatedAt: data?.updatedAt || Date.now(),
          });
        }
        break;
      case 'UPDATE_PROMEMORIA_COMPLEANNI':
        if (data?.promemoriaCompleanniInviati && typeof data.promemoriaCompleanniInviati === 'object') {
          const merged = this.mergePromemoriaCompleanniMap(data.promemoriaCompleanniInviati);
          this.scheduleShardWrite(
            'config',
            { promemoriaCompleanniInviati: merged },
            { debounceMs: this.CONFIG_LOW_PRIORITY_DEBOUNCE_MS }
          );
        }
        break;
      case 'UPDATE_PROMEMORIA_TURNI':
        if (data?.promemoriaTurniInviati && typeof data.promemoriaTurniInviati === 'object') {
          const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_TURNI_LOG_V1', 'promemoriaTurniInviati', data.promemoriaTurniInviati, 21);
          this.scheduleShardWrite(
            'config',
            { promemoriaTurniInviati: merged },
            { debounceMs: this.CONFIG_LOW_PRIORITY_DEBOUNCE_MS }
          );
        }
        break;
      case 'UPDATE_PROMEMORIA_SCADENZE_FISCALI':
        if (data?.promemoriaScadenzeFiscaliInviate && typeof data.promemoriaScadenzeFiscaliInviate === 'object') {
          const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_FISCALI_LOG_V1', 'promemoriaScadenzeFiscaliInviate', data.promemoriaScadenzeFiscaliInviate, 120);
          this.scheduleShardWrite(
            'config',
            { promemoriaScadenzeFiscaliInviate: merged },
            { debounceMs: this.CONFIG_LOW_PRIORITY_DEBOUNCE_MS }
          );
        }
        break;
      case 'UPDATE_PROMEMORIA_SCADENZE_MEZZI':
        if (data?.promemoriaScadenzeMezziInviate && typeof data.promemoriaScadenzeMezziInviate === 'object') {
          const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_MEZZI_LOG_V1', 'promemoriaScadenzeMezziInviate', data.promemoriaScadenzeMezziInviate, 45);
          this.scheduleShardWrite(
            'config',
            { promemoriaScadenzeMezziInviate: merged },
            { debounceMs: this.CONFIG_LOW_PRIORITY_DEBOUNCE_MS }
          );
        }
        break;
      case 'UPDATE_PROMEMORIA_TURNI_SCOPERTI':
        if (data?.promemoriaTurniScopertiInviati && typeof data.promemoriaTurniScopertiInviati === 'object') {
          const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_TURNI_SCOPERTI_LOG_V1', 'promemoriaTurniScopertiInviati', data.promemoriaTurniScopertiInviati, 14);
          this.scheduleShardWrite(
            'config',
            { promemoriaTurniScopertiInviati: merged },
            { debounceMs: this.CONFIG_LOW_PRIORITY_DEBOUNCE_MS }
          );
        }
        break;
      case 'UPDATE_AUDIT_LOG':
        if (Array.isArray(data?.auditLog)) {
          const merged = mergeAuditLogEntries(getAuditLogEntries(), data.auditLog);
          const saved = salvaAuditLogEntries(merged);
          this.cloudState.auditLog = saved;
          this.emit('AUDIT_LOG_UPDATED', { auditLog: saved });
          if (this.firebaseSession.isAuthorized) {
            this.uploadPendingAuditLogEntries(saved).catch(() => {});
          }
        }
        break;
      case 'UPDATE_LIBRI_SOCIALI':
        this.scheduleShardWrite('config', {
          libriSocialiVerbali: Array.isArray(data?.verbali) ? data.verbali : this.cloudState.libriSocialiVerbali || [],
          libriSocialiDelibere: Array.isArray(data?.delibere) ? data.delibere : this.cloudState.libriSocialiDelibere || [],
          libriSocialiUpdatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
        });
        break;
      case 'UPDATE_RICHIESTE_REINTEGRO':
        if (Array.isArray(data?.richieste)) {
          this.scheduleShardWrite('config', {
            richiesteReintegroMagazzino: data.richieste.slice(0, 250),
            richiesteReintegroUpdatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
          });
        }
        break;
      case 'UPDATE_RIFORNIMENTI_MEZZI':
        if (Array.isArray(data?.rifornimenti)) {
          this.scheduleShardWrite('config', {
            rifornimentiMezzi: data.rifornimenti.slice(0, 180),
            rifornimentiUpdatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
          });
        }
        break;
      case 'UPDATE_METODI_PAGAMENTO_CARBURANTE':
        if (Array.isArray(data?.metodi)) {
          this.scheduleShardWrite('config', {
            metodiPagamentoCarburante: data.metodi.slice(0, 60),
            metodiPagamentoCarburanteUpdatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
          });
        }
        break;
      case 'UPDATE_GUASTI_MEZZI':
        if (Array.isArray(data?.guasti)) {
          this.scheduleShardWrite('config', {
            segnalazioniGuastiMezzi: data.guasti.slice(0, 80),
            segnalazioniGuastiUpdatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
          });
        }
        break;
      case 'UPDATE_DOCUMENTI_SOP':
        if (Array.isArray(data?.documenti)) {
          this.scheduleShardWrite('config', {
            documentiAssociativiSop: data.documenti.slice(0, 60),
            documentiSopUpdatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
          });
        }
        break;
      case 'UPDATE_ASSEMBLEE_SONDAGGI':
        this.scheduleShardWrite('config', {
          convocazioniAssemblee: Array.isArray(data?.convocazioni) ? data.convocazioni.slice(0, 50) : this.cloudState.convocazioniAssemblee || [],
          sondaggiRapidi: Array.isArray(data?.sondaggi) ? data.sondaggi.slice(0, 60) : this.cloudState.sondaggiRapidi || [],
          assembleeSondaggiUpdatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
        });
        break;
      case 'UPDATE_TELEFONI_SERVIZIO':
        if (Array.isArray(data?.telefoni)) {
          this.scheduleShardWrite('config', {
            telefoniServizio: normalizzaListaTelefoniServizio(data.telefoni).slice(0, 80),
            telefoniServizioUpdatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
          });
        }
        break;
      case 'UPDATE_LINK_RISORSE':
        if (Array.isArray(data?.linkRisorse)) {
          const cleanLinks = normalizzaListaLinkRisorse(data.linkRisorse).slice(0, 160);
          this.scheduleShardWrite('config', {
            linkRisorse: cleanLinks,
            linkRisorseUpdatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
          });
        }
        break;
    }
  }

  public send(type: string, data: any = {}) {
    if (isDemoModeActive()) {
      if (type !== 'PTT_AUDIO_CHUNK' && type !== 'PING') {
        this.applyLocalEventToShards(type, data);
      }
      return true;
    }
    const payload = JSON.stringify({ type, data });

    // Streaming audio HD in diretta stile Zello/BTtalk:
    // 1) WebSocket immediato (<50ms su Express/Cloud Run)
    // 2) 12-Slot Firestore Ring Buffer (radio_slots/slot_0..11) ogni 160ms (<200ms su 4G/5G/Wi-Fi e www.croceoro.org!)
    if (type === 'PTT_AUDIO_CHUNK') {
      let sentViaWs = false;
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(payload);
          sentViaWs = true;
        } catch {}
      }
      const pinVolForAudio = !this.firebaseSession.isAuthorized ? this.getActivePinVolunteerIdentity() : null;
      const needFirestoreRelay = Boolean(this.firebaseSession.isAuthorized || pinVolForAudio);
      const needHttpBurstRelay = !sentViaWs && !this.isServerlessStaticHost();
      if ((needFirestoreRelay || needHttpBurstRelay) && data?.payloadBase64) {
        const chunkEntry = {
          speakerId: String(data.speakerId || ''),
          speakerName: data.speakerName ? String(data.speakerName) : this.activeRadioTxMeta?.speakerName,
          role: data.role ? String(data.role) : this.localRadioClientMeta.role,
          channelId: String(data.channelId || 'general'),
          isEmergency: Boolean(data.isEmergency || data.channelId === 'emergency'),
          codec: String(data.codec || 'adpcm24'),
          payloadBase64: String(data.payloadBase64),
          sampleRate: Number(data.sampleRate) || 24000,
          seq: Number(data.seq) || 0,
        };
        this.pttCloudChunkBuffer.push(chunkEntry);
        if (this.radioTxRecordedChunks.length < 750) {
          this.radioTxRecordedChunks.push(chunkEntry);
        }
        if (this.pttCloudChunkBuffer.length >= 4) {
          // 4 frame x 40ms = 160ms esatti -> invio immediato su slot successivo del ring Firestore!
          if (this.pttCloudFlushTimer) {
            clearTimeout(this.pttCloudFlushTimer);
            this.pttCloudFlushTimer = null;
          }
          this.flushPttChunksToRadioRing(false);
        } else if (!this.pttCloudFlushTimer) {
          this.pttCloudFlushTimer = setTimeout(() => {
            this.pttCloudFlushTimer = null;
            this.flushPttChunksToRadioRing(false);
          }, 160);
        }
      }
      return sentViaWs || this.firestoreActive;
    }

    let sentWs = false;
    const isBrowserOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

    // 1. Persiste sullo shard Firestore corrispondente in tempo reale
    this.applyLocalEventToShards(type, data);

    // 2. Invio via WebSocket locale/Cloud Run se attivo e online
    if (isBrowserOnline && this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(payload);
        sentWs = true;
      } catch (err) {
        console.error('[Realtime] Errore invio WS:', err);
      }
    }

    // 3. Se offline o nessun trasporto attivo, accoda in modo persistente solo gli eventi realmente smaltibili
    if (
      !isBrowserOnline ||
      (!sentWs &&
        !this.firestoreActive &&
        !(this.isServerlessStaticHost() && !this.firebaseSession.isAuthorized && this.PIN_CHANNELED_NO_LEGACY_QUEUE_TYPES.has(type)))
    ) {
      this.enqueueOfflineEvent(type, data);
    }

    // 4. Invio HTTP ridondante verso Express solo quando siamo online su backend Node/Express (non su Vercel statico)
    if (isBrowserOnline && !this.isServerlessStaticHost()) {
      try {
        const targetBase = this.getApiBaseUrl();
        if (targetBase) {
          fetch(`${targetBase}/api/event`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
            cache: 'no-store',
            keepalive: payload.length < 55000,
          }).catch(() => {
            if (!sentWs && !this.firestoreActive) {
              this.enqueueOfflineEvent(type, data);
            }
          });
        }
      } catch {}
    }

    return sentWs || (isBrowserOnline && this.firestoreActive);
  }

  public syncSedi(sedi: any[]) {
    const ensuredSedi = Array.isArray(sedi) ? sedi.map((s: any) => ensureSedeRaspberryConfig(s)) : [];
    this.cloudState.sedi = ensuredSedi;
    this.scheduleShardWrite('config', { sedi: ensuredSedi });
    this.publishRaspberryBoardNow({ sedi: ensuredSedi });
    this.syncRaspberryDevicesSafe(ensuredSedi);
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/sedi`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sedi: ensuredSedi }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public syncRaspberryConfig(config: Record<string, any>) {
    const saved = saveRaspberryDisplayConfigLocal(config as any);
    this.cloudState.raspberryDisplayConfig = saved;
    this.scheduleShardWrite('config', { raspberryDisplayConfig: saved });
    this.publishRaspberryBoardNow({ config: saved });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/raspberry-config`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ config: saved }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
    this.emit('RASPBERRY_CONFIG_UPDATED', { config: saved });
  }

  public syncCartaIntestata(datiCartaIntestata: any) {
    this.scheduleShardWrite('config', { datiCartaIntestata });
  }

  public syncPublicAppUrl(url: string): string {
    const saved = saveConfiguredPublicUrlLocal(url);
    this.cloudState.publicAppUrl = saved;
    this.scheduleShardWrite('config', { publicAppUrl: saved });
    if (!this.isServerlessStaticHost()) {
      fetch(`${this.getApiBaseUrl()}/api/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'UPDATE_PUBLIC_APP_URL', data: { publicAppUrl: saved } }),
        cache: 'no-store',
      }).catch(() => {});
    }
    this.emit('PUBLIC_APP_URL_UPDATED', { publicAppUrl: saved });
    return saved;
  }

  public getPublicAppUrl(): string {
    const candidate = this.cloudState.publicAppUrl || getConfiguredPublicUrl() || '';
    return candidate && !isProtectedAiStudioHost(candidate) ? candidate : '';
  }

  private async applyCompletedPinResetProfiles(profiles: PinResetProfileRecord[]): Promise<number> {
    if (!this.firebaseSession.isAuthorized || !Array.isArray(profiles) || profiles.length === 0) return 0;
    const currentList = Array.isArray(this.cloudState.volontari) ? [...this.cloudState.volontari] : [];
    if (currentList.length === 0) return 0;

    let appliedCount = 0;
    const nextList = [...currentList];

    for (const prof of profiles) {
      const volId = String(prof?.volunteerId || '').trim();
      const nuovoPin = String(prof?.nuovoPin || '').trim();
      if (!volId || prof.status !== 'completed' || !/^\d{4}$/.test(nuovoPin) || nuovoPin === '4451') continue;
      if (this.pinResetProfilesReconciling.has(volId)) continue;
      this.pinResetProfilesReconciling.add(volId);

      try {
        const idx = nextList.findIndex((item: any) => item && item.id === volId);
        if (idx >= 0) {
          const oldToken = nextList[idx].resetToken || prof.tokenId || '';
          nextList[idx] = {
            ...nextList[idx],
            pin: nuovoPin,
            pinProvvisorio: false,
            richiedeResetPassword: false,
            resetToken: undefined,
            tentativiErrati: 0,
            bloccatoPerTentativi: false,
            dataBlocco: undefined,
          };
          appliedCount++;

          if (!this.isServerlessStaticHost()) {
            const baseUrl = this.getApiBaseUrl();
            fetch(`${baseUrl}/api/volontari/reset-pin`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: volId,
                token: oldToken,
                nuovoPin,
                fromCloudReconciliation: true,
              }),
              cache: 'no-store',
            }).catch(() => {});
          }

          await segnaProfiloResetApplicatoFirestore(volId, nuovoPin, nextList[idx].email).catch(() => {});
          if (oldToken && oldToken.startsWith('rst-') && oldToken.length >= 12) {
            await segnaTicketResetApplicatoFirestore(oldToken).catch(() => {});
          }
        }
      } finally {
        this.pinResetProfilesReconciling.delete(volId);
      }
    }

    if (appliedCount > 0) {
      const deletedIds = normalizeDeletedIds(this.cloudState.volontariEliminatiIds);
      this.cloudState.volontari = nextList;
      if (this.hasActiveCloudWriteChannel()) {
        this.syncVolontariList(nextList, deletedIds);
      }
      this.emit('VOLONTARI_UPDATED', {
        volontari: nextList,
        volontariEliminatiIds: deletedIds,
      });
    }

    return appliedCount;
  }

  private resolveVolunteerPinHashCandidates(volId: string, extra?: Array<string | undefined | null>): string[] {
    const ordered: string[] = [];
    const pushHash = (val?: string | null) => {
      const clean = String(val || '').trim().toLowerCase();
      if (/^[0-9a-f]{64}$/.test(clean) && !ordered.includes(clean)) {
        ordered.push(clean);
      }
    };
    // 1. Priorità massima: hash già verificato con successo dal server in questa sessione
    const cachedVerified = this.verifiedPinHashByVolId.get(volId);
    if (cachedVerified) pushHash(cachedVerified);

    // 2. Priorità al profilo aggiornato sincronizzato dal cloud / public_roster (evita blocchi se la sessione locale ha un vecchio PIN)
    const list = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
    const found = list.find((v: any) => v && v.id === volId);
    if (found) {
      if (typeof found.pinHash === 'string') pushHash(found.pinHash);
      if (typeof found.pin === 'string' && /^\d{4}$/.test(found.pin.trim())) {
        pushHash(buildPinResetHash(volId, found.pin.trim()));
      }
    }

    // 3. Eventuali hash passati esplicitamente dalla sessione attiva
    if (Array.isArray(extra)) {
      extra.forEach(pushHash);
    }

    // 4. Fallback da localStorage (sessione Centrale / Volontario e cache anagrafica volontari)
    if (typeof localStorage !== 'undefined') {
      for (const sessionKey of ['CROCE_ORO_UTENTE_CENTRALE', 'CROCE_ORO_VOLONTARIO_LOGGATO', 'CROCE_ORO_SESSIONE_TURNO']) {
        try {
          const raw = localStorage.getItem(sessionKey);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          const sessionVolId = sessionKey === 'CROCE_ORO_SESSIONE_TURNO'
            ? (parsed?.attivo === true ? String(parsed?.volontarioId || '').trim() : '')
            : String(parsed?.id || '').trim();
          if (parsed && typeof parsed === 'object' && sessionVolId === volId) {
            if (typeof parsed.pinHash === 'string') pushHash(parsed.pinHash);
            if (typeof parsed.pin === 'string' && /^\d{4}$/.test(parsed.pin.trim())) {
              pushHash(buildPinResetHash(volId, parsed.pin.trim()));
            }
          }
        } catch {}
      }
      for (const volDbKey of ['CROCE_ORO_VOLONTARI_DB', 'CROCE_ORO_VOLONTARI']) {
        try {
          const rawVols = localStorage.getItem(volDbKey);
          if (rawVols) {
            const parsedVols = JSON.parse(rawVols);
            if (Array.isArray(parsedVols)) {
              const localVol = parsedVols.find((v: any) => v && v.id === volId);
              if (localVol) {
                if (typeof localVol.pinHash === 'string') pushHash(localVol.pinHash);
                if (typeof localVol.pin === 'string' && /^\d{4}$/.test(localVol.pin.trim())) {
                  pushHash(buildPinResetHash(volId, localVol.pin.trim()));
                }
              }
            }
          }
        } catch {}
      }
    }
    return ordered;
  }

  private pushVolunteerPresenceToCloud(input: {
    volunteerId: string;
    loggato: boolean;
    lastHeartbeatMs?: number;
    volontarioNome?: string;
    mezzoScelto?: string;
    orarioInizio?: string;
    qualificaTurno?: string;
    loginAtMs?: number;
    logoutAtMs?: number;
    logoutReason?: string;
    appVersion?: string;
    force?: boolean;
  }) {
    const volId = String(input.volunteerId || '').trim();
    if (!volId || volId === 'vol-admin' || volId === 'admin-centrale-root') return;
    const now = Date.now();
    const prevAt = this.volunteerActivityLastPushAt.get(volId) || 0;
    const prevLogged = this.volunteerActivityLastLoggedState.get(volId);
    const nextMezzo = String(input.mezzoScelto || '');
    const prevMezzo = this.volunteerActivityLastMezzo.get(volId);
    const stateChanged = prevLogged !== input.loggato || (prevMezzo !== undefined && prevMezzo !== nextMezzo);
    // Invia immediatamente su login/logout/cambio mezzo; a stato invariato limita l'heartbeat a 1 ogni 2.5 minuti
    if (!input.force && !stateChanged && now - prevAt < 150_000) {
      return;
    }
    this.volunteerActivityLastPushAt.set(volId, now);
    this.volunteerActivityLastLoggedState.set(volId, input.loggato);
    this.volunteerActivityLastMezzo.set(volId, nextMezzo);

    const hashes = this.resolveVolunteerPinHashCandidates(volId);
    publishVolunteerActivityFirestore({
      volunteerId: volId,
      verifyingPinHashes: hashes,
      loggato: input.loggato,
      lastHeartbeatMs: input.lastHeartbeatMs || now,
      volontarioNome: input.volontarioNome,
      mezzoScelto: input.mezzoScelto,
      orarioInizio: input.orarioInizio,
      qualificaTurno: input.qualificaTurno,
      loginAtMs: input.loginAtMs,
      logoutAtMs: input.logoutAtMs,
      logoutReason: input.logoutReason,
      appVersion: input.appVersion,
    }).catch(() => {});
  }

  /**
   * Pubblica la firma digitale di un volontario sul canale sicuro /volunteer_activity/{volunteerId}
   * così raggiunge immediatamente la Centrale anche se lo smartphone non è autenticato con Google.
   */
  /**
   * Notifica immediatamente via Cloud Firestore (canale zero-PII volunteer_ops) il blocco di un profilo
   * dopo 3 tentativi PIN errati anche da smartphone volontari non autenticati Google, così Amministratore
   * e Presidente ricevono subito l'allarme e la modale di sblocco/reset.
   */
  public async notifyVolunteerAccountLocked(input: {
    volontarioId: string;
    volontarioNome: string;
    qualifica?: string;
    dataBlocco: string;
    bloccoUpdatedAt?: number;
    pinHash?: string;
  }): Promise<boolean> {
    const volId = String(input?.volontarioId || '').trim();
    if (!volId || volId === 'vol-admin' || volId === 'admin-centrale-root') return false;
    if (this.firebaseSession.isAuthorized) {
      // Terminale già autenticato su Firestore: aggiornaVolontari sincronizza direttamente sync_shards/volontari
      return true;
    }
    const res = await submitVolunteerOpFirestore({
      actionType: 'account_bloccato',
      volontarioId: volId,
      volontarioNome: input.volontarioNome || 'Volontario',
      payload: {
        volontarioId: volId,
        volontarioNome: input.volontarioNome || 'Volontario',
        qualifica: input.qualifica || 'Volontario',
        tentativiErrati: 3,
        dataBlocco: input.dataBlocco,
        bloccoUpdatedAt: input.bloccoUpdatedAt || Date.now(),
      },
      verifyingPinHashes: [input.pinHash],
    });
    return res.ok;
  }

  public async publishVolunteerSignature(input: {
    volunteerId: string;
    firmaBase64: string;
    volontarioNome?: string;
    qualificaTurno?: string;
    mezzoScelto?: string;
    orarioInizio?: string;
    loggato?: boolean;
    extraPinHashes?: Array<string | undefined | null>;
  }): Promise<boolean> {
    return this.syncVolunteerProfileSignature({
      volontarioId: input?.volunteerId || '',
      firmaBase64: input?.firmaBase64 || '',
      volontarioNome: input?.volontarioNome,
      qualificaTurno: input?.qualificaTurno,
      mezzoScelto: input?.mezzoScelto,
      orarioInizio: input?.orarioInizio,
      loggato: input?.loggato,
      extraPinHashes: input?.extraPinHashes,
    });
  }

  /**
   * Riconcilia su Centrale/Admin gli stati "Loggato" e le Firme Digitali inviati in tempo reale
   * dagli smartphone dei volontari tramite il canale /volunteer_activity/{volunteerId}.
   */
  private async applyVolunteerActivitiesFromCloud(records: VolunteerActivityRecord[]): Promise<number> {
    if (!this.firebaseSession.isAuthorized || !Array.isArray(records) || records.length === 0) return 0;
    const currentVols = Array.isArray(this.cloudState.volontari) ? [...this.cloudState.volontari] : [];
    if (currentVols.length === 0) {
      this.pendingVolunteerActivitiesQueue = records;
      return 0;
    }

    let sessionsChanged = false;
    let volsChanged = false;
    let signaturesApplied = 0;
    const sessionPatches: Record<string, any> = {};
    const nextVols = [...currentVols];
    const currentSessions = this.cloudState.loggedSessions && typeof this.cloudState.loggedSessions === 'object'
      ? this.cloudState.loggedSessions
      : {};

    for (const rec of records) {
      const volId = String(rec?.volunteerId || '').trim();
      if (!volId || volId === 'vol-admin' || volId === 'admin-centrale-root') continue;
      const idx = nextVols.findIndex((v: any) => v && v.id === volId);
      if (idx < 0) continue;

      const vol = nextVols[idx];
      const recTs = typeof rec.lastHeartbeatMs === 'number' && Number.isFinite(rec.lastHeartbeatMs)
        ? rec.lastHeartbeatMs
        : 0;
      const existingSess = currentSessions[volId];
      const existingSessTs = typeof existingSess?.updatedAt === 'number' ? existingSess.updatedAt : 0;
      const existingVolTs = typeof vol?.loggatoUpdatedAt === 'number' ? vol.loggatoUpdatedAt : 0;
      const latestKnownTs = Math.max(existingSessTs, existingVolTs);

      // 1. Aggiorna presenza Loggato / Offline se il segnale dello smartphone è più recente
      if (recTs > latestKnownTs) {
        const isLogged = Boolean(rec.loggato);
        const nomeFull = rec.volontarioNome || `${vol.nome || ''} ${vol.cognome || ''}`.trim();
        const recLoginAt =
          typeof rec.loginAtMs === 'number' && Number.isFinite(rec.loginAtMs) && rec.loginAtMs > 0
            ? rec.loginAtMs
            : existingSess?.loginAt || vol.ultimoLoginAt || (isLogged ? recTs : undefined);
        const recLogoutAt =
          typeof rec.logoutAtMs === 'number' && Number.isFinite(rec.logoutAtMs) && rec.logoutAtMs > 0
            ? rec.logoutAtMs
            : !isLogged
            ? recTs
            : existingSess?.logoutAt || vol.ultimoLogoutAt;
        const recLogoutReason =
          (typeof rec.logoutReason === 'string' && rec.logoutReason.trim() ? rec.logoutReason.trim() : '') ||
          (!isLogged ? existingSess?.logoutReason || vol.ultimoLogoutMotivo || 'Uscita manuale dall\'app' : existingSess?.logoutReason || vol.ultimoLogoutMotivo);
        const recAppVersion =
          (typeof rec.appVersion === 'string' && rec.appVersion.trim() ? rec.appVersion.trim() : '') ||
          existingSess?.appVersion ||
          vol.appVersion;

        sessionPatches[volId] = {
          loggato: isLogged,
          updatedAt: recTs,
          ...(recLoginAt ? { loginAt: recLoginAt } : {}),
          ...(recLogoutAt ? { logoutAt: recLogoutAt } : {}),
          ...(recLogoutReason ? { logoutReason: recLogoutReason } : {}),
          ...(recAppVersion ? { appVersion: recAppVersion } : {}),
          volontarioNome: nomeFull || undefined,
          mezzoScelto: isLogged ? (rec.mezzoScelto || existingSess?.mezzoScelto || '') : '',
          orarioInizio: rec.orarioInizio || existingSess?.orarioInizio || undefined,
        };
        sessionsChanged = true;

        if (
          Boolean(vol.loggato) !== isLogged ||
          existingVolTs < recTs ||
          (recAppVersion && vol.appVersion !== recAppVersion)
        ) {
          nextVols[idx] = {
            ...nextVols[idx],
            loggato: isLogged,
            loggatoUpdatedAt: recTs,
            ...(isLogged ? { ultimoAccesso: formatTimeItaly(new Date(recLoginAt || recTs)) } : {}),
            ...(recLoginAt ? { ultimoLoginAt: recLoginAt } : {}),
            ...(recLogoutAt ? { ultimoLogoutAt: recLogoutAt } : {}),
            ...(recLogoutReason ? { ultimoLogoutMotivo: recLogoutReason } : {}),
            ...(recAppVersion ? { appVersion: recAppVersion } : {}),
            ...(isLogged && rec.mezzoScelto ? { mezzoAttivo: rec.mezzoScelto } : {}),
          };
          volsChanged = true;
        }
      }

      // 2. Assorbe la Firma Digitale caricata dal volontario su smartphone senza Google Auth
      const hasPendingFirma =
        typeof rec.firmaBase64 === 'string' &&
        rec.firmaBase64.startsWith('data:image/') &&
        rec.firmaBase64.length >= 20 &&
        rec.firmaApplied !== true;

      if (hasPendingFirma && !this.volunteerActivitySignatureReconciling.has(volId)) {
        this.volunteerActivitySignatureReconciling.add(volId);
        try {
          const firmaTs = typeof rec.firmaUpdatedAtMs === 'number' && rec.firmaUpdatedAtMs > 0
            ? rec.firmaUpdatedAtMs
            : Date.now();
          nextVols[idx] = {
            ...nextVols[idx],
            firmaBase64: rec.firmaBase64,
            hasFirma: true,
            firmaUpdatedAtMs: firmaTs,
          };
          volsChanged = true;
          signaturesApplied++;
          segnaFirmaVolontarioApplicataFirestore(volId).catch(() => {});
        } finally {
          this.volunteerActivitySignatureReconciling.delete(volId);
        }
      }
      // 3. Riconcilia posizione GPS live inviata dallo smartphone volontario PIN-only
      if (
        typeof rec.gpsLat === 'number' &&
        Number.isFinite(rec.gpsLat) &&
        typeof rec.gpsLng === 'number' &&
        Number.isFinite(rec.gpsLng) &&
        typeof rec.gpsUpdatedAtMs === 'number' &&
        rec.gpsUpdatedAtMs > 0 &&
        Date.now() - rec.gpsUpdatedAtMs < 15 * 60 * 1000
      ) {
        const gpsData = {
          lat: rec.gpsLat,
          lng: rec.gpsLng,
          accuracy: typeof rec.gpsAccuracy === 'number' ? rec.gpsAccuracy : 0,
          speed: typeof rec.gpsSpeed === 'number' ? rec.gpsSpeed : 0,
          orario: rec.gpsOrario || formatTimeItaly(new Date(rec.gpsUpdatedAtMs)),
          mezzo: rec.mezzoScelto || vol.mezzoAttivo || '',
          volontarioId: volId,
          volontarioNome: rec.volontarioNome || `${vol.nome || ''} ${vol.cognome || ''}`.trim(),
          timestampMs: rec.gpsUpdatedAtMs,
        };
        const prevVolMap = this.cloudState.posizioniVolontariLive && typeof this.cloudState.posizioniVolontariLive === 'object'
          ? { ...this.cloudState.posizioniVolontariLive }
          : {};
        const prevVolTs = Number(prevVolMap[volId]?.timestampMs || 0);
        if (rec.gpsUpdatedAtMs >= prevVolTs) {
          prevVolMap[volId] = gpsData;
          this.cloudState.posizioniVolontariLive = prevVolMap;
          this.scheduleShardWrite('mission', { posizioniVolontariLive: prevVolMap });
          this.writeRadioLiveStateToCloud('general');
          this.emit('VOLONTARI_GPS_UPDATED', { posizioni: prevVolMap });
        }
        const prevGpsTs = Number(this.cloudState.gps?.timestampMs || 0);
        if (rec.gpsUpdatedAtMs > prevGpsTs) {
          this.cloudState.gps = gpsData;
          this.emit('GPS_UPDATED', gpsData);
        }
      }
    }

    if (sessionsChanged) {
      const mergedSessions = mergeLoggedSessionsSafe(this.cloudState.loggedSessions, sessionPatches);
      this.cloudState.loggedSessions = mergedSessions;
      this.scheduleShardWrite('mission', { loggedSessions: mergedSessions });
      this.emit('LOGGED_SESSIONS_UPDATED', {
        loggedSessions: mergedSessions,
        ...(volsChanged ? { volontari: nextVols } : {}),
      });
    }

    if (volsChanged) {
      const deletedIds = normalizeDeletedIds(this.cloudState.volontariEliminatiIds);
      this.cloudState.volontari = nextVols;
      this.scheduleShardWrite('volontari', { volontari: nextVols });
      this.pushVolontariToExpressIfNeeded(nextVols, deletedIds);
      this.emit('VOLONTARI_UPDATED', {
        volontari: nextVols,
        volontariEliminatiIds: deletedIds,
      });
      if (signaturesApplied > 0) {
        // Forza pubblicazione immediata della lista pubblica così il telefono vede subito hasFirma: true
        syncPublicVolunteerRosterFirestore(nextVols, deletedIds).catch(() => {});
      }
    }

    return signaturesApplied + (sessionsChanged ? 1 : 0);
  }

  /**
   * Verifica sia i ticket /pin_resets/{tokenId} sia i profili /pin_reset_profiles completati
   * da terminali o browser senza account Google: applica subito il nuovo PIN nell'archivio condiviso.
   */
  public async reconcileCompletedPinResets(): Promise<number> {
    if (!this.firebaseSession.isAuthorized) return 0;
    const now = Date.now();
    if (now - this.lastPinResetSweepAt < 5000) return 0;
    this.lastPinResetSweepAt = now;

    let appliedCount = 0;

    // 1. Profili completati via app in-app (ModalResetPassword su telefono senza Google Auth)
    try {
      const completedProfiles = await fetchCompletedPinResetProfilesFirestore();
      if (completedProfiles.length > 0) {
        appliedCount += await this.applyCompletedPinResetProfiles(completedProfiles);
      }
    } catch {
      // Ignora errori transitori
    }

    // 2. Ticket one-time completati via link email / allegato HTML
    const currentList = Array.isArray(this.cloudState.volontari) ? [...this.cloudState.volontari] : [];
    const pendingVols = currentList.filter(
      (v: any) => v && typeof v.resetToken === 'string' && v.resetToken.startsWith('rst-') && v.resetToken.length >= 12
    );
    if (pendingVols.length === 0) return appliedCount;

    let ticketAppliedCount = 0;
    const nextList = [...currentList];

    for (const vol of pendingVols) {
      const tokenId = String(vol.resetToken).trim();
      if (this.pinResetCheckInFlight.has(tokenId)) continue;
      this.pinResetCheckInFlight.add(tokenId);
      try {
        const res = await verificaTicketResetPinFirestore(tokenId);
        const ticket = res.ticket;
        if (
          res.found &&
          ticket &&
          ticket.status === 'completed' &&
          /^\d{4}$/.test(String(ticket.nuovoPin || '')) &&
          ticket.nuovoPin !== '4451'
        ) {
          const idx = nextList.findIndex(
            (item: any) => item && (item.id === vol.id || item.id === ticket.volunteerId)
          );
          if (idx >= 0) {
            nextList[idx] = {
              ...nextList[idx],
              pin: ticket.nuovoPin,
              pinProvvisorio: false,
              richiedeResetPassword: false,
              resetToken: undefined,
              tentativiErrati: 0,
              bloccatoPerTentativi: false,
              dataBlocco: undefined,
            };
            ticketAppliedCount++;

            if (!this.isServerlessStaticHost()) {
              const baseUrl = this.getApiBaseUrl();
              fetch(`${baseUrl}/api/volontari/reset-pin`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  id: nextList[idx].id,
                  token: tokenId,
                  nuovoPin: ticket.nuovoPin,
                  fromCloudReconciliation: true,
                }),
                cache: 'no-store',
              }).catch(() => {});
            }

            await segnaTicketResetApplicatoFirestore(tokenId).catch(() => {});
            await segnaProfiloResetApplicatoFirestore(nextList[idx].id, ticket.nuovoPin, nextList[idx].email).catch(() => {});
          }
        }
      } catch {
        // Ignora errori transitori sul singolo ticket
      } finally {
        this.pinResetCheckInFlight.delete(tokenId);
      }
    }

    if (ticketAppliedCount > 0) {
      const deletedIds = normalizeDeletedIds(this.cloudState.volontariEliminatiIds);
      this.cloudState.volontari = nextList;
      if (this.hasActiveCloudWriteChannel()) {
        this.syncVolontariList(nextList, deletedIds);
      }
      this.emit('VOLONTARI_UPDATED', {
        volontari: nextList,
        volontariEliminatiIds: deletedIds,
      });
    }

    return appliedCount + ticketAppliedCount;
  }

  // --- METODI SPECIFICI PER SINCRONIZZAZIONE VOLONTARI & PIN ---
  public getVolontariEliminatiIds(): string[] {
    return normalizeDeletedIds(this.cloudState.volontariEliminatiIds);
  }

  public async fetchVolontari(): Promise<any[]> {
    if (Array.isArray(this.cloudState.volontari) && this.cloudState.volontari.length > 0) {
      return this.cloudState.volontari;
    }
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/volontari`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.volontariEliminatiIds)) {
            this.cloudState.volontariEliminatiIds = normalizeDeletedIds([
              ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
              ...json.volontariEliminatiIds,
            ]);
          }
          if (json.volontari && Array.isArray(json.volontari) && json.volontari.length > 0) {
            return json.volontari;
          }
        }
      } catch (err) {
        console.error('[Realtime] Errore fetchVolontari:', err);
      }
    }
    // Fallback immediato sul roster pubblico zero-PII di Firestore (fondamentale su Vercel / iPhone appena scaricati)
    try {
      const rosterRes = await readPublicVolunteerRosterFromServer();
      if (rosterRes.exists && rosterRes.data) {
        this.applyPublicRosterSnapshot(rosterRes.data);
        if (Array.isArray(this.cloudState.volontari) && this.cloudState.volontari.length > 0) {
          return this.cloudState.volontari;
        }
      }
    } catch {}
    return [];
  }

  public async fetchSyncState(): Promise<any | null> {
    if (Object.keys(this.cloudState).length > 0 && this.firestoreActive) {
      return { ...this.cloudState };
    }
    try {
      const baseUrl = this.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/sync`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        return json.state || null;
      }
    } catch (err) {
      console.error('[Realtime] Errore fetchSyncState:', err);
    }
    return null;
  }

  // --- SINCRONIZZAZIONE CALENDARIO TURNI IN TEMPO REALE MULTI-CLIENT & WEB LINK ---
  public async fetchTurni(): Promise<any[]> {
    if (Array.isArray(this.cloudState.turni) && this.cloudState.turni.length > 0) {
      return this.cloudState.turni;
    }
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/turni`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json.turni && Array.isArray(json.turni)) {
            return json.turni;
          }
        }
      } catch (err) {
        console.error('[Realtime] Errore fetchTurni:', err);
      }
    }
    try {
      const boardRes = await readPublicBoardFromServer();
      if (boardRes.exists && boardRes.data && Array.isArray(boardRes.data.turni)) {
        this.applyPublicBoardSnapshot(boardRes.data);
        return this.cloudState.turni || [];
      }
    } catch {}
    return [];
  }

  public syncTurni(turni: any[]) {
    this.send('UPDATE_TURNI', { turni });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/turni`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ turni }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public async submitCandidaturaTurno(
    turno: { id: string; sedeNome?: string; data?: string; orarioInizio?: string; orarioFine?: string },
    candidatura: {
      id: string;
      volontarioId: string;
      volontarioNome: string;
      qualificaVolontario?: string;
      ruoloRichiesto: string;
      stato: string;
      dataRichiesta: string;
      note?: string;
    }
  ): Promise<{ firestoreOk: boolean }> {
    this.send('SUBMIT_CANDIDATURA_TURNO', {
      turnoId: turno.id,
      candidatura,
      data: turno.data || '',
      sede: turno.sedeNome || 'Sede Operativa',
      fascia: turno.orarioInizio && turno.orarioFine ? `${turno.orarioInizio}-${turno.orarioFine}` : '',
    });

    const res = await salvaCandidaturaTurnoFirestore({
      signupId: candidatura.id,
      turnoId: turno.id,
      sedeNome: turno.sedeNome || 'Sede Operativa',
      turnoData: turno.data || '2026-01-01',
      turnoOrario:
        turno.orarioInizio && turno.orarioFine
          ? `${turno.orarioInizio}-${turno.orarioFine}`
          : '08:00-14:00',
      volontarioId: candidatura.volontarioId,
      volontarioNome: candidatura.volontarioNome,
      qualificaVolontario: candidatura.qualificaVolontario || 'Volontario',
      ruoloRichiesto: candidatura.ruoloRichiesto,
      note: candidatura.note || '',
      dataRichiesta: candidatura.dataRichiesta,
    });

    return { firestoreOk: res.ok };
  }

  private async applyPendingShiftSignups(signups: ShiftSignupRecord[]): Promise<number> {
    if (!this.firebaseSession.isAuthorized || !Array.isArray(signups) || signups.length === 0) return 0;

    if (!this.shardLoadedFromCloud['turni']) {
      this.pendingShiftSignupsQueue = signups;
      return 0;
    }

    const currentTurni = Array.isArray(this.cloudState.turni) ? [...this.cloudState.turni] : [];
    let updated = [...currentTurni];
    let appliedCount = 0;

    for (const s of signups) {
      const signupId = String(s?.signupId || '').trim();
      const turnoId = String(s?.turnoId || '').trim();
      if (!signupId || !turnoId || s.status !== 'pending') continue;
      if (this.shiftSignupsReconciling.has(signupId)) continue;
      this.shiftSignupsReconciling.add(signupId);

      try {
        const candObj = {
          id: signupId,
          volontarioId: s.volontarioId,
          volontarioNome: s.volontarioNome,
          qualificaVolontario: s.qualificaVolontario || 'Volontario',
          ruoloRichiesto: s.ruoloRichiesto,
          stato: 'In Attesa' as const,
          dataRichiesta: s.dataRichiesta,
          ...(s.note ? { note: s.note } : {}),
        };

        let matched = false;
        updated = updated.map((t: any) => {
          if (t && t.id === turnoId) {
            matched = true;
            const esistenti = Array.isArray(t.richiesteIscrizione) ? t.richiesteIscrizione : [];
            if (esistenti.some((r: any) => r?.id === signupId)) return t;
            appliedCount++;
            return {
              ...t,
              richiesteIscrizione: [...esistenti, candObj],
            };
          }
          return t;
        });

        await segnaCandidaturaTurnoApplicataFirestore(signupId).catch(() => {});

        if (matched) {
          this.emit('NOTIFICA_DISPONIBILITA_TURNO', {
            tipo: 'disponibilita_turno',
            turnoId,
            volontarioNome: s.volontarioNome,
            ruolo: s.ruoloRichiesto,
            data: s.turnoData,
            fascia: s.turnoOrario,
            sede: s.sedeNome,
            timestamp: Date.now(),
          });
        }
      } finally {
        this.shiftSignupsReconciling.delete(signupId);
      }
    }

    if (appliedCount > 0) {
      const turniNorm = normalizzaTurniSedi(updated);
      this.scheduleShardWrite('turni', { turni: turniNorm });
      this.emit('TURNI_UPDATED', { turni: turniNorm });
      if (!this.isServerlessStaticHost()) {
        try {
          const baseUrl = this.getApiBaseUrl();
          fetch(`${baseUrl}/api/turni`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ turni: turniNorm }),
            cache: 'no-store',
          }).catch(() => {});
        } catch {}
      }
    }

    return appliedCount;
  }

  public createVolontario(volontario: any) {
    this.send('CREATE_VOLONTARIO', volontario);
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/volontari`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(volontario),
          cache: 'no-store',
        }).catch((err) => console.error('[Realtime] Errore POST volontario:', err));
      } catch {}
    }
  }

  public updateVolontario(volontario: any) {
    this.send('UPDATE_VOLONTARIO', volontario);
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/volontari/${volontario.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(volontario),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public syncVolontariList(volontari: any[], volontariEliminatiIds?: string[]) {
    const deletedIds = normalizeDeletedIds(volontariEliminatiIds);
    this.send('UPDATE_VOLONTARI_LIST', { volontari, volontariEliminatiIds: deletedIds });
    this.lastExpressVolontariSig = `${this.computeVolontariSig(volontari)}#${deletedIds.join(',')}`;
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/volontari`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ volontari, volontariEliminatiIds: deletedIds }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public deleteVolontario(id: string, remainingVolontari?: any[], volontariEliminatiIds?: string[]) {
    const deletedIds = normalizeDeletedIds([
      ...(Array.isArray(this.cloudState.volontariEliminatiIds) ? this.cloudState.volontariEliminatiIds : []),
      ...(volontariEliminatiIds || []),
      id,
    ]);
    const deletedSet = new Set(deletedIds);
    const filteredRemaining = Array.isArray(remainingVolontari)
      ? remainingVolontari.filter((v: any) => !v?.id || !deletedSet.has(String(v.id).trim()))
      : (Array.isArray(this.cloudState.volontari)
          ? this.cloudState.volontari.filter((v: any) => !v?.id || !deletedSet.has(String(v.id).trim()))
          : []);
    this.lastExpressVolontariSig = `${this.computeVolontariSig(filteredRemaining)}#${deletedIds.join(',')}`;
    this.send('DELETE_VOLONTARIO', { id, volontari: filteredRemaining, volontariEliminatiIds: deletedIds });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/volontari/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  // Metodi operativi missioni e radio
  public dispatchMission(
    mission: any,
    isManual: boolean = false,
    archiveItem?: any,
    options?: { skipWebPush?: boolean }
  ) {
    const payload = isManual && mission ? { ...mission, _manualDispatch: true } : mission;
    const isAutonomous = Boolean(mission?.autonomoVolontario);
    if (isAutonomous) {
      this.savePendingAutonomousMission(mission, archiveItem);
    }

    if (!options?.skipWebPush && mission) {
      const codice = String(mission.codice || '').trim();
      const indirizzo = String(mission.luogo || mission.indirizzo || 'Destinazione da scheda').trim();
      const mezzo = String(mission.mezzo || mission.mezzoAssegnato || '').trim();

      if (isAutonomous) {
        // Servizio autonomo: notifica Push ESCLUSIVAMENTE ai profili reali di Centrale Operativa / Admin / Presidente
        // (escludendo i volontari estranei e chi ha solo deleghe ad altri database come "Mezzi").
        const vols = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
        const centraleVolIds = new Set<string>(['vol-admin', 'admin-centrale-root']);
        const excludeVolIds = new Set<string>();
        for (const v of vols) {
          if (!v?.id) continue;
          const vid = String(v.id).trim();
          if (hasProfiloCentraleOperativa(v) && v.approvato !== false && !v.bloccatoPerTentativi) {
            centraleVolIds.add(vid);
          } else {
            excludeVolIds.add(vid);
          }
        }
        const creatorId = String(mission.creatoDaVolontarioId || '').trim();
        if (creatorId) {
          centraleVolIds.delete(creatorId);
          excludeVolIds.add(creatorId);
        }
        const creatorNome = String(mission.creatoDaVolontarioNome || 'Volontario').trim();
        this.sendOperationalWebPush({
          tipo: 'mission_autonomous',
          title: `🚑 SERVIZIO AUTONOMO ${codice || ''}`.trim(),
          body: `${creatorNome}${mezzo ? ` [${mezzo}]` : ''} — ${indirizzo}`.slice(0, 220),
          urgenza: String(mission.codiceGravita || mission.urgenza || 'VERDE').toUpperCase().includes('ROSS') ? 'ROSSO' : 'GIALLO',
          soundType: 'cicalino',
          codice,
          source: `Servizio Autonomo (${creatorNome})`,
          targetRoles: ['admin', 'centrale'],
          targetVolontariIds: Array.from(centraleVolIds),
          excludeVolontariIds: Array.from(excludeVolIds),
          includeAdminRoles: true,
          useServerSubscriptions: true,
        }).catch(() => {});
      } else if (this.firebaseSession.isAuthorized) {
        // Missione normale inviata dalla Centrale: indirizza solo ai destinatari selezionati (o all'equipaggio del mezzo).
        const targetIdsSet = new Set<string>();
        const exclVolId = String(mission.volontarioAssegnatoEsclusivoId || '').trim();
        if (exclVolId) {
          targetIdsSet.add(exclVolId);
        } else {
          if (Array.isArray(mission.destinatariVolontariIds)) {
            mission.destinatariVolontariIds.forEach((id: any) => {
              const s = String(id || '').trim();
              if (s) targetIdsSet.add(s);
            });
          }
          if (Array.isArray(mission.telefoniServizioDestinatariIds)) {
            mission.telefoniServizioDestinatariIds.forEach((id: any) => {
              const s = String(id || '').trim();
              if (s) targetIdsSet.add(s);
            });
          }
          if (targetIdsSet.size === 0 && mezzo) {
            const normMezzo = (raw?: string) => String(raw || '').split(/\s*[-–(]/)[0].trim().toLowerCase();
            const targetMezzoNorm = normMezzo(mezzo);
            const vols = Array.isArray(this.cloudState.volontari) ? this.cloudState.volontari : [];
            if (targetMezzoNorm) {
              for (const v of vols) {
                if (v?.id && v.inTurno && normMezzo(v.mezzoAttivo) === targetMezzoNorm) {
                  targetIdsSet.add(String(v.id).trim());
                }
              }
            }
          }
        }
        const targetIds = Array.from(targetIdsSet);
        this.sendOperationalWebPush({
          tipo: 'mission_dispatch',
          title: `🚨 NUOVA MISSIONE ${codice || ''}`.trim(),
          body: `${mezzo ? `[${mezzo}] ` : ''}${indirizzo}`.slice(0, 220),
          urgenza: String(mission.codiceGravita || mission.urgenza || 'ROSSO').toUpperCase().includes('VERD') ? 'VERDE' : 'ROSSO',
          soundType: 'telefono',
          codice,
          source: 'Centrale Operativa',
          ...(targetIds.length > 0 ? { targetVolontariIds: targetIds, useServerSubscriptions: true } : {}),
        }).catch(() => {});
      }
    }

    if (!this.firebaseSession.isAuthorized && mission) {
      this.submitVolunteerOp('mission_autonomous', {
        mission: payload,
        ...(archiveItem ? { archiveItem } : {}),
      }).catch(() => {});
    }
    return this.send('DISPATCH_MISSION', payload);
  }

  public confirmMissionRead(codice?: string) {
    if (!this.firebaseSession.isAuthorized) {
      this.submitVolunteerOp('mission_ack', { codice: codice || '' }).catch(() => {});
    }
    return this.send('CONFIRM_MISSION_READ', { codice });
  }

  public triggerRing(source: string, soundType: 'telefono' | 'sirena' | 'chiamata' = 'telefono') {
    if (this.firebaseSession.isAuthorized) {
      this.sendOperationalWebPush({
        tipo: 'mission_ring',
        title: '🚨 SQUILLO CENTRALE OPERATIVA',
        body: `${source || 'Centrale Operativa'} richiede conferma immediata sul terminale di bordo.`,
        urgenza: 'ROSSO',
        soundType,
        source: source || 'Centrale Operativa',
      }).catch(() => {});
    }
    return this.send('TRIGGER_RING', { source, soundType });
  }

  public stopRing() {
    return this.send('STOP_RING', {});
  }

  public updateOperativeTimes(times: any, label: string, timeStr: string, isRientro: boolean, codice?: string) {
    if (!this.firebaseSession.isAuthorized) {
      this.submitVolunteerOp('mission_times', { times, label, timeStr, isRientro, codice }).catch(() => {});
    }
    return this.send('UPDATE_OPERATIVE_TIMES', { times, label, timeStr, isRientro, codice });
  }

  public updateKm(
    kmInizio?: string,
    kmFine?: string,
    messaggio?: string,
    campiCompilatiDa?: Record<string, { byId?: string; byNome: string; at: string }>
  ) {
    if (!this.firebaseSession.isAuthorized) {
      this.submitVolunteerOp('mission_km', { kmInizio, kmFine, messaggio, campiCompilatiDa }).catch(() => {});
    }
    return this.send('UPDATE_KM', { kmInizio, kmFine, messaggio, campiCompilatiDa });
  }

  public updateMissionDraftData(patch: {
    codice?: string;
    manovreEffettuatePatologie?: string;
    noteNonVet?: string;
    campiCompilatiDa?: Record<string, { byId?: string; byNome: string; at: string }>;
    convalidaCapoServizio?: {
      convalidato: boolean;
      capoServizioId?: string;
      capoServizioNome: string;
      convalidatoAlle: string;
      firmaCapoServizio?: string;
    };
    presaVisioneCentraleAutonomo?: {
      confermato: boolean;
      operatoreNome: string;
      operatoreId?: string;
      confermatoAlle: string;
    };
    capoServizioId?: string;
    capoServizioNome?: string;
    messaggioNotifica?: string;
  }) {
    if (!this.firebaseSession.isAuthorized) {
      this.submitVolunteerOp('mission_draft', patch).catch(() => {});
    }
    return this.send('UPDATE_MISSION_DRAFT_DATA', patch);
  }

  public sendRadioMessage(
    mittente: 'CENTRALE' | 'BORDO MEZZO',
    testo: string,
    extra?: {
      audioDataUrl?: string;
      audioDurationSec?: number;
      audioMimeType?: string;
      mittenteNome?: string;
      clientMsgId?: string;
      groupId?: string;
      groupName?: string;
    }
  ) {
    return this.send('SEND_RADIO_MESSAGE', {
      mittente,
      testo,
      senderEndpoint: this.getSavedPushEndpoint(),
      ...(extra || {}),
    });
  }

  public toggleRadioPttLive(enabled: boolean, role: 'admin' | 'volontario', operatorName: string) {
    if (enabled) this.syncRadioAudioRingSubscription(true);
    return this.send('TOGGLE_RADIO_PTT_LIVE', {
      enabled,
      role,
      operatorName,
      volontarioId: this.localRadioClientMeta.volontarioId || undefined,
      senderEndpoint: this.getSavedPushEndpoint(),
    });
  }

  public createRadioGroup(
    name: string,
    memberIds: string[],
    operatorName: string,
    role: 'admin' | 'volontario'
  ) {
    const id = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    return this.send('CREATE_RADIO_GROUP', {
      id,
      name,
      memberIds,
      operatorName,
      role,
      enabled: false,
    });
  }

  public updateRadioGroupMembers(
    groupId: string,
    memberIds: string[],
    operatorName: string,
    role: 'admin' | 'volontario',
    name?: string
  ) {
    return this.send('UPDATE_RADIO_GROUP_MEMBERS', {
      groupId,
      memberIds,
      operatorName,
      role,
      ...(name ? { name } : {}),
    });
  }

  public toggleRadioGroupLive(
    groupId: string,
    enabled: boolean,
    operatorName: string,
    role: 'admin' | 'volontario',
    groupSnapshot?: { id: string; name: string; memberIds: string[]; enabled?: boolean }
  ) {
    if (enabled) this.syncRadioAudioRingSubscription(true);
    return this.send('TOGGLE_RADIO_GROUP_LIVE', {
      groupId,
      enabled,
      operatorName,
      role,
      volontarioId: this.localRadioClientMeta.volontarioId || undefined,
      senderEndpoint: this.getSavedPushEndpoint(),
      ...(groupSnapshot ? { groupSnapshot } : {}),
    });
  }

  public deleteRadioGroup(groupId: string, role: 'admin' | 'volontario') {
    return this.send('DELETE_RADIO_GROUP', {
      groupId,
      role,
    });
  }

  public triggerRadioEmergency(
    active: boolean,
    operatorName: string,
    role: 'admin' | 'volontario',
    message?: string
  ) {
    if (active) this.syncRadioAudioRingSubscription(true);
    return this.send('TRIGGER_RADIO_EMERGENCY', {
      active,
      operatorName,
      role,
      message,
      volontarioId: this.localRadioClientMeta.volontarioId || undefined,
      senderEndpoint: this.getSavedPushEndpoint(),
    });
  }

  public updateRadioClientIdentity(meta: {
    volontarioId?: string;
    role?: 'admin' | 'volontario';
    activeChannelId?: string;
  }) {
    if (meta.volontarioId !== undefined) this.localRadioClientMeta.volontarioId = meta.volontarioId;
    if (meta.role !== undefined) this.localRadioClientMeta.role = meta.role;
    if (meta.activeChannelId !== undefined) this.localRadioClientMeta.activeChannelId = meta.activeChannelId;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ type: 'PTT_CLIENT_CAPS', data: { ...this.localRadioClientMeta } }));
      } catch {}
    }
  }

  private async reportOpusCapability() {
    let opus = false;
    try {
      const Enc = typeof window !== 'undefined' ? (window as any).AudioEncoder : null;
      const Dec = typeof window !== 'undefined' ? (window as any).AudioDecoder : null;
      if (typeof Enc === 'function' && typeof Dec === 'function') {
        const [encSup, decSup] = await Promise.all([
          Enc.isConfigSupported({ codec: 'opus', sampleRate: 48000, numberOfChannels: 1, bitrate: 48000 }),
          Dec.isConfigSupported({ codec: 'opus', sampleRate: 48000, numberOfChannels: 1 }),
        ]);
        opus = Boolean(encSup?.supported && decSup?.supported);
      }
    } catch {
      opus = false;
    }
    this.localRadioClientMeta.opus = opus;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ type: 'PTT_CLIENT_CAPS', data: { ...this.localRadioClientMeta } }));
      } catch {}
    }
  }

  public startPtt(
    speakerId: string,
    speakerName: string,
    role: 'admin' | 'volontario',
    options?: {
      channelId?: string;
      volontarioId?: string;
      isEmergency?: boolean;
      groupSnapshot?: { id: string; name: string; memberIds: string[]; enabled?: boolean };
    }
  ) {
    this.syncRadioAudioRingSubscription(true);
    return this.send('PTT_START', {
      speakerId,
      speakerName,
      role,
      channelId: options?.channelId || 'general',
      volontarioId: options?.volontarioId || this.localRadioClientMeta.volontarioId,
      isEmergency: Boolean(options?.isEmergency),
      senderEndpoint: this.getSavedPushEndpoint(),
      ...(options?.groupSnapshot ? { groupSnapshot: options.groupSnapshot } : {}),
    });
  }

  public sendPttAudioChunk(
    speakerId: string,
    payloadBase64: string,
    sampleRate: number = 24000,
    seq: number = 0,
    codec: 'opus' | 'adpcm24' | 'pcm16' = 'adpcm24',
    channelId: string = 'general'
  ) {
    return this.send('PTT_AUDIO_CHUNK', {
      speakerId,
      codec,
      payloadBase64,
      sampleRate,
      seq,
      channelId,
    });
  }

  public stopPtt(speakerId: string, channelId?: string) {
    return this.send('PTT_STOP', {
      speakerId,
      channelId,
    });
  }

  public updateGps(position: any, forceImmediate: boolean = false) {
    const lat = Number(position?.lat);
    const lng = Number(position?.lng);
    const now = Date.now();
    if (!forceImmediate && Number.isFinite(lat) && Number.isFinite(lng) && this.lastGpsSentCoords) {
      const moved =
        Math.abs(lat - this.lastGpsSentCoords.lat) > 0.00015 ||
        Math.abs(lng - this.lastGpsSentCoords.lng) > 0.00015;
      if (!moved && now - this.lastGpsSentAt < 30000) {
        return false;
      }
    }
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      this.lastGpsSentCoords = { lat, lng };
      this.lastGpsSentAt = now;

      // Smartphone volontario PIN-only: pubblica posizione GPS live in /volunteer_activity/{volunteerId}
      // (esclude esplicitamente i Telefoni di Servizio che usano /service_phones/{phoneId})
      if (!this.firebaseSession.isAuthorized && (forceImmediate || now - this.lastVolunteerCloudGpsAt >= 8000)) {
        const vol = this.getActivePinVolunteerIdentity();
        if (vol && !isTelefonoServizioId(vol.id)) {
          this.lastVolunteerCloudGpsAt = now;
          publishVolunteerActivityFirestore({
            volunteerId: vol.id,
            verifyingPinHashes: vol.pinHashes,
            loggato: true,
            lastHeartbeatMs: now,
            volontarioNome: vol.nome,
            mezzoScelto: String(position?.mezzo || vol.mezzo || ''),
            orarioInizio: vol.orarioInizio,
            qualificaTurno: vol.qualifica,
            gpsLat: lat,
            gpsLng: lng,
            gpsAccuracy: typeof position?.accuracy === 'number' ? position.accuracy : 0,
            gpsSpeed: typeof position?.speed === 'number' ? position.speed : 0,
            gpsUpdatedAtMs: now,
            gpsOrario: String(position?.orario || formatTimeItaly()),
          }).catch(() => {});
        }
      }
    }
    return this.send('UPDATE_GPS', position);
  }

  public updateServicePhoneGps(
    payload: {
      telefonoId: string;
      telefonoNome: string;
      sedeNome?: string;
      mezzoSigla?: string;
      lat: number;
      lng: number;
      accuratezza?: number;
      velocita?: number;
      orario?: string;
      online?: boolean;
    },
    forceImmediate = false
  ) {
    if (!payload || !isTelefonoServizioId(payload.telefonoId)) return false;
    const lat = Number(payload.lat);
    const lng = Number(payload.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
    const now = Date.now();
    const moved =
      !this.lastServicePhoneGpsCoords ||
      Math.abs(lat - this.lastServicePhoneGpsCoords.lat) > 0.00015 ||
      Math.abs(lng - this.lastServicePhoneGpsCoords.lng) > 0.00015;
    // Se il mezzo si sta muovendo aggiorna ogni 6s; se è fermo in sede riduce a 1 ping ogni 75s per risparmiare letture/scritture Firestore
    const minIntervalMs = moved ? 6000 : 75_000;
    if (!forceImmediate && now - this.lastServicePhoneGpsSentAt < minIntervalMs) {
      return false;
    }
    this.lastServicePhoneGpsSentAt = now;
    this.lastServicePhoneGpsCoords = { lat, lng };

    const orario = payload.orario || formatTimeItaly();
    publishServicePhoneGpsFirestore({
      phoneId: payload.telefonoId,
      online: payload.online !== false,
      gpsLat: lat,
      gpsLng: lng,
      gpsAccuracy: typeof payload.accuratezza === 'number' ? payload.accuratezza : 0,
      gpsSpeed: typeof payload.velocita === 'number' ? payload.velocita : 0,
      gpsOrario: orario,
    }).catch(() => {});

    return this.send('UPDATE_SERVICE_PHONE_GPS', {
      telefonoId: payload.telefonoId,
      telefonoNome: payload.telefonoNome,
      sedeNome: payload.sedeNome || '',
      mezzoSigla: payload.mezzoSigla || '',
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      accuratezza: typeof payload.accuratezza === 'number' ? Math.round(payload.accuratezza) : 0,
      velocita: typeof payload.velocita === 'number' ? Math.round(payload.velocita * 10) / 10 : 0,
      orario,
      updatedAtMs: now,
      online: payload.online !== false,
    });
  }

  public updateShift(shift: any) {
    return this.send('UPDATE_SHIFT', shift);
  }

  public sendSessionHeartbeat(payload: {
    volontarioId: string;
    volontarioNome?: string;
    qualificaTurno?: string;
    mezzoScelto?: string;
    orarioInizio?: string;
    loggato?: boolean;
    updatedAt?: number;
    loginAt?: number;
    logoutAt?: number;
    logoutReason?: string;
    appVersion?: string;
  }) {
    if (!payload?.volontarioId) return false;
    return this.send('SESSION_HEARTBEAT', {
      ...payload,
      loggato: payload.loggato !== false,
      updatedAt: payload.updatedAt || Date.now(),
    });
  }

  public alertCentraleAttesaDestinazione(codice?: string, mezzo?: string) {
    return this.send('ATTESA_DESTINAZIONE_ARRIVO_SUL_POSTO', { codice, mezzo });
  }

  public updateDestinationAndReturnCode(
    destinazione: string,
    codiceRientro: string,
    codiceMissione?: string,
    datiProprietarioCentrale?: any,
    isStrutturaVeterinaria?: boolean,
    decisioneCentraleNonVet?: 'rientro_sede' | 'nuovo_obiettivo' | null
  ) {
    return this.send('UPDATE_DESTINATION_RETURN_CODE', {
      destinazione,
      codiceRientro,
      codiceMissione,
      datiProprietarioCentrale,
      isStrutturaVeterinaria,
      decisioneCentraleNonVet,
    });
  }

  public updateDecisioneNonVet(decisione: 'rientro_sede' | 'nuovo_obiettivo', codice?: string) {
    return this.send('UPDATE_DECISIONE_NON_VET', { decisione, codice });
  }

  public updateMissionObiettivo(indirizzo: string, codiceMissione?: string, isStrutturaVeterinariaPartenza?: boolean) {
    return this.send('UPDATE_MISSION_OBIETTIVO', { indirizzo, codiceMissione, isStrutturaVeterinariaPartenza });
  }

  public updateProtezioneCivileInfo(numeroSegreteriaSoupRt?: string, allertaMeteo?: string, codice?: string) {
    return this.send('UPDATE_PROTEZIONE_CIVILE_INFO', { numeroSegreteriaSoupRt, allertaMeteo, codice });
  }

  public updateProprietarioCentrale(datiProprietarioCentrale: any, codice?: string) {
    return this.send('UPDATE_PROPRIETARIO_CENTRALE', { datiProprietarioCentrale, codice });
  }

  public updateMicrochipInfo(codice: string, microchip: string, noMicrochip: boolean, tipo?: string, tipoAltro?: string) {
    return this.send('UPDATE_MICROCHIP_INFO', { codice, microchip, noMicrochip, tipo, tipoAltro });
  }

  public updateDatiDestinazione(
    dati: any,
    codice?: string,
    campiCompilatiDa?: Record<string, { byId?: string; byNome: string; at: string }>
  ) {
    return this.send('UPDATE_DATI_DESTINAZIONE', { dati, codice, campiCompilatiDa });
  }

  public updateFotoDocumento(codice: string, fotoDocumento: { fronte?: string; retro?: string; dataAcquisizione?: string }) {
    return this.send('UPDATE_FOTO_DOCUMENTO', { codice, fotoDocumento });
  }

  public clearMission(codice?: string) {
    const targetCodice = String(codice || this.cloudState.activeMission?.codice || '').trim();
    if (!this.firebaseSession.isAuthorized) {
      void this.submitVolunteerOp('mission_clear', {
        codice: targetCodice,
        clearedAt: Date.now(),
      }).catch(() => {});
    }
    return this.send('CLEAR_MISSION', targetCodice ? { codice: targetCodice } : {});
  }

  public async syncVolunteerProfilePhoto(input: {
    volontarioId: string;
    fotoBase64: string;
    volontarioNome?: string;
    pinHash?: string;
  }): Promise<boolean> {
    const volId = String(input?.volontarioId || '').trim();
    const fotoBase64 = typeof input?.fotoBase64 === 'string' ? input.fotoBase64.trim() : '';
    if (!volId || volId === 'vol-admin' || volId === 'admin-centrale-root') return false;
    if (!fotoBase64.startsWith('data:image/')) return false;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let updatedRec: any = null;
    if (Array.isArray(this.cloudState.volontari)) {
      const nextList = this.cloudState.volontari.map((v: any) => {
        if (v && String(v.id || '').trim() === volId) {
          updatedRec = {
            ...v,
            fotoBase64,
            fotoUpdatedAtMs: nowMs,
            updatedAt: nowIso,
          };
          return updatedRec;
        }
        return v;
      });
      this.cloudState.volontari = nextList;
    }

    let ok = false;
    if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
      const pgOk = await this.sendPinSyncVolunteerAppend('volontario_profilo', {
        volontarioId: volId,
        fotoBase64,
        fotoUpdatedAtMs: nowMs,
        updatedAt: nowIso,
      });
      if (pgOk) ok = true;
    }

    if (this.firebaseSession.isAuthorized) {
      if (updatedRec) {
        this.updateVolontario(updatedRec);
        ok = true;
      }
    } else {
      let opRes = await this.submitVolunteerOp('volontario_profilo', {
        volontarioId: volId,
        fotoBase64,
        fotoUpdatedAtMs: nowMs,
        updatedAt: nowIso,
      });
      if (!opRes.ok && opRes.code === 'no-active-volunteer' && input.pinHash) {
        opRes = await submitVolunteerOpFirestore({
          actionType: 'volontario_profilo',
          volontarioId: volId,
          volontarioNome: input.volontarioNome || volId,
          payload: {
            volontarioId: volId,
            fotoBase64,
            fotoUpdatedAtMs: nowMs,
            updatedAt: nowIso,
          },
          verifyingPinHashes: [input.pinHash],
        });
      }
      if (opRes.ok) ok = true;
    }
    return ok;
  }

  public async syncVolunteerProfileSignature(input: {
    volontarioId: string;
    firmaBase64: string;
    volontarioNome?: string;
    pinHash?: string;
    extraPinHashes?: Array<string | undefined | null>;
    qualificaTurno?: string;
    mezzoScelto?: string;
    orarioInizio?: string;
    loggato?: boolean;
  }): Promise<boolean> {
    const volId = String(input?.volontarioId || '').trim();
    const rawFirma = typeof input?.firmaBase64 === 'string' ? input.firmaBase64.trim() : '';
    if (!volId || volId === 'vol-admin' || volId === 'admin-centrale-root') return false;
    if (!rawFirma.startsWith('data:image/') || rawFirma.length < 20) return false;

    const compactFirma =
      (await compressSignatureForCloudSync(rawFirma, 24000)) ||
      (await compressSignatureForCloudSync(rawFirma, 215000)) ||
      rawFirma;
    if (!compactFirma || compactFirma.length < 20) return false;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let updatedRec: any = null;
    if (Array.isArray(this.cloudState.volontari)) {
      const nextList = this.cloudState.volontari.map((v: any) => {
        if (v && String(v.id || '').trim() === volId) {
          updatedRec = {
            ...v,
            firmaBase64: compactFirma,
            hasFirma: true,
            firmaUpdatedAtMs: nowMs,
            updatedAt: nowIso,
          };
          return updatedRec;
        }
        return v;
      });
      this.cloudState.volontari = nextList;
    }

    let ok = false;

    // 1. Canale Postgres PIN Sync (funziona anche se la Centrale è in modalità PIN-only senza Google Auth)
    if (this.pinSyncStorageMode !== 'unconfigured') {
      const pgOk = await this.sendPinSyncVolunteerAppend('volontario_profilo', {
        volontarioId: volId,
        firmaBase64: compactFirma,
        hasFirma: true,
        firmaUpdatedAtMs: nowMs,
        updatedAt: nowIso,
      });
      if (pgOk) ok = true;
    }

    // 2. Canale Cloud Firestore Auth (Centrale / Operatore autenticato Google) oppure code PIN-only (volunteer_ops + volunteer_activity)
    if (this.firebaseSession.isAuthorized) {
      if (updatedRec) {
        this.updateVolontario(updatedRec);
        ok = true;
      }
    } else {
      const candidateHashes = this.resolveVolunteerPinHashCandidates(volId, [
        input.pinHash,
        ...(Array.isArray(input.extraPinHashes) ? input.extraPinHashes : []),
      ]);
      const opPayload = {
        volontarioId: volId,
        firmaBase64: compactFirma,
        hasFirma: true,
        firmaUpdatedAtMs: nowMs,
        updatedAt: nowIso,
      };
      const [opOutcome, actOutcome] = await Promise.all([
        this.submitVolunteerOp('volontario_profilo', opPayload).then(async (opRes) => {
          if (!opRes.ok && opRes.code === 'no-active-volunteer' && candidateHashes.length > 0) {
            return submitVolunteerOpFirestore({
              actionType: 'volontario_profilo',
              volontarioId: volId,
              volontarioNome: input.volontarioNome || volId,
              payload: opPayload,
              verifyingPinHashes: candidateHashes,
            });
          }
          return opRes;
        }),
        publishVolunteerActivityFirestore({
          volunteerId: volId,
          verifyingPinHashes: candidateHashes,
          loggato: input.loggato !== false,
          lastHeartbeatMs: nowMs,
          volontarioNome: input.volontarioNome || '',
          mezzoScelto: input.mezzoScelto || '',
          orarioInizio: input.orarioInizio || '',
          qualificaTurno: input.qualificaTurno || '',
          firmaBase64: compactFirma,
          firmaUpdatedAtMs: nowMs,
        }),
      ]);
      if (opOutcome.ok || actOutcome.ok) ok = true;
    }

    return ok;
  }

  public archiveService(servizio: any) {
    if (!this.firebaseSession.isAuthorized && this.pinSyncAccessLevel !== 'operator' && servizio) {
      void this.sendPinSyncVolunteerAppend('servizio_archivio', servizio).then((ok) => {
        if (!ok && servizio?.autonomoVolontario) {
          this.retryPendingAutonomousMissionSync(true);
        }
      });
    }
    this.send('ARCHIVE_SERVICE', servizio);
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/servizi`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(servizio),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public replaceServiziArchivioForCleanup(params: {
    nextArchivio: any[];
    deletedCodes: string[];
    renamedOldCode?: string;
    renamedNewCode?: string;
    keepNewCodeClosed?: boolean;
  }) {
    const { nextArchivio, deletedCodes, renamedOldCode, renamedNewCode, keepNewCodeClosed } = params;
    const prevElim = Array.isArray(this.cloudState.codiciEliminati) ? this.cloudState.codiciEliminati : [];
    const nextElimSet = new Set<string>(
      [...prevElim, ...deletedCodes]
        .map((c) => String(c || '').trim())
        .filter(Boolean)
    );
    if (renamedNewCode) {
      nextElimSet.delete(String(renamedNewCode).trim());
    }
    const nextElim = Array.from(nextElimSet);
    this.cloudState.serviziArchivio = nextArchivio;
    this.cloudState.codiciEliminati = nextElim;
    saveServiziArchivioToLocalStorage(nextArchivio);

    this.scheduleShardWrite('servizi', {
      serviziArchivio: nextArchivio,
      codiciEliminati: nextElim,
    });

    const delSet = new Set(deletedCodes.map((c) => String(c || '').trim()).filter(Boolean));
    const closedList = this.getCodiciServiziChiusiCached().filter(
      (c) => keepNewCodeClosed || c !== renamedNewCode
    );
    const nextClosedSet = new Set<string>([
      ...closedList,
      ...deletedCodes.filter((c) => keepNewCodeClosed || c !== renamedNewCode),
    ]);
    if (renamedNewCode && keepNewCodeClosed) {
      nextClosedSet.add(String(renamedNewCode).trim());
    } else if (renamedNewCode && renamedOldCode && this.getCodiciServiziChiusiCached().includes(renamedOldCode)) {
      nextClosedSet.add(renamedNewCode);
    }
    const nextClosed = Array.from(nextClosedSet).slice(-180);
    this.saveCodiciServiziChiusiLocal(nextClosed);

    const activeM = this.cloudState.activeMission;
    if (activeM?.codice) {
      if (renamedOldCode && renamedNewCode && activeM.codice === renamedOldCode) {
        const renamedMission = { ...activeM, codice: renamedNewCode };
        this.cloudState.activeMission = renamedMission;
        this.scheduleShardWrite('mission', { activeMission: renamedMission, codiciServiziChiusi: nextClosed });
      } else if (delSet.has(activeM.codice)) {
        this.cloudState.activeMission = null;
        this.scheduleShardWrite('mission', { activeMission: null, codiciServiziChiusi: nextClosed });
      } else {
        this.scheduleShardWrite('mission', { codiciServiziChiusi: nextClosed });
      }
    } else {
      this.scheduleShardWrite('mission', { codiciServiziChiusi: nextClosed });
    }

    if (this.pinSyncActive && this.pinSyncStorageMode !== 'unconfigured') {
      void this.flushShardToPinSync('servizi', false, true);
      void this.flushShardToPinSync('mission', false, true);
    }

    this.emit('SERVIZI_ARCHIVIO_UPDATED', {
      serviziArchivio: nextArchivio,
      codiciEliminati: nextElim,
    });
  }

  public centraleUpdateKm(id: string, kmInizio: number, kmFine: number, codice?: string) {
    this.send('CENTRALE_UPDATE_KM', { id, kmInizio, kmFine, codice });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/servizi/${id}/km`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kmInizio, kmFine }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public segnalaKmScadutiSenzaInserimento(data: { codice: string; mezzo: string; volontarioNome: string; volontarioTelefono: string }) {
    return this.send('VOLONTARIO_SCADENZA_KM_ALLARME', data);
  }

  public centraleSignServices(ids: string[], firmaBase64: string, operatoreNome?: string) {
    this.send('CENTRALE_SIGN_SERVICES', { ids, firmaBase64, operatoreNome });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/servizi/firma-centrale`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids, firmaBase64, operatoreNome }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public centraleMarkViewed(ids: string[]) {
    if (!Array.isArray(ids) || ids.length === 0) return;
    this.send('CENTRALE_MARK_VIEWED', { ids });
  }

  public centraleUpdateArchivedService(servizio: any) {
    this.send('CENTRALE_UPDATE_ARCHIVED_SERVICE', servizio);
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/servizi/${servizio.id || servizio.codice}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(servizio),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public annullaIntervento(data: { codice: string; motivo: string; richiedente: string; dettagli?: string; orario?: string; schedaAperta?: boolean }) {
    this.send('ANNULLA_INTERVENTO', data);
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/missione/annulla`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public updateChecklistsTemplates(templates: any[]) {
    this.send('UPDATE_CHECKLISTS_TEMPLATES', { templates });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/checklists/templates`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ templates }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public submitChecklistCompilata(checklist: any) {
    if (!this.firebaseSession.isAuthorized && this.pinSyncAccessLevel !== 'operator' && checklist) {
      void this.sendPinSyncVolunteerAppend('checklist', checklist);
    }
    this.send('SUBMIT_CHECKLIST_COMPILATA', { checklist });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/checklists/compilate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ checklist }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public syncLuoghiTimbratura(luoghi: any[], messaggio?: string) {
    this.send('UPDATE_LUOGHI_TIMBRATURA', { luoghi, messaggio });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/luoghi-timbratura`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ luoghi }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public async fetchLuoghiTimbratura(): Promise<any[] | null> {
    if (Array.isArray(this.cloudState.luoghiTimbratura) && this.cloudState.luoghiTimbratura.length > 0) {
      return this.cloudState.luoghiTimbratura;
    }
    try {
      const baseUrl = this.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/luoghi-timbratura`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) return data;
      }
    } catch {}
    return null;
  }

  public syncTimbrature(timbrature: any[], messaggio?: string) {
    const prevList: any[] = Array.isArray(this.cloudState.timbrature) ? this.cloudState.timbrature : [];
    const prevById = new Map<string, string>();
    for (const item of prevList) {
      if (item && item.id) {
        try {
          prevById.set(String(item.id), JSON.stringify(item));
        } catch {}
      }
    }

    const changedRecords: any[] = [];
    if (Array.isArray(timbrature)) {
      for (const rec of timbrature) {
        if (!rec || !rec.id) continue;
        try {
          const prevJson = prevById.get(String(rec.id));
          if (!prevJson || prevJson !== JSON.stringify(rec)) {
            changedRecords.push(rec);
          }
        } catch {
          changedRecords.push(rec);
        }
      }
    }

    this.cloudState.timbrature = timbrature;
    if (!this.firebaseSession.isAuthorized && Array.isArray(timbrature) && timbrature.length > 0) {
      const vol = this.getActivePinVolunteerIdentity();
      if (vol) {
        const volNomeLower = vol.nome.toLowerCase();
        const recordsToPush =
          changedRecords.length > 0
            ? changedRecords.slice(0, 10)
            : [
                timbrature.find(
                  (t: any) =>
                    t &&
                    ((t.volontarioId && String(t.volontarioId) === vol.id) ||
                      (t.volontarioNome && String(t.volontarioNome).trim().toLowerCase() === volNomeLower))
                ) || timbrature[0],
              ].filter((r) => r && r.id);

        for (const recToPush of recordsToPush) {
          this.submitVolunteerOp('timbratura', {
            record: recToPush,
            messaggio: messaggio || '',
          }).catch(() => {});
          if (this.pinSyncAccessLevel !== 'operator') {
            void this.sendPinSyncVolunteerAppend('timbratura', recToPush);
          }
        }
      }
    }
    this.send('UPDATE_TIMBRATURE', { timbrature, messaggio });
    this.publishRaspberryBoardNow({ timbrature });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/timbrature`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ timbrature }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public async fetchTimbrature(): Promise<any[] | null> {
    if (Array.isArray(this.cloudState.timbrature) && this.cloudState.timbrature.length > 0) {
      return this.cloudState.timbrature;
    }
    try {
      const baseUrl = this.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/timbrature`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.timbrature)) return data.timbrature;
      }
    } catch {}
    return null;
  }

  public syncBacheca(bacheca: any[], notifica?: any, bachecaEliminatiIds?: string[]) {
    const deletedIds = normalizeDeletedIds([
      ...(Array.isArray(this.cloudState.bachecaEliminatiIds) ? this.cloudState.bachecaEliminatiIds : []),
      ...(Array.isArray(bachecaEliminatiIds) ? bachecaEliminatiIds : []),
    ]);
    this.cloudState.bacheca = bacheca;
    this.send('UPDATE_BACHECA', { bacheca, notifica, bachecaEliminatiIds: deletedIds });
    if (this.firebaseSession.isAuthorized && Array.isArray(bacheca)) {
      syncBachecaMediaFirestore(bacheca).catch(() => {});
    }
    const publishPromise = this.publishRaspberryBoardNow({ bacheca }, true);

    // Invia notifica Web Push reale SOLO DOPO aver completato la pubblicazione su public_raspberry/display_v1
    // (con fallback di sicurezza 6s) e includendo postPreview compatto, così al click il post è SEMPRE già presente!
    if (
      notifica &&
      (notifica.tipo === 'nuovo_post' ||
        notifica.tipo === 'nuovo_corso' ||
        notifica.tipo === 'nuovo_commento')
    ) {
      const matchedPost = Array.isArray(bacheca)
        ? bacheca.find((c: any) => c && String(c.id) === String(notifica.postId || ''))
        : null;
      const postId = String(notifica.postId || matchedPost?.id || '');
      const titolo = String(notifica.postTitolo || matchedPost?.titolo || 'Nuova Comunicazione');
      const sezioneTargetId = String(notifica.sezioneTargetId || matchedPost?.sezioneTargetId || 'tutte');
      const priorita = String(notifica.priorita || matchedPost?.priorita || 'Ordinaria');
      const body = String(
        notifica.messaggio ||
          `Nuova comunicazione in bacheca: "${titolo}"`
      );
      const postPreview = matchedPost
        ? {
            id: String(matchedPost.id || postId),
            titolo: String(matchedPost.titolo || titolo).slice(0, 200),
            contenuto: String(matchedPost.contenuto || '').slice(0, 600),
            sezioneTargetId: String(matchedPost.sezioneTargetId || sezioneTargetId || 'tutte'),
            sezioneTargetNome: String(matchedPost.sezioneTargetNome || notifica.sezioneTargetNome || 'Tutte le Sezioni Territoriali'),
            priorita: String(matchedPost.priorita || priorita || 'Ordinaria'),
            categoria: String(matchedPost.categoria || 'Comunicazione Generale'),
            dataPubblicazione: String(matchedPost.dataPubblicazione || ''),
            oraPubblicazione: String(matchedPost.oraPubblicazione || ''),
            autore: String(matchedPost.autore || notifica.autoreCommento || 'Direzione'),
            attiva: true,
            evidenziata: Boolean(matchedPost.evidenziata),
            richiedePresaVisione: Boolean(matchedPost.richiedePresaVisione),
            updatedAt: typeof matchedPost.updatedAt === 'number' ? matchedPost.updatedAt : Date.now(),
          }
        : undefined;

      Promise.race([
        publishPromise.catch(() => false),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 6000)),
      ])
        .then(() =>
          this.sendBachecaWebPush({
            tipo: notifica.tipo,
            postId,
            titolo,
            body,
            sezioneTargetId,
            priorita,
            postPreview,
            autoreCommento: notifica.autoreCommento ? String(notifica.autoreCommento) : undefined,
            autoreCommentoId: notifica.autoreCommentoId ? String(notifica.autoreCommentoId) : undefined,
            destinatariVolontariIds: Array.isArray(notifica.destinatariVolontariIds) ? notifica.destinatariVolontariIds : undefined,
            destinatariVolontariNomi: Array.isArray(notifica.destinatariVolontariNomi) ? notifica.destinatariVolontariNomi : undefined,
            taggaTutti: Boolean(notifica.taggaTutti),
            excludeSelfEndpoint: true,
          })
        )
        .catch(() => {});
    }

    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/bacheca`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bacheca, notifica, bachecaEliminatiIds: deletedIds }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public async submitBachecaPresaVisione(params: {
    postId: string;
    volontarioId: string;
    volontarioNome: string;
    sezione?: string;
    dataOra: string;
    verifyingPinHashes?: Array<string | undefined | null>;
  }): Promise<{ ok: boolean; code?: string }> {
    if (this.firebaseSession.isAuthorized) {
      return { ok: true };
    }
    return submitBachecaAckFirestore({
      postId: params.postId,
      volontarioId: params.volontarioId,
      volontarioNome: params.volontarioNome,
      sezione: params.sezione,
      dataOra: params.dataOra,
      verifyingPinHashes: params.verifyingPinHashes,
    });
  }

  public async submitBachecaInteraction(params: {
    actionType: BachecaInteractionActionType;
    postId: string;
    commentId?: string;
    parentCommentId?: string;
    parentAutoreNome?: string;
    volontarioId: string;
    volontarioNome: string;
    volontarioRuolo?: string;
    testo?: string;
    dataOra: string;
    verifyingPinHashes?: Array<string | undefined | null>;
  }): Promise<{ ok: boolean; code?: string; interactionId?: string }> {
    if (this.firebaseSession.isAuthorized) {
      return { ok: true };
    }
    return submitBachecaInteractionFirestore({
      actionType: params.actionType,
      postId: params.postId,
      commentId: params.commentId,
      parentCommentId: params.parentCommentId,
      parentAutoreNome: params.parentAutoreNome,
      volontarioId: params.volontarioId,
      volontarioNome: params.volontarioNome,
      volontarioRuolo: params.volontarioRuolo,
      testo: params.testo,
      dataOra: params.dataOra,
      verifyingPinHashes: params.verifyingPinHashes,
    });
  }

  public async fetchBacheca(): Promise<any[] | null> {
    if (Array.isArray(this.cloudState.bacheca) && this.cloudState.bacheca.length > 0) {
      return this.cloudState.bacheca;
    }
    try {
      const baseUrl = this.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/bacheca`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.bacheca)) return data.bacheca;
      }
    } catch {}
    return null;
  }

  public sendNotificaBacheca(notifica: any) {
    this.send('NOTIFICA_BACHECA', { notifica });
    if (notifica && notifica.tipo === 'nuovo_corso' && notifica.postTitolo) {
      this.sendBachecaWebPush({
        tipo: 'nuovo_corso',
        postId: String(notifica.postId || ''),
        titolo: String(notifica.postTitolo),
        body: String(notifica.messaggio || `Nuovo corso/formazione in bacheca: "${notifica.postTitolo}"`),
        sezioneTargetId: String(notifica.sezioneTargetId || 'tutte'),
        priorita: 'Importante',
      }).catch(() => {});
    }
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/bacheca/notifica`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notifica }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  // --- METODI PER GIORNALE DI BORDO & BROGLIACCIO DI CENTRALE ---
  public syncGiornaleBordo(giornaleBordo: any[]) {
    this.send('UPDATE_GIORNALE_BORDO', { giornaleBordo });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/giornale-bordo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ giornaleBordo }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public addVoceGiornaleBordo(voce: any) {
    this.send('ADD_GIORNALE_BORDO_VOCE', { voce });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/giornale-bordo/voce`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ voce }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public segnaPresaVisioneGiornaleBordo(voceId: string, operatoreNome: string) {
    this.send('PRESA_VISIONE_GIORNALE_BORDO', { voceId, operatoreNome });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/giornale-bordo/presa-visione`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ voceId, operatoreNome }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public async fetchGiornaleBordo(): Promise<any[] | null> {
    if (Array.isArray(this.cloudState.giornaleBordo) && this.cloudState.giornaleBordo.length > 0) {
      return this.cloudState.giornaleBordo;
    }
    try {
      const baseUrl = this.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/giornale-bordo`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.giornaleBordo)) return data.giornaleBordo;
      }
    } catch {}
    return null;
  }

  // --- SINCRONIZZAZIONE MAGAZZINO MEZZI & DOTAZIONI DI BORDO SU SERVER ---
  public syncMagazzinoParti(magazzinoParti: any[]) {
    this.send('UPDATE_MAGAZZINO_PARTI', { magazzinoParti });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/magazzino-mezzi/parti`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ magazzinoParti }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public syncMagazzinoMezzi(magazzinoMezzi: any[], updatedAtOverride?: number) {
    const prevTs = Math.max(
      getLocalMagazzinoMezziUpdatedAt(),
      typeof this.cloudState.magazzinoMezziUpdatedAt === 'number' ? this.cloudState.magazzinoMezziUpdatedAt : 0
    );
    const updatedAt =
      typeof updatedAtOverride === 'number' && Number.isFinite(updatedAtOverride) && updatedAtOverride > 0
        ? updatedAtOverride
        : Math.max(Date.now(), prevTs + 1);
    this.cloudState.magazzinoMezzi = magazzinoMezzi;
    this.cloudState.magazzinoMezziUpdatedAt = updatedAt;
    saveLocalMagazzinoMezziUpdatedAt(updatedAt);
    this.send('UPDATE_MAGAZZINO_MEZZI', { magazzinoMezzi, updatedAt });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/magazzino-mezzi/dotazioni`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ magazzinoMezzi, updatedAt }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public async fetchMagazzinoMezzi(): Promise<{
    magazzinoParti: any[];
    magazzinoMezzi: any[];
    magazzinoMezziUpdatedAt?: number;
  } | null> {
    if (Array.isArray(this.cloudState.magazzinoParti) || Array.isArray(this.cloudState.magazzinoMezzi)) {
      return {
        magazzinoParti: Array.isArray(this.cloudState.magazzinoParti) ? this.cloudState.magazzinoParti : [],
        magazzinoMezzi: Array.isArray(this.cloudState.magazzinoMezzi) ? this.cloudState.magazzinoMezzi : [],
        magazzinoMezziUpdatedAt:
          typeof this.cloudState.magazzinoMezziUpdatedAt === 'number' ? this.cloudState.magazzinoMezziUpdatedAt : 0,
      };
    }
    try {
      const baseUrl = this.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/magazzino-mezzi`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.success) {
          return {
            magazzinoParti: Array.isArray(data.magazzinoParti) ? data.magazzinoParti : [],
            magazzinoMezzi: Array.isArray(data.magazzinoMezzi) ? data.magazzinoMezzi : [],
            magazzinoMezziUpdatedAt:
              typeof data.magazzinoMezziUpdatedAt === 'number' ? data.magazzinoMezziUpdatedAt : 0,
          };
        }
      }
    } catch {}
    return null;
  }

  // --- SINCRONIZZAZIONE INDIRIZZI COLLEZIONATI & CONTATTI ---
  public syncIndirizziCollezionati(indirizziCollezionati: any[]) {
    this.send('UPDATE_INDIRIZZI_COLLEZIONATI', { indirizziCollezionati });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/indirizzi-collezionati`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ indirizziCollezionati }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public addIndirizzoCollezionato(entry: any) {
    return this.send('ADD_INDIRIZZO_COLLEZIONATO', { entry });
  }

  public async fetchIndirizziCollezionati(): Promise<any[] | null> {
    if (Array.isArray(this.cloudState.indirizziCollezionati) && this.cloudState.indirizziCollezionati.length > 0) {
      return this.cloudState.indirizziCollezionati;
    }
    try {
      const baseUrl = this.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/indirizzi-collezionati`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.indirizziCollezionati)) {
          return data.indirizziCollezionati;
        }
      }
    } catch {}
    return null;
  }

  public syncContatti(contatti: any[]) {
    this.send('UPDATE_CONTATTI', { contatti });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/contatti`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contatti }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public syncCorsi(corsiFormazione: any[]) {
    const clean = stripLegacyCorsi(corsiFormazione);
    this.send('UPDATE_CORSI', { corsiFormazione: clean });
  }

  public syncModelliAttestatiCategoria(modelliAttestatiCategoria: Record<string, any>, updatedAt?: number) {
    const clean = sanitizzaModelliPerCloud(modelliAttestatiCategoria);
    const ts = updatedAt || Date.now();
    this.cloudState.modelliAttestatiCategoria = clean;
    this.cloudState.modelliAttestatiUpdatedAt = ts;
    this.send('UPDATE_MODELLI_ATTESTATI', {
      modelliAttestatiCategoria: clean,
      updatedAt: ts
    });
  }

  public syncGalleriaLoghiAttestati(galleriaLoghiAttestati: any[], updatedAt?: number) {
    const clean = sanitizzaGalleriaPerCloud(galleriaLoghiAttestati);
    const ts = updatedAt || Date.now();
    // Conserva la lista completa con immagini in memoria locale per i merge successivi
    this.cloudState.galleriaLoghiAttestati = Array.isArray(galleriaLoghiAttestati)
      ? galleriaLoghiAttestati
      : clean;
    this.cloudState.galleriaLoghiAttestatiUpdatedAt = ts;
    this.send('UPDATE_GALLERIA_ATTESTATI', {
      galleriaLoghiAttestati: clean,
      updatedAt: ts
    });
  }

  public syncPrestampatiAttestati(prestampatiAttestati: any[], updatedAt?: number) {
    const clean = sanitizzaPrestampatiPerCloud(prestampatiAttestati);
    const ts = updatedAt || Date.now();
    this.cloudState.prestampatiAttestati = clean;
    this.cloudState.prestampatiAttestatiUpdatedAt = ts;
    this.send('UPDATE_PRESTAMPATI_ATTESTATI', {
      prestampatiAttestati: clean,
      updatedAt: ts
    });
  }

  public syncNoteDiDebito(noteDiDebito: any[]) {
    this.cloudState.noteDiDebito = noteDiDebito;
    this.send('UPDATE_NOTE_DEBITO', { noteDiDebito });
  }

  public syncRicevuteContabilita(ricevuteContabilita: any[]) {
    this.cloudState.ricevuteContabilita = ricevuteContabilita;
    this.send('UPDATE_RICEVUTE_CONTABILITA', { ricevuteContabilita });
  }

  public syncTessere(tessereAssociative: any[]) {
    this.send('UPDATE_TESSERE', { tessereAssociative });
  }

  public syncAltreEntrateUscite(altreEntrateUscite: any[]) {
    this.send('UPDATE_ALTRE_ENTRATE_USCITE', { altreEntrateUscite });
  }

  public syncCostiGestione(costiGestione: any[]) {
    this.send('UPDATE_COSTI_GESTIONE', { costiGestione });
  }

  public syncCostiServizio(costiServizio: any[]) {
    this.send('UPDATE_COSTI_SERVIZIO', { costiServizio });
  }

  public syncMagazzinoVestiario(magazzinoVestiario: any[]) {
    this.send('UPDATE_MAGAZZINO_VESTIARIO', { magazzinoVestiario });
  }

  public syncAttrezzatureMagazzino(attrezzature: any[]) {
    this.send('UPDATE_ATTREZZATURE_MAGAZZINO', { attrezzature });
  }

  public syncMovimentiMagazzino(movimenti: any[]) {
    this.send('UPDATE_MOVIMENTI_MAGAZZINO', { movimenti });
  }

  public syncManutenzioni(manutenzioniMezzi: any[]) {
    this.cloudState.manutenzioniMezzi = manutenzioniMezzi;
    this.send('UPDATE_MANUTENZIONI', { manutenzioniMezzi });
  }

  public syncMansioniConfig(catalogoMansioni: any[], categorieMansioni: any[], customEmojiIcons?: any[]) {
    const updatedAt = getMansioniConfigUpdatedAt() || Date.now();
    const iconsToSync = Array.isArray(customEmojiIcons) ? customEmojiIcons : getCustomEmojiIcons();
    const customEmojiIconsUpdatedAt = getCustomEmojiIconsUpdatedAt() || updatedAt;
    this.send('UPDATE_MANSIONI_CONFIG', {
      catalogoMansioni,
      categorieMansioni,
      customEmojiIcons: iconsToSync,
      customEmojiIconsUpdatedAt,
      updatedAt,
    });
  }

  public syncCustomEmojiIcons(customEmojiIcons: any[]) {
    const customEmojiIconsUpdatedAt = getCustomEmojiIconsUpdatedAt() || Date.now();
    this.send('UPDATE_MANSIONI_CONFIG', {
      customEmojiIcons,
      customEmojiIconsUpdatedAt,
      updatedAt: getMansioniConfigUpdatedAt() || customEmojiIconsUpdatedAt,
    });
  }

  public syncNomiDatabase(nomiDatabase: Record<string, string>) {
    const updatedAt = getNomiDatabaseUpdatedAt() || Date.now();
    this.cloudState.nomiDatabase = nomiDatabase;
    this.cloudState.nomiDatabaseUpdatedAt = updatedAt;
    this.send('UPDATE_NOMI_DATABASE', { nomiDatabase, updatedAt });
  }

  public syncMezziFlotta(mezziFlotta: any[]) {
    this.send('UPDATE_MEZZI_FLOTTA', { mezziFlotta, updatedAt: Date.now() });
  }

  public syncTipologieMezzo(tipologieMezzo: any[]) {
    const updatedAt = getTipologieMezzoUpdatedAt() || Date.now();
    this.send('UPDATE_TIPOLOGIE_MEZZO', { tipologieMezzo, updatedAt });
  }

  public syncTipologieSede(tipologieSede: any[]) {
    const updatedAt = getTipologieSedeUpdatedAt() || Date.now();
    this.cloudState.tipologieSede = tipologieSede;
    this.cloudState.tipologieSedeUpdatedAt = updatedAt;
    this.send('UPDATE_TIPOLOGIE_SEDE', { tipologieSede, updatedAt });
  }

  public syncTipiTurno(tipiTurno: any[]) {
    const updatedAt = getTipiTurnoUpdatedAt() || Date.now();
    this.cloudState.tipiTurno = tipiTurno;
    this.cloudState.tipiTurnoUpdatedAt = updatedAt;
    this.send('UPDATE_TIPI_TURNO', { tipiTurno, updatedAt });
  }

  public syncScadenzeFiscaliOdv(scadenze: any[], config?: any) {
    const updatedAt = getScadenzeFiscaliUpdatedAt() || Date.now();
    this.cloudState.scadenzeFiscaliOdv = scadenze;
    if (config) this.cloudState.configScadenzeFiscaliOdv = config;
    this.cloudState.scadenzeFiscaliUpdatedAt = updatedAt;
    this.send('UPDATE_SCADENZE_FISCALI_ODV', { scadenze, config, updatedAt });
  }

  public syncAuleFormazione(aule: any[]) {
    const updatedAt = getAuleFormazioneUpdatedAt() || Date.now();
    this.cloudState.auleFormazione = aule;
    this.cloudState.auleFormazioneUpdatedAt = updatedAt;
    this.send('UPDATE_AULE_FORMAZIONE', { aule, updatedAt });
  }

  public syncImpostazioniMacroCategorie(store: any) {
    const updatedAt = getImpostazioniMacroCategorieUpdatedAt() || Date.now();
    this.cloudState.impostazioniMacroCategorie = store;
    this.cloudState.impostazioniMacroCategorieUpdatedAt = updatedAt;
    this.send('UPDATE_IMPOSTAZIONI_MACRO_CATEGORIE', { store, updatedAt });
  }

  public syncRichiesteModificaDocumenti(richieste: any[], updatedAtOverride?: number) {
    const updatedAt = updatedAtOverride || getRichiesteModificaDocumentiUpdatedAt() || Date.now();
    this.cloudState.richiesteModificaDocumenti = richieste;
    this.cloudState.richiesteModificaDocumentiUpdatedAt = updatedAt;
    this.send('UPDATE_RICHIESTE_MODIFICA_DOCUMENTI', { richieste, updatedAt });
  }

  public syncListaAnimali(lista: string[], updatedAtOverride?: number) {
    const updatedAt = updatedAtOverride || getListaAnimaliUpdatedAt() || Date.now();
    this.cloudState.listaAnimali = lista;
    this.cloudState.listaAnimaliUpdatedAt = updatedAt;
    this.send('UPDATE_LISTA_ANIMALI', { lista, updatedAt });
  }

  public syncCategorieDotazioneMezzi(lista: string[], updatedAtOverride?: number) {
    const updatedAt = updatedAtOverride || getCategorieDotazioneMezziUpdatedAt() || Date.now();
    this.cloudState.categorieDotazioneMezzi = lista;
    this.cloudState.categorieDotazioneMezziUpdatedAt = updatedAt;
    this.send('UPDATE_CATEGORIE_DOTAZIONE_MEZZI', { lista, updatedAt });
  }

  public syncNotificheServiziProgrammati(notifiche: any[], updatedAtOverride?: number) {
    const updatedAt = updatedAtOverride || getNotificheServiziProgrammatiUpdatedAt() || Date.now();
    const merged = mergeNotificheServiziProgrammati(
      this.cloudState.notificheServiziProgrammati || loadNotificheServiziProgrammati(),
      notifiche
    );
    this.cloudState.notificheServiziProgrammati = merged;
    this.cloudState.notificheServiziProgrammatiUpdatedAt = updatedAt;
    if (!this.firebaseSession.isAuthorized) {
      this.submitVolunteerOp('notifica_servizio_letta', {
        notifiche: merged.slice(0, 20),
        updatedAt,
      }).catch(() => {});
    }
    this.send('UPDATE_NOTIFICHE_SERVIZI_PROGRAMMATI', { notifiche: merged, updatedAt });
  }

  public getPosizioniVolontariLive(): Record<string, any> {
    return this.cloudState.posizioniVolontariLive && typeof this.cloudState.posizioniVolontariLive === 'object'
      ? { ...this.cloudState.posizioniVolontariLive }
      : {};
  }

  private mergePromemoriaCompleanniMap(
    incoming?: Record<string, any> | null
  ): Record<string, { sentAt: string; recipients: string[] } | string> {
    const STORAGE_KEY = 'CROCE_ORO_PROMEMORIA_COMPLEANNI_INVIATI';
    const merged: Record<string, { sentAt: string; recipients: string[] } | string> = {};

    const absorb = (src: any) => {
      if (!src || typeof src !== 'object' || Array.isArray(src)) return;
      for (const [k, v] of Object.entries(src)) {
        if (!k || (!k.startsWith('compleanno_') && !k.startsWith('compleanno_nome_')) || !v) continue;
        const prev = merged[k];
        if (!prev) {
          merged[k] = v as any;
        } else if (typeof v === 'object' && Array.isArray((v as any).recipients)) {
          const prevRecs = typeof prev === 'object' && Array.isArray(prev.recipients) ? prev.recipients : [];
          merged[k] = {
            sentAt: (typeof prev === 'object' && prev.sentAt) || (v as any).sentAt || new Date().toISOString(),
            recipients: Array.from(new Set([...prevRecs, ...(v as any).recipients])),
          };
        }
      }
    };

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) absorb(JSON.parse(raw));
    } catch {}
    absorb(this.cloudState.promemoriaCompleanniInviati);
    absorb(incoming);

    const cutoffMs = Date.now() - 14 * 24 * 60 * 60 * 1000;
    for (const k of Object.keys(merged)) {
      const m = k.match(/(\d{4}-\d{2}-\d{2})/);
      if (m) {
        const dt = Date.parse(`${m[1]}T12:00:00Z`);
        if (Number.isFinite(dt) && dt < cutoffMs) {
          delete merged[k];
        }
      }
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch {}
    return merged;
  }

  public isCloudConfigReady(): boolean {
    return Boolean(
      this.firebaseSession.isAuthorized &&
      this.shardLoadedFromCloud['config'] &&
      this.shardLoadedFromCloud['volontari']
    );
  }

  public getPromemoriaCompleanniInviati(): Record<string, { sentAt: string; recipients: string[] } | string> {
    const merged = this.mergePromemoriaCompleanniMap(null);
    this.cloudState.promemoriaCompleanniInviati = merged;
    return merged;
  }

  public syncPromemoriaCompleanniInviati(incoming?: Record<string, any> | null) {
    if (!incoming || typeof incoming !== 'object') return;
    const prevSnapshot = JSON.stringify(this.cloudState.promemoriaCompleanniInviati || {});
    const merged = this.mergePromemoriaCompleanniMap(incoming);
    this.cloudState.promemoriaCompleanniInviati = merged;
    const nextSnapshot = JSON.stringify(merged);
    if (nextSnapshot !== prevSnapshot && Object.keys(merged).length > 0) {
      this.send('UPDATE_PROMEMORIA_COMPLEANNI', { promemoriaCompleanniInviati: merged });
    }
  }

  private mergeSimpleReminderMap(
    storageKey: string,
    cloudField: string,
    incoming?: Record<string, string> | null,
    maxAgeDays = 30
  ): Record<string, string> {
    const merged: Record<string, string> = {};
    const absorb = (src: any) => {
      if (!src || typeof src !== 'object' || Array.isArray(src)) return;
      for (const [k, v] of Object.entries(src)) {
        if (!k || typeof v !== 'string') continue;
        if (!merged[k]) merged[k] = v;
      }
    };
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) absorb(JSON.parse(raw));
    } catch {}
    absorb(this.cloudState[cloudField]);
    absorb(incoming);

    const cutoffMs = Date.now() - maxAgeDays * 86400000;
    for (const [k, v] of Object.entries(merged)) {
      const ts = Date.parse(v);
      if (Number.isFinite(ts) && ts < cutoffMs) {
        delete merged[k];
      }
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(merged));
    } catch {}
    return merged;
  }

  public getPromemoriaTurniInviati(): Record<string, string> {
    const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_TURNI_LOG_V1', 'promemoriaTurniInviati', null, 21);
    this.cloudState.promemoriaTurniInviati = merged;
    return merged;
  }

  public syncPromemoriaTurniInviati(incoming?: Record<string, string> | null) {
    if (!incoming || typeof incoming !== 'object') return;
    const prev = JSON.stringify(this.cloudState.promemoriaTurniInviati || {});
    const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_TURNI_LOG_V1', 'promemoriaTurniInviati', incoming, 21);
    this.cloudState.promemoriaTurniInviati = merged;
    if (JSON.stringify(merged) !== prev && Object.keys(merged).length > 0) {
      this.send('UPDATE_PROMEMORIA_TURNI', { promemoriaTurniInviati: merged });
    }
  }

  public getPromemoriaScadenzeFiscaliInviate(): Record<string, string> {
    const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_FISCALI_LOG_V1', 'promemoriaScadenzeFiscaliInviate', null, 120);
    this.cloudState.promemoriaScadenzeFiscaliInviate = merged;
    return merged;
  }

  public syncPromemoriaScadenzeFiscaliInviate(incoming?: Record<string, string> | null) {
    if (!incoming || typeof incoming !== 'object') return;
    const prev = JSON.stringify(this.cloudState.promemoriaScadenzeFiscaliInviate || {});
    const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_FISCALI_LOG_V1', 'promemoriaScadenzeFiscaliInviate', incoming, 120);
    this.cloudState.promemoriaScadenzeFiscaliInviate = merged;
    if (JSON.stringify(merged) !== prev && Object.keys(merged).length > 0) {
      this.send('UPDATE_PROMEMORIA_SCADENZE_FISCALI', { promemoriaScadenzeFiscaliInviate: merged });
    }
  }

  public getPromemoriaScadenzeMezziInviate(): Record<string, string> {
    const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_MEZZI_LOG_V1', 'promemoriaScadenzeMezziInviate', null, 45);
    this.cloudState.promemoriaScadenzeMezziInviate = merged;
    return merged;
  }

  public syncPromemoriaScadenzeMezziInviate(incoming?: Record<string, string> | null) {
    if (!incoming || typeof incoming !== 'object') return;
    const prev = JSON.stringify(this.cloudState.promemoriaScadenzeMezziInviate || {});
    const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_MEZZI_LOG_V1', 'promemoriaScadenzeMezziInviate', incoming, 45);
    this.cloudState.promemoriaScadenzeMezziInviate = merged;
    if (JSON.stringify(merged) !== prev && Object.keys(merged).length > 0) {
      this.send('UPDATE_PROMEMORIA_SCADENZE_MEZZI', { promemoriaScadenzeMezziInviate: merged });
    }
  }

  public getPromemoriaTurniScopertiInviati(): Record<string, string> {
    const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_TURNI_SCOPERTI_LOG_V1', 'promemoriaTurniScopertiInviati', null, 14);
    this.cloudState.promemoriaTurniScopertiInviati = merged;
    return merged;
  }

  public syncPromemoriaTurniScopertiInviati(incoming?: Record<string, string> | null) {
    if (!incoming || typeof incoming !== 'object') return;
    const prev = JSON.stringify(this.cloudState.promemoriaTurniScopertiInviati || {});
    const merged = this.mergeSimpleReminderMap('CROCE_ORO_PROMEMORIA_TURNI_SCOPERTI_LOG_V1', 'promemoriaTurniScopertiInviati', incoming, 14);
    this.cloudState.promemoriaTurniScopertiInviati = merged;
    if (JSON.stringify(merged) !== prev && Object.keys(merged).length > 0) {
      this.send('UPDATE_PROMEMORIA_TURNI_SCOPERTI', { promemoriaTurniScopertiInviati: merged });
    }
  }

  public syncAuditLog(entries: any[]) {
    if (!Array.isArray(entries)) return;
    const clean = entries.slice(0, 500);
    this.cloudState.auditLog = clean;
    this.send('UPDATE_AUDIT_LOG', { auditLog: clean });
  }

  public async fetchRecentAuditLogs(limitCount = 50): Promise<AuditLogEntry[]> {
    const localAndLegacy = mergeAuditLogEntries(
      getAuditLogEntries(),
      Array.isArray(this.cloudState.auditLog) ? this.cloudState.auditLog : []
    );
    if (!this.firebaseSession.isAuthorized) {
      return localAndLegacy;
    }
    try {
      const remoteEntries = await fetchRecentAuditLogsFirestore(limitCount);
      if (Array.isArray(remoteEntries) && remoteEntries.length > 0) {
        this.recordKnownAuditLogEntries(remoteEntries);
        const merged = mergeAuditLogEntries(localAndLegacy, remoteEntries);
        const saved = salvaAuditLogEntries(merged);
        this.cloudState.auditLog = saved;
        this.emit('AUDIT_LOG_UPDATED', { auditLog: saved });
        return saved;
      }
    } catch (err) {
      console.warn('[Realtime] Errore lettura audit_log da Firestore:', err);
    }
    return localAndLegacy;
  }

  public syncLibriSociali(verbali: any[], delibere: any[], updatedAt?: number) {
    const ts = typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : Date.now();
    this.cloudState.libriSocialiVerbali = verbali;
    this.cloudState.libriSocialiDelibere = delibere;
    this.cloudState.libriSocialiUpdatedAt = ts;
    this.send('UPDATE_LIBRI_SOCIALI', { verbali, delibere, updatedAt: ts });
  }

  public syncRichiesteReintegroMagazzino(richieste: any[], updatedAt?: number) {
    const ts = typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : Date.now();
    const clean = Array.isArray(richieste) ? richieste.slice(0, 250) : [];
    this.cloudState.richiesteReintegroMagazzino = clean;
    this.cloudState.richiesteReintegroUpdatedAt = ts;
    this.send('UPDATE_RICHIESTE_REINTEGRO', { richieste: clean, updatedAt: ts });
  }

  public syncRifornimentiMezzi(rifornimenti: any[], updatedAt?: number) {
    const ts = typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : Date.now();
    const clean = Array.isArray(rifornimenti) ? rifornimenti.slice(0, 180) : [];
    this.cloudState.rifornimentiMezzi = clean;
    this.cloudState.rifornimentiUpdatedAt = ts;
    if (!this.firebaseSession.isAuthorized && clean.length > 0) {
      this.submitVolunteerOp('rifornimento', { record: clean[0] }).catch(() => {});
      if (this.pinSyncAccessLevel !== 'operator') {
        void this.sendPinSyncVolunteerAppend('rifornimento', clean[0]);
      }
    }
    this.send('UPDATE_RIFORNIMENTI_MEZZI', { rifornimenti: clean, updatedAt: ts });
  }

  public syncMetodiPagamentoCarburante(metodi: any[], updatedAt?: number) {
    const ts = typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : Date.now();
    const clean = Array.isArray(metodi) ? metodi.slice(0, 60) : [];
    this.cloudState.metodiPagamentoCarburante = clean;
    this.cloudState.metodiPagamentoCarburanteUpdatedAt = ts;
    this.send('UPDATE_METODI_PAGAMENTO_CARBURANTE', { metodi: clean, updatedAt: ts });
  }

  public syncSegnalazioniGuastiMezzi(guasti: any[], updatedAt?: number) {
    const ts = typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : Date.now();
    const clean = Array.isArray(guasti) ? guasti.slice(0, 80) : [];
    this.cloudState.segnalazioniGuastiMezzi = clean;
    this.cloudState.segnalazioniGuastiUpdatedAt = ts;
    if (!this.firebaseSession.isAuthorized && clean.length > 0) {
      this.submitVolunteerOp('guasto', { record: clean[0] }).catch(() => {});
      if (this.pinSyncAccessLevel !== 'operator') {
        void this.sendPinSyncVolunteerAppend('guasto', clean[0]);
      }
    }
    this.send('UPDATE_GUASTI_MEZZI', { guasti: clean, updatedAt: ts });
  }

  public syncDocumentiSop(documenti: any[], updatedAt?: number) {
    const ts = typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : Date.now();
    const clean = Array.isArray(documenti) ? documenti.slice(0, 60) : [];
    this.cloudState.documentiAssociativiSop = clean;
    this.cloudState.documentiSopUpdatedAt = ts;
    this.send('UPDATE_DOCUMENTI_SOP', { documenti: clean, updatedAt: ts });
  }

  public syncTelefoniServizio(
    telefoni: TelefonoServizioProfile[],
    deletedIds: string[] = [],
    updatedAt?: number
  ) {
    const ts = typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : Date.now();
    const clean = normalizzaListaTelefoniServizio(telefoni).slice(0, 80);
    this.cloudState.telefoniServizio = clean;
    this.cloudState.telefoniServizioUpdatedAt = ts;
    if (this.firebaseSession.isAuthorized) {
      syncServicePhoneRegistryFirestore(clean, deletedIds).catch(() => {});
    }
    this.send('UPDATE_TELEFONI_SERVIZIO', { telefoni: clean, deletedIds, updatedAt: ts });
  }

  public syncLinkRisorse(linkRisorse: LinkRisorsaEsterna[], updatedAt?: number) {
    const ts = typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : Date.now();
    const clean = normalizzaListaLinkRisorse(linkRisorse).slice(0, 160);
    this.cloudState.linkRisorse = clean;
    this.cloudState.linkRisorseUpdatedAt = ts;
    salvaLinkRisorse(clean, ts, { dispatchEvent: true });
    this.send('UPDATE_LINK_RISORSE', { linkRisorse: clean, updatedAt: ts });
    if (this.firebaseSession.isAuthorized) {
      this.publishRaspberryBoardNow(undefined, true).catch(() => {});
    }
  }

  public syncServicePhoneMissionCopy(
    telefoni: TelefonoServizioProfile[],
    missione: any | null,
    tempi?: any
  ) {
    if (!this.firebaseSession.isAuthorized) return;
    const list = Array.isArray(telefoni) && telefoni.length > 0 ? telefoni : getTelefoniServizio();
    if (list.length === 0) return;
    syncServicePhoneMissionCopyFirestore(list, missione, tempi).catch(() => {});
  }

  public syncAssembleeSondaggi(convocazioni: any[], sondaggi: any[], updatedAt?: number, notifica?: NotificaBachecaRecord) {
    const ts = typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : Date.now();
    const cleanConv = Array.isArray(convocazioni) ? convocazioni.slice(0, 50) : [];
    const cleanSond = Array.isArray(sondaggi) ? sondaggi.slice(0, 60) : [];
    this.cloudState.convocazioniAssemblee = cleanConv;
    this.cloudState.sondaggiRapidi = cleanSond;
    this.cloudState.assembleeSondaggiUpdatedAt = ts;
    if (!this.firebaseSession.isAuthorized && (cleanConv.length > 0 || cleanSond.length > 0)) {
      this.submitVolunteerOp('assemblea_voto', {
        convocazioni: cleanConv.slice(0, 6),
        sondaggi: cleanSond.slice(0, 8),
      }).catch(() => {});
    }
    this.send('UPDATE_ASSEMBLEE_SONDAGGI', { convocazioni: cleanConv, sondaggi: cleanSond, updatedAt: ts });
    if (notifica) {
      this.send('NOTIFICA_BACHECA', { notifica });
    }
  }

  public async publishPublicCourse(corso: any, auleCatalogo?: any[]): Promise<boolean> {
    if (!corso || !corso.linkTimbraturaEsterniToken) return false;
    const targetAula = risolviTargetAulaDidattica(corso, null, auleCatalogo);
    const lezioniPub = Array.isArray(corso.lezioni)
      ? corso.lezioni.map((l: any) => {
          const aulaLez = risolviTargetAulaDidattica(corso, l, auleCatalogo);
          return {
            id: String(l.id || ''),
            data: String(l.data || ''),
            orarioInizio: String(l.orarioInizio || ''),
            orarioFine: String(l.orarioFine || ''),
            argomento: String(l.argomento || ''),
            aulaNome: aulaLez.nome,
            aulaIndirizzo: aulaLez.indirizzo,
            coordinate: aulaLez.coordinate,
            raggioMetri: aulaLez.raggioMetri,
          };
        })
      : [];

    const payload: Omit<PublicCourseDoc, 'updatedByUid' | 'createdAt' | 'updatedAt'> = {
      tokenId: String(corso.linkTimbraturaEsterniToken),
      corsoId: String(corso.id || ''),
      titolo: String(corso.titolo || 'Corso di Formazione'),
      categoria: String(corso.categoria || 'Formazione'),
      dataInizio: String(corso.dataInizio || ''),
      dataFine: String(corso.dataFine || ''),
      oreTotaliRichieste: Number(corso.oreTotaliRichieste) || 0,
      aulaNome: targetAula.nome,
      aulaIndirizzo: targetAula.indirizzo,
      coordinate: targetAula.coordinate,
      raggioMetri: targetAula.raggioMetri,
      lezioni: lezioniPub,
      attivo: Boolean(corso.linkTimbraturaEsterniAttivo !== false && corso.stato !== 'Annullato'),
    };

    let okFs = false;
    try {
      okFs = await publishPublicCourseFirestore(payload);
    } catch {}

    let okHttp = false;
    if (!this.isServerlessStaticHost()) {
      try {
        const res = await fetch(`${this.getApiBaseUrl()}/api/public-course`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        okHttp = res.ok;
      } catch {}
    }
    return okFs || okHttp;
  }

  public async readPublicCourse(tokenId: string): Promise<PublicCourseDoc | null> {
    const cleanToken = String(tokenId || '').trim();
    if (!cleanToken) return null;
    try {
      const fsRes = await readPublicCourseFromServer(cleanToken);
      if (fsRes.exists && fsRes.data) return fsRes.data;
    } catch {}
    if (!this.isServerlessStaticHost()) {
      try {
        const res = await fetch(`${this.getApiBaseUrl()}/api/public-course/${encodeURIComponent(cleanToken)}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.course) return json.course as PublicCourseDoc;
        }
      } catch {}
    }
    return null;
  }

  public async submitCourseGuestCheckin(input: {
    tokenId: string;
    corsoId: string;
    lezioneId?: string;
    nome: string;
    cognome: string;
    telefono: string;
    tipo: 'entrata' | 'uscita';
    dataOra: string;
    aulaNome: string;
    distanzaMetri: number;
  }): Promise<{ ok: boolean; error?: string }> {
    let okFs = false;
    let lastError = '';
    try {
      const resFs = await submitCourseGuestCheckinFirestore(input);
      okFs = resFs.ok;
      if (!resFs.ok && resFs.error) lastError = resFs.error;
    } catch (e: any) {
      lastError = e?.message || '';
    }

    let okHttp = false;
    if (!this.isServerlessStaticHost()) {
      try {
        const res = await fetch(`${this.getApiBaseUrl()}/api/public-course-checkin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        okHttp = res.ok;
      } catch {}
    }
    if (okFs || okHttp) {
      return { ok: true };
    }
    return { ok: false, error: lastError || 'Impossibile registrare la timbratura in questo momento.' };
  }

  public listenPendingCourseGuestCheckins(
    onItems: (items: CourseGuestCheckinRecord[]) => void
  ): () => void {
    const unsubs: Array<() => void> = [];
    if (this.firebaseSession.isAuthorized) {
      try {
        unsubs.push(listenPendingCourseGuestCheckinsFirestore(onItems));
      } catch {}
    }
    let timer: any = null;
    if (!this.isServerlessStaticHost()) {
      const poll = async () => {
        try {
          const res = await fetch(`${this.getApiBaseUrl()}/api/public-course-checkins`, { cache: 'no-store' });
          if (res.ok) {
            const json = await res.json();
            if (Array.isArray(json?.items) && json.items.length > 0) {
              onItems(json.items as CourseGuestCheckinRecord[]);
            }
          }
        } catch {}
      };
      poll();
      timer = setInterval(poll, 12000);
    }
    return () => {
      unsubs.forEach((u) => {
        try { u(); } catch {}
      });
      if (timer) clearInterval(timer);
    };
  }

  public async markCourseGuestCheckinApplied(checkinId: string): Promise<void> {
    if (!checkinId) return;
    markCourseGuestCheckinAppliedFirestore(checkinId).catch(() => {});
    if (!this.isServerlessStaticHost()) {
      try {
        fetch(`${this.getApiBaseUrl()}/api/public-course-checkins/ack`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ checkinId }),
        }).catch(() => {});
      } catch {}
    }
  }

  public syncRubricaNumeriUtili(rubrica: any[]) {
    const updatedAt = getRubricaNumeriUtiliUpdatedAt() || Date.now();
    this.send('UPDATE_RUBRICA_NUMERI_UTILI', { rubrica, updatedAt });
    if (!this.isServerlessStaticHost()) {
      try {
        const baseUrl = this.getApiBaseUrl();
        fetch(`${baseUrl}/api/rubrica-numeri-utili`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rubrica, updatedAt }),
          cache: 'no-store',
        }).catch(() => {});
      } catch {}
    }
  }

  public syncSollecitoFirmaPin(sollecitoFirmaPin: any) {
    if (!sollecitoFirmaPin) return;
    this.cloudState.sollecitoFirmaPin = sollecitoFirmaPin;
    this.send('SYNC_SOLLECITO_FIRMA_PIN', { sollecitoFirmaPin });
  }
}

export const realtime = new RealtimeService();
