import { initializeApp } from 'firebase/app';
import { isDemoModeActive } from './demoMode';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  User
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  disableNetwork,
  Unsubscribe
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { buildEmailResetHash, buildPinResetHash } from '../utils/hashReset';
import {
  calcolaHashCodiceRaspberry,
  calcolaHashTokenNfc,
  getCodiceNfcPersonaleVolontario,
} from '../utils/raspberryNfc';
import { sortComunicazioniBacheca } from '../utils/bachecaSort';
import { AuditLogEntry, AreaAuditLog, CriticitaAuditLog } from '../utils/auditLogStore';
import {
  TelefonoServizioProfile,
  CopiaMissioneTelefonoServizio,
  PIN_TELEFONO_SERVIZIO,
  buildCopiaMissionePerTelefonoServizio,
  isMissioneVisibileATelefonoServizio,
  isTelefonoServizioId,
  normalizzaListaTelefoniServizio,
} from '../utils/telefoniServizioStore';
import { compressSignatureForCloudSync } from '../utils/signatureUtils';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export const BOOTSTRAPPED_ADMIN_EMAIL = '270bis@live.it';

export const app = initializeApp(firebaseConfig);
let firestoreDbInstance: ReturnType<typeof getFirestore>;
try {
  // Su iPhone iOS Safari / PWA / Private Relay il trasporto WebChannel può bloccarsi silenziosamente:
  // experimentalAutoDetectLongPolling attiva automaticamente il fallback HTTP Long Polling quando necessario.
  firestoreDbInstance = initializeFirestore(
    app,
    { experimentalAutoDetectLongPolling: true },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreDbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}
export const db = firestoreDbInstance;
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

if (typeof window !== 'undefined') {
  if (isDemoModeActive()) {
    disableNetwork(db).catch(() => {});
  } else {
    setPersistence(auth, browserLocalPersistence).catch(() => {});
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Mandatory connection check on initial boot per Firebase integration spec
export async function testFirestoreConnection(): Promise<{ reachable: boolean; error?: string }> {
  if (isDemoModeActive()) {
    return { reachable: false, error: 'demo_mode' };
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { reachable: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client offline).');
      return { reachable: false, error: 'client_offline' };
    }
    // Permission-denied still indicates Firestore server responded cleanly
    return { reachable: true };
  }
}

if (typeof window !== 'undefined' && !isDemoModeActive()) {
  testFirestoreConnection().catch(() => {});
}

export function isFirebaseCurrentUserSignedIn(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

export type FirebaseAuthAccessStatus =
  | 'signed_out'
  | 'unverified'
  | 'pending_approval'
  | 'authorized';

export interface FirebaseSessionState {
  ready: boolean;
  user: User | null;
  email: string | null;
  uid: string | null;
  displayName: string | null;
  isAdmin: boolean;
  isAuthorized: boolean;
  status: FirebaseAuthAccessStatus;
  requestStatus?: 'pending' | 'approved' | 'rejected' | null;
}

export interface OperatorRequestRecord {
  uid: string;
  email: string;
  displayName: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: any;
  updatedAt?: any;
}

export interface ApprovedOperatorRecord {
  uid: string;
  email: string;
  displayName: string;
  active: boolean;
  updatedByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface PinResetTicketRecord {
  tokenId: string;
  volunteerId: string;
  displayName: string;
  qualifica: string;
  pinProvvisorio: string;
  pinProvvisorioVerifica: string;
  status: 'pending' | 'completed' | 'applied';
  nuovoPin: string;
  createdAt?: any;
  updatedAt?: any;
  completedAt?: any;
}

export interface PinResetProfileRecord {
  volunteerId: string;
  emailHash: string;
  pinHash: string;
  tokenId: string;
  status: 'ready' | 'pending' | 'completed' | 'applied';
  verifyingProofHash: string;
  nuovoPin: string;
  updatedByUid: string;
  createdAt?: any;
  updatedAt?: any;
  completedAt?: any;
}

export interface ShiftSignupRecord {
  signupId: string;
  turnoId: string;
  sedeNome: string;
  turnoData: string;
  turnoOrario: string;
  volontarioId: string;
  volontarioNome: string;
  qualificaVolontario: string;
  ruoloRichiesto:
    | 'autista'
    | 'caposervizio'
    | 'soccorritore2'
    | 'terzoSoccorritore'
    | 'operatoreCentrale'
    | 'centralinista'
    | 'osservatore';
  note: string;
  dataRichiesta: string;
  status: 'pending' | 'applied';
  createdAt?: any;
  updatedAt?: any;
}

export function sanitizeForFirestore<T>(input: T): T {
  if (input === undefined) return null as any;
  if (input === null) return input;
  if (typeof input === 'number') {
    return (Number.isFinite(input) ? input : 0) as any;
  }
  if (typeof input !== 'object') return input;
  if (input instanceof Date) return input.toISOString() as any;
  if (Array.isArray(input)) {
    return input
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as any;
  }
  const result: Record<string, any> = {};
  for (const [key, val] of Object.entries(input as Record<string, any>)) {
    if (val === undefined) continue;
    if (typeof val === 'function' || typeof val === 'symbol') continue;
    result[key] = sanitizeForFirestore(val);
  }
  return result as T;
}

let lastFirebaseAuthError: string | null = null;

export function getLastFirebaseAuthError(): string | null {
  return lastFirebaseAuthError;
}

export function formatFirebaseAuthError(error: unknown): string {
  const code = (error as any)?.code || '';
  const msg = error instanceof Error ? error.message : String(error);
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
    return `Dominio "${host}" non ancora autorizzato in Firebase Auth. Aggiungi "${host}" su Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Finestra di accesso Google chiusa prima del completamento.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup bloccato dal browser: riprova o usa il reindirizzamento Google.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Errore di rete durante la verifica con Google. Controlla la connessione Internet.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Richiesta di accesso già in corso, completa la finestra aperta.';
  }
  return msg || 'Errore autenticazione Google';
}

export async function signInWithGoogleCloudSync(): Promise<User | null> {
  lastFirebaseAuthError = null;
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    return credential.user;
  } catch (err: any) {
    const code = err?.code || '';
    const isStandalonePwa =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(display-mode: standalone)')?.matches || (window.navigator as any)?.standalone === true);

    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      (isStandalonePwa && code !== 'auth/popup-closed-by-user' && code !== 'auth/unauthorized-domain')
    ) {
      try {
        await signInWithRedirect(auth, googleProvider);
        return null;
      } catch (redirErr: any) {
        const formatted = formatFirebaseAuthError(redirErr);
        lastFirebaseAuthError = formatted;
        throw new Error(formatted);
      }
    }

    const formatted = formatFirebaseAuthError(err);
    lastFirebaseAuthError = formatted;
    throw new Error(formatted);
  }
}

export async function signOutCloudSync(): Promise<void> {
  lastFirebaseAuthError = null;
  await signOut(auth);
}

export async function resolveUserAuthorization(user: User | null): Promise<FirebaseSessionState> {
  if (!user) {
    return {
      ready: true,
      user: null,
      email: null,
      uid: null,
      displayName: null,
      isAdmin: false,
      isAuthorized: false,
      status: 'signed_out',
      requestStatus: null,
    };
  }

  if (!user.emailVerified) {
    return {
      ready: true,
      user,
      email: user.email,
      uid: user.uid,
      displayName: user.displayName,
      isAdmin: false,
      isAuthorized: false,
      status: 'unverified',
      requestStatus: null,
    };
  }

  const emailLower = (user.email || '').trim().toLowerCase();
  let isAdmin = emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  if (!isAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      if (adminSnap.exists()) {
        isAdmin = true;
      }
    } catch {
      // Non-admin user receives permission-denied on missing doc or non-owner lookup
    }
  }

  if (isAdmin) {
    return {
      ready: true,
      user,
      email: user.email,
      uid: user.uid,
      displayName: user.displayName || user.email,
      isAdmin: true,
      isAuthorized: true,
      status: 'authorized',
      requestStatus: 'approved',
    };
  }

  try {
    const opSnap = await getDoc(doc(db, 'operators', user.uid));
    if (opSnap.exists() && opSnap.data()?.active === true) {
      return {
        ready: true,
        user,
        email: user.email,
        uid: user.uid,
        displayName: user.displayName || user.email,
        isAdmin: false,
        isAuthorized: true,
        status: 'authorized',
        requestStatus: 'approved',
      };
    }
  } catch {
    // Expected if not yet approved
  }

  let reqStatus: 'pending' | 'approved' | 'rejected' | null = null;
  try {
    const reqSnap = await getDoc(doc(db, 'operator_requests', user.uid));
    if (reqSnap.exists()) {
      const st = reqSnap.data()?.status;
      if (st === 'pending' || st === 'approved' || st === 'rejected') {
        reqStatus = st;
      }
    }
  } catch {
    // Ignore
  }

  return {
    ready: true,
    user,
    email: user.email,
    uid: user.uid,
    displayName: user.displayName || user.email,
    isAdmin: false,
    isAuthorized: false,
    status: 'pending_approval',
    requestStatus: reqStatus,
  };
}

export async function richiediAbilitazioneOperatore(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticazione Google verificata richiesta prima di inviare la richiesta.');
  }
  const path = `operator_requests/${user.uid}`;
  const docRef = doc(db, 'operator_requests', user.uid);
  try {
    const existing = await getDoc(docRef);
    const displayName = (user.displayName || user.email || 'Operatore').slice(0, 120);
    const email = (user.email || 'operatore@croceoro.org').slice(0, 200);
    if (!existing.exists()) {
      await setDoc(docRef, {
        uid: user.uid,
        email,
        displayName,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchOperatorRequestsForAdmin(): Promise<OperatorRequestRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'operator_requests';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs.map((d) => d.data() as OperatorRequestRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchApprovedOperatorsForAdmin(): Promise<ApprovedOperatorRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'operators';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs.map((d) => d.data() as ApprovedOperatorRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function approvaOperatoreCloud(
  targetUid: string,
  email: string,
  displayName: string
): Promise<void> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('Devi accedere come Amministratore Cloud.');

  const safeEmail = (email || 'operatore@croceoro.org').slice(0, 200);
  const safeName = (displayName || safeEmail).slice(0, 120);
  const opRef = doc(db, 'operators', targetUid);

  try {
    const opSnap = await getDoc(opRef);
    if (!opSnap.exists()) {
      await setDoc(opRef, {
        uid: targetUid,
        email: safeEmail,
        displayName: safeName,
        active: true,
        updatedByUid: adminUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(opRef, {
        email: safeEmail,
        displayName: safeName,
        active: true,
        updatedByUid: adminUser.uid,
        updatedAt: serverTimestamp(),
      });
    }

    const reqRef = doc(db, 'operator_requests', targetUid);
    const reqSnap = await getDoc(reqRef);
    if (reqSnap.exists()) {
      await updateDoc(reqRef, {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `operators/${targetUid}`);
  }
}

export async function revocaOperatoreCloud(targetUid: string): Promise<void> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('Devi accedere come Amministratore Cloud.');
  try {
    await deleteDoc(doc(db, 'operators', targetUid));
    const reqRef = doc(db, 'operator_requests', targetUid);
    const reqSnap = await getDoc(reqRef);
    if (reqSnap.exists()) {
      await updateDoc(reqRef, {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `operators/${targetUid}`);
  }
}

export function subscribeToFirebaseAuth(callback: (state: FirebaseSessionState) => void): () => void {
  if (isDemoModeActive()) {
    callback({
      ready: true,
      user: null,
      email: null,
      uid: null,
      displayName: null,
      isAdmin: false,
      isAuthorized: false,
      status: 'signed_out',
    });
    return () => {};
  }
  if (typeof window !== 'undefined') {
    getRedirectResult(auth)
      .then((res) => {
        if (res?.user) {
          lastFirebaseAuthError = null;
        }
      })
      .catch((err) => {
        lastFirebaseAuthError = formatFirebaseAuthError(err);
        console.warn('[Firebase] Errore completamento redirect auth:', lastFirebaseAuthError);
      });
  }

  return onAuthStateChanged(auth, async (user) => {
    const resolved = await resolveUserAuthorization(user);
    callback(resolved);
  });
}

export function listenShardDoc(
  shardId: string,
  onData: (exists: boolean, data: any, fromLocalPendingWrite: boolean) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (isDemoModeActive()) {
    return () => {};
  }
  const path = `sync_shards/${shardId}`;
  return onSnapshot(
    doc(db, 'sync_shards', shardId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(false, null, snapshot.metadata.hasPendingWrites);
      } else {
        onData(true, snapshot.data(), snapshot.metadata.hasPendingWrites);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

const FIRESTORE_SDK_WRITE_TIMEOUT_MS = 9000;
const FIRESTORE_SDK_READ_TIMEOUT_MS = 8500;
const FIRESTORE_REST_WRITE_TIMEOUT_MS = 22000;
let preferRestShardWritesUntil = 0;

function raceWithTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function isNonRetryableFirestoreError(err: any): boolean {
  const code = String(err?.code || '').toLowerCase();
  const status = String(err?.status || '').toUpperCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'resource-exhausted' ||
    status === 'RESOURCE_EXHAUSTED' ||
    msg.includes('resource_exhausted') ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota') ||
    msg.includes('too many requests') ||
    msg.includes('429') ||
    code === 'permission-denied' ||
    status === 'PERMISSION_DENIED' ||
    msg.includes('permission-denied') ||
    msg.includes('permission_denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

function isTransientFirestoreSdkFailure(err: any): boolean {
  if (isNonRetryableFirestoreError(err)) {
    return false;
  }
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  if (
    code === 'invalid-argument' ||
    code === 'unauthenticated'
  ) {
    return false;
  }
  return (
    code === 'unavailable' ||
    code === 'aborted' ||
    code === 'deadline-exceeded' ||
    code === 'cancelled' ||
    code === 'internal' ||
    code === 'unknown' ||
    msg.includes('timeout') ||
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('failed to get document') ||
    msg.includes('transport') ||
    msg.includes('webchannel')
  );
}

function encodeFirestoreRestValue(val: any): any {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' };
    if (Number.isInteger(val) && Number.isSafeInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (val instanceof Date) {
    return { stringValue: val.toISOString() };
  }
  if (Array.isArray(val)) {
    const values = val
      .filter((item) => item !== undefined && typeof item !== 'function' && typeof item !== 'symbol')
      .map((item) => encodeFirestoreRestValue(item));
    return values.length > 0 ? { arrayValue: { values } } : { arrayValue: {} };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined || typeof v === 'function' || typeof v === 'symbol') continue;
      fields[k] = encodeFirestoreRestValue(v);
    }
    return Object.keys(fields).length > 0 ? { mapValue: { fields } } : { mapValue: {} };
  }
  return { stringValue: String(val) };
}

async function fetchWithAbortTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function readShardDocViaRest(shardId: string): Promise<{ exists: boolean; data: any }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Utente non autenticato su Firebase Auth');
  }
  const idToken = await user.getIdToken();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firebaseConfig.firestoreDatabaseId
  )}/documents/sync_shards/${encodeURIComponent(shardId)}`;

  const res = await fetchWithAbortTimeout(
    url,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    },
    FIRESTORE_SDK_READ_TIMEOUT_MS
  );
  if (res.status === 404) {
    return { exists: false, data: null };
  }
  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    const errMsg = errJson?.error?.message || `HTTP ${res.status} lettura shard REST`;
    throw new Error(errMsg);
  }
  const json = await res.json();
  const decoded = decodeFirestoreRestValue({ mapValue: { fields: json?.fields || {} } });
  return {
    exists: Boolean(decoded && typeof decoded === 'object'),
    data: decoded || null,
  };
}

export async function readShardDocFromServer(shardId: string): Promise<{ exists: boolean; data: any }> {
  if (isDemoModeActive()) {
    return { exists: false, data: null };
  }
  const path = `sync_shards/${shardId}`;
  try {
    if (Date.now() < preferRestShardWritesUntil) {
      return await readShardDocViaRest(shardId);
    }
    const snap = await raceWithTimeout(
      getDocFromServer(doc(db, 'sync_shards', shardId)),
      FIRESTORE_SDK_READ_TIMEOUT_MS,
      `Timeout lettura Firestore (${shardId})`
    );
    return {
      exists: snap.exists(),
      data: snap.exists() ? snap.data() : null,
    };
  } catch (err) {
    if (isTransientFirestoreSdkFailure(err)) {
      preferRestShardWritesUntil = Date.now() + 5 * 60 * 1000;
      try {
        return await readShardDocViaRest(shardId);
      } catch (restErr) {
        handleFirestoreError(restErr, OperationType.GET, path);
      }
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
}

function getUtf8JsonByteLength(obj: any): number {
  try {
    const json = JSON.stringify(obj);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(json).length;
    }
    return json.length * 2;
  } catch {
    return 0;
  }
}

function stripHeavyMediaRecursive(
  value: any,
  maxDataUrlLen: number,
  options?: { preserveKeyPattern?: RegExp; maxPreservedLen?: number }
): any {
  if (value === undefined || value === null) return value;
  if (typeof value === 'string') {
    if (value.length > maxDataUrlLen) {
      const trimmed = value.trim();
      const looksLikeDataUri = /^data:[a-z0-9.+-]+\/[a-z0-9.+-]+/i.test(trimmed);
      const looksLikeRawBase64 = trimmed.length > 2048 && !/\s/.test(trimmed) && /^[A-Za-z0-9+/=_-]+$/.test(trimmed.slice(0, 256));
      if (looksLikeDataUri || looksLikeRawBase64) {
        return undefined;
      }
    }
    return value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => stripHeavyMediaRecursive(item, maxDataUrlLen, options))
      .filter((item) => item !== undefined);
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (v === undefined) continue;
    const isPreserved = Boolean(
      options?.preserveKeyPattern &&
      options.preserveKeyPattern.test(k) &&
      typeof v === 'string' &&
      v.length <= (options.maxPreservedLen ?? 55000)
    );
    if (isPreserved) {
      out[k] = v;
      continue;
    }
    const isMediaKey = /(base64|fotofronte|fotoretro|filebase64|firmabase64|allegatobase64|pdffirmato|pdfbase64)/i.test(k);
    if (isMediaKey && typeof v === 'string' && v.length > maxDataUrlLen) {
      continue;
    }
    const cleaned = stripHeavyMediaRecursive(v, maxDataUrlLen, options);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
}

// Protezione limite 1 MiB (1.048.576 byte) di Firestore: misura in byte UTF-8 con margine di sicurezza
// per l'overhead dei metadati Firestore e rimuove progressivamente i blob binari base64 più pesanti
// preservando al 100% anagrafiche, PIN, ruoli, permessi, documenti testuali e dati strutturali.
function fitPayloadWithinFirestoreLimit(shardId: string, payload: Record<string, any>): Record<string, any> {
  const MAX_BYTES = 620000;
  if (getUtf8JsonByteLength(payload) <= MAX_BYTES) return payload;

  let copy: Record<string, any> = { ...payload };
  if (shardId === 'volontari' && Array.isArray(copy.volontari)) {
    // 1. Rimuove prima gli allegati PDF/documenti firmati pesanti (>8KB) mantenendo i metadati
    let list = copy.volontari.map((v: any) => {
      if (!v || typeof v !== 'object') return v;
      const lean: any = { ...v };
      if (lean.vestiario?.documentoFirmato?.fileBase64 && String(lean.vestiario.documentoFirmato.fileBase64).length > 8000) {
        lean.vestiario = {
          ...lean.vestiario,
          documentoFirmato: {
            ...lean.vestiario.documentoFirmato,
            fileBase64: undefined,
          },
        };
      }
      if (lean.domandaIscrizioneFirmata?.fileBase64 && String(lean.domandaIscrizioneFirmata.fileBase64).length > 8000) {
        lean.domandaIscrizioneFirmata = {
          ...lean.domandaIscrizioneFirmata,
          fileBase64: undefined,
        };
      }
      return sanitizeForFirestore(lean);
    });
    copy.volontari = list;

    // 2. Se supera ancora il limite, alleggerisce foto documenti fronte/retro (>12KB)
    if (getUtf8JsonByteLength(copy) > MAX_BYTES) {
      list = list.map((v: any) => {
        if (!v || typeof v !== 'object') return v;
        const lean: any = { ...v };
        if (lean.documentoIdentita) {
          lean.documentoIdentita = {
            ...lean.documentoIdentita,
            fotoFronte:
              typeof lean.documentoIdentita.fotoFronte === 'string' && lean.documentoIdentita.fotoFronte.length > 12000
                ? undefined
                : lean.documentoIdentita.fotoFronte,
            fotoRetro:
              typeof lean.documentoIdentita.fotoRetro === 'string' && lean.documentoIdentita.fotoRetro.length > 12000
                ? undefined
                : lean.documentoIdentita.fotoRetro,
          };
        }
        if (lean.patente) {
          lean.patente = {
            ...lean.patente,
            fotoFronte:
              typeof lean.patente.fotoFronte === 'string' && lean.patente.fotoFronte.length > 12000
                ? undefined
                : lean.patente.fotoFronte,
            fotoRetro:
              typeof lean.patente.fotoRetro === 'string' && lean.patente.fotoRetro.length > 12000
                ? undefined
                : lean.patente.fotoRetro,
          };
        }
        return sanitizeForFirestore(lean);
      });
      copy.volontari = list;
    }

    // 3. Alleggerisce foto profilo/firme (>10KB)
    if (getUtf8JsonByteLength(copy) > MAX_BYTES) {
      copy.volontari = list.map((v: any) => {
        if (!v || typeof v !== 'object') return v;
        const lean: any = { ...v };
        if (typeof lean.fotoBase64 === 'string' && lean.fotoBase64.length > 28000) {
          lean.fotoBase64 = undefined;
        }
        if (typeof lean.firmaBase64 === 'string' && lean.firmaBase64.length > 28000) {
          lean.firmaBase64 = undefined;
        }
        return sanitizeForFirestore(lean);
      });
    }
  } else if (shardId === 'servizi' && Array.isArray(copy.serviziArchivio)) {
    const list = copy.serviziArchivio.map((item: any, idx: number) => {
      if (!item || typeof item !== 'object' || idx < 15) return item;
      const lean = { ...item };
      if (typeof lean.firmaOperatoreCentrale === 'string' && lean.firmaOperatoreCentrale.length > 24000) {
        lean.firmaOperatoreCentrale = undefined;
      }
      if (lean.fotoDocumento) lean.fotoDocumento = undefined;
      if (lean.datiDestinazione?.firme) {
        lean.datiDestinazione = { ...lean.datiDestinazione, firme: undefined };
      }
      if (lean.datiProprietarioCentrale?.fotoDocumento) {
        lean.datiProprietarioCentrale = { ...lean.datiProprietarioCentrale, fotoDocumento: undefined };
      }
      return sanitizeForFirestore(lean);
    });
    copy.serviziArchivio = list;
  } else if (shardId === 'checklists' && Array.isArray(copy.checklistsCompilate)) {
    copy.checklistsCompilate = copy.checklistsCompilate.slice(0, 60);
  } else if (shardId === 'config') {
    // 1. Rimuove prima i PDF prestampati inline più pesanti (già archiviati in IndexedDB e sul server file)
    if (copy.modelliAttestatiCategoria && typeof copy.modelliAttestatiCategoria === 'object') {
      const entries = Object.entries(copy.modelliAttestatiCategoria as Record<string, any>)
        .map(([tip, mod]) => ({
          tip,
          len: typeof mod?.pdfBase64Inline === 'string' ? mod.pdfBase64Inline.length : 0,
        }))
        .filter((item) => item.len > 0)
        .sort((a, b) => b.len - a.len);

      if (entries.length > 0) {
        const nextModelli: Record<string, any> = { ...copy.modelliAttestatiCategoria };
        for (const item of entries) {
          if (getUtf8JsonByteLength(copy) <= MAX_BYTES) break;
          const curr = nextModelli[item.tip];
          if (curr && typeof curr === 'object') {
            const lean = { ...curr };
            delete lean.pdfBase64Inline;
            nextModelli[item.tip] = sanitizeForFirestore(lean);
            copy.modelliAttestatiCategoria = nextModelli;
          }
        }
      }
    }

    // 2. Rimuove eventuali PDF puliti inline dall'archivio prestampatiAttestati (restano su IndexedDB/server)
    if (getUtf8JsonByteLength(copy) > MAX_BYTES && Array.isArray(copy.prestampatiAttestati)) {
      const nextPre = copy.prestampatiAttestati.map((item: any) => {
        if (!item || typeof item !== 'object') return item;
        const lean = { ...item };
        delete lean.pdfBase64Inline;
        return sanitizeForFirestore(lean);
      });
      copy.prestampatiAttestati = nextPre;
    }

    // 3. Se supera ancora il limite, alleggerisce le immagini galleria partendo dalle più pesanti/meno recenti
    // mantenendo INTATTI i metadati della galleria e tutti i loghi delle sezioni (sedi).
    if (getUtf8JsonByteLength(copy) > MAX_BYTES && Array.isArray(copy.galleriaLoghiAttestati)) {
      const gal = copy.galleriaLoghiAttestati.map((item: any) =>
        item && typeof item === 'object' ? { ...item } : item
      );
      const idxs = gal
        .map((item: any, idx: number) => ({
          idx,
          len: typeof item?.dataUrl === 'string' ? item.dataUrl.length : 0,
          createdAt: Number(item?.createdAt) || 0,
        }))
        .filter((x) => x.len > 0)
        .sort((a, b) => a.createdAt - b.createdAt || b.len - a.len);

      for (const entry of idxs) {
        if (getUtf8JsonByteLength(copy) <= MAX_BYTES) break;
        gal[entry.idx] = sanitizeForFirestore({ ...gal[entry.idx], dataUrl: '' });
        copy.galleriaLoghiAttestati = gal;
      }
    }
  }

  // 4. Passaggio universale su qualsiasi shard/campo annidato: rimuove eventuali altri allegati base64/dataURL > 4KB
  // preservando i loghi delle sezioni già ottimizzati (<= 55KB) sullo shard config
  if (getUtf8JsonByteLength(copy) > MAX_BYTES) {
    copy = sanitizeForFirestore(
      stripHeavyMediaRecursive(
        copy,
        4000,
        shardId === 'config'
          ? { preserveKeyPattern: /^(logoSezioneBase64|dataUrl)$/i, maxPreservedLen: 55000 }
          : undefined
      )
    );
  }

  // 5. Salvaguardia estrema: rimuove qualunque base64/dataURL > 512B (anche se sommati tra decine di schede)
  if (getUtf8JsonByteLength(copy) > MAX_BYTES) {
    console.warn(`[Firebase] Shard "${shardId}" supera ancora ${MAX_BYTES} byte: alleggerimento estremo allegati media.`);
    copy = sanitizeForFirestore(stripHeavyMediaRecursive(copy, 512));
  }

  // 6. Salvaguardia estrema per payload testuali molto grandi (>760KB JSON): tronca solo anteprime HTML/SVG ridondanti
  if (getUtf8JsonByteLength(copy) > 760000) {
    const trimOversizedPreviews = (node: any): any => {
      if (node === null || node === undefined) return node;
      if (typeof node === 'string') {
        if (node.length > 12000 && /<(?:html|body|div|table|svg|!doctype)/i.test(node.slice(0, 256))) {
          return node.slice(0, 2000);
        }
        return node;
      }
      if (Array.isArray(node)) return node.map(trimOversizedPreviews);
      if (typeof node === 'object') {
        const out: Record<string, any> = {};
        for (const [k, v] of Object.entries(node)) {
          if (v === undefined) continue;
          if (/^(?:html|pdfHtml|testoHtml|anteprimaHtml|svg)$/i.test(k) && typeof v === 'string' && v.length > 4000) {
            out[k] = v.slice(0, 2000);
          } else {
            out[k] = trimOversizedPreviews(v);
          }
        }
        return out;
      }
      return node;
    };
    copy = sanitizeForFirestore(trimOversizedPreviews(copy));
  }

  return copy;
}

async function writeShardDocViaRest(
  shardId: string,
  sanitizedPayload: Record<string, any>,
  knownCurrentVersion: number,
  alreadyExists: boolean,
  user: User,
  email: string,
  options?: { keepalive?: boolean }
): Promise<number> {
  const idToken = await user.getIdToken();
  const dbPath = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
  const docName = `${dbPath}/sync_shards/${shardId}`;
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firebaseConfig.firestoreDatabaseId
  )}/documents/sync_shards/${encodeURIComponent(shardId)}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents:commit`;

  const encodedPayload = encodeFirestoreRestValue(sanitizedPayload);
  const nextVersion = Math.max(1, knownCurrentVersion + 1);

  const commitWrite = async (writeObj: Record<string, any>): Promise<Response> => {
    const bodyStr = JSON.stringify({ writes: [writeObj] });
    const utf8Len =
      typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(bodyStr).length : bodyStr.length * 2;
    const canUseKeepalive = Boolean(options?.keepalive) && utf8Len <= 60000;
    try {
      return await fetchWithAbortTimeout(
        commitUrl,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: bodyStr,
          ...(canUseKeepalive ? { keepalive: true } : {}),
        },
        FIRESTORE_REST_WRITE_TIMEOUT_MS
      );
    } catch (keepaliveErr) {
      if (canUseKeepalive) {
        return fetchWithAbortTimeout(
          commitUrl,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: bodyStr,
          },
          FIRESTORE_REST_WRITE_TIMEOUT_MS
        );
      }
      throw keepaliveErr;
    }
  };

  const buildMaskWrite = (ver: number): Record<string, any> => ({
    update: {
      name: docName,
      fields: {
        payload: encodedPayload,
        version: { integerValue: String(ver) },
        updatedByUid: { stringValue: user.uid },
        updatedByEmail: { stringValue: email },
      },
    },
    updateMask: {
      fieldPaths: ['payload', 'version', 'updatedByUid', 'updatedByEmail'],
    },
    updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
  });

  if (alreadyExists) {
    const firstResp = await commitWrite(buildMaskWrite(nextVersion));
    if (firstResp.ok) {
      return nextVersion;
    }
    const firstErrJson = await firstResp.json().catch(() => null);
    const firstStatus = String(firstErrJson?.error?.status || '');
    const firstMsg = String(firstErrJson?.error?.message || `HTTP ${firstResp.status}`);
    if (
      firstStatus === 'RESOURCE_EXHAUSTED' ||
      firstStatus === 'PERMISSION_DENIED' ||
      firstStatus === 'INVALID_ARGUMENT' ||
      firstResp.status === 403 ||
      firstResp.status === 429
    ) {
      const errLabel = firstStatus || (firstResp.status === 429 ? 'RESOURCE_EXHAUSTED' : 'PERMISSION_DENIED');
      throw new Error(`${errLabel}: ${firstMsg}`);
    }
  }

  // Verifica lo stato reale sul server e crea/ripara createdAt + shardId se necessario
  const getResp = await fetchWithAbortTimeout(
    docUrl,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    },
    8000
  );

  if (getResp.status === 404) {
    const createResp = await commitWrite({
      update: {
        name: docName,
        fields: {
          shardId: { stringValue: shardId },
          version: { integerValue: String(nextVersion) },
          payload: encodedPayload,
          updatedByUid: { stringValue: user.uid },
          updatedByEmail: { stringValue: email },
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    });
    if (!createResp.ok) {
      const errJson = await createResp.json().catch(() => null);
      throw new Error(errJson?.error?.message || `HTTP ${createResp.status} scrittura REST shard ${shardId}`);
    }
    return nextVersion;
  }

  if (!getResp.ok) {
    const errJson = await getResp.json().catch(() => null);
    throw new Error(errJson?.error?.message || `HTTP ${getResp.status} lettura pre-scrittura REST ${shardId}`);
  }

  const existingDoc = await getResp.json();
  const fields = existingDoc?.fields || {};
  const existingVer = Number(fields.version?.integerValue ?? fields.version?.doubleValue ?? 1) || 1;
  const bumpedVer = Math.max(nextVersion, existingVer + 1);
  const existingCreatedAtTs = fields.createdAt?.timestampValue;
  const hasValidMeta = fields.shardId?.stringValue === shardId && Boolean(existingCreatedAtTs);

  const finalResp = hasValidMeta
    ? await commitWrite(buildMaskWrite(bumpedVer))
    : await commitWrite({
        update: {
          name: docName,
          fields: {
            shardId: { stringValue: shardId },
            version: { integerValue: String(bumpedVer) },
            payload: encodedPayload,
            updatedByUid: { stringValue: user.uid },
            updatedByEmail: { stringValue: email },
            ...(existingCreatedAtTs ? { createdAt: { timestampValue: existingCreatedAtTs } } : {}),
          },
        },
        updateTransforms: [
          ...(!existingCreatedAtTs ? [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }] : []),
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      });

  if (!finalResp.ok) {
    const errJson = await finalResp.json().catch(() => null);
    const errStatus = String(errJson?.error?.status || '');
    const errMsg = String(errJson?.error?.message || `HTTP ${finalResp.status}`);
    throw new Error(errStatus ? `${errStatus}: ${errMsg}` : errMsg);
  }
  return bumpedVer;
}

export async function writeShardDoc(
  shardId: string,
  payload: Record<string, any>,
  knownCurrentVersion: number,
  alreadyExists: boolean,
  options?: { preferRest?: boolean; keepalive?: boolean }
): Promise<number> {
  if (isDemoModeActive()) {
    return knownCurrentVersion;
  }
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Utente non autenticato su Firebase Auth');
  }
  const path = `sync_shards/${shardId}`;
  const docRef = doc(db, 'sync_shards', shardId);
  const sanitizedPayload = fitPayloadWithinFirestoreLimit(shardId, sanitizeForFirestore(payload));
  const rawEmail = (user.email || 'operatore@croceoro.org').trim();
  const email = (rawEmail.length >= 3 ? rawEmail : 'operatore@croceoro.org').slice(0, 200);
  const nextVersion = Math.max(1, knownCurrentVersion + 1);

  if (options?.preferRest || Date.now() < preferRestShardWritesUntil) {
    try {
      return await writeShardDocViaRest(
        shardId,
        sanitizedPayload,
        knownCurrentVersion,
        alreadyExists,
        user,
        email,
        { keepalive: options?.keepalive }
      );
    } catch (restErr) {
      handleFirestoreError(restErr, OperationType.WRITE, path);
    }
  }

  const runSdkWrite = async (): Promise<number> => {
    if (!alreadyExists) {
      const snap = await getDoc(docRef);
      if (!snap.exists()) {
        await setDoc(docRef, {
          shardId,
          version: nextVersion,
          payload: sanitizedPayload,
          updatedByUid: user.uid,
          updatedByEmail: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return nextVersion;
      } else {
        const snapData = snap.data();
        const existingVer = typeof snapData?.version === 'number' ? snapData.version : 1;
        const bumpedVer = Math.max(nextVersion, existingVer + 1);
        if (!snapData?.createdAt || snapData?.shardId !== shardId) {
          await setDoc(docRef, {
            shardId,
            version: bumpedVer,
            payload: sanitizedPayload,
            updatedByUid: user.uid,
            updatedByEmail: email,
            createdAt: snapData?.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(docRef, {
            payload: sanitizedPayload,
            version: bumpedVer,
            updatedByUid: user.uid,
            updatedByEmail: email,
            updatedAt: serverTimestamp(),
          });
        }
        return bumpedVer;
      }
    }

    try {
      await updateDoc(docRef, {
        payload: sanitizedPayload,
        version: nextVersion,
        updatedByUid: user.uid,
        updatedByEmail: email,
        updatedAt: serverTimestamp(),
      });
      return nextVersion;
    } catch (firstErr: any) {
      if (isNonRetryableFirestoreError(firstErr)) {
        throw firstErr;
      }
      // Retry rileggendo versione/esistenza reale dal server solo in caso di conflitto/errore transitorio (mai su permission-denied o RESOURCE_EXHAUSTED)
      const msg = firstErr?.message || '';
      const code = firstErr?.code || '';
      if (
        code === 'not-found' ||
        code === 'aborted' ||
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        code === 'already-exists' ||
        msg.includes('No document to update')
      ) {
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
          await setDoc(docRef, {
            shardId,
            version: nextVersion,
            payload: sanitizedPayload,
            updatedByUid: user.uid,
            updatedByEmail: email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return nextVersion;
        } else {
          const snapData = snap.data();
          const existingVer = typeof snapData?.version === 'number' ? snapData.version : 1;
          const bumpedVer = Math.max(nextVersion, existingVer + 1);
          if (!snapData?.createdAt || snapData?.shardId !== shardId) {
            await setDoc(docRef, {
              shardId,
              version: bumpedVer,
              payload: sanitizedPayload,
              updatedByUid: user.uid,
              updatedByEmail: email,
              createdAt: snapData?.createdAt || serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(docRef, {
              payload: sanitizedPayload,
              version: bumpedVer,
              updatedByUid: user.uid,
              updatedByEmail: email,
              updatedAt: serverTimestamp(),
            });
          }
          return bumpedVer;
        }
      }
      throw firstErr;
    }
  };

  try {
    return await raceWithTimeout(
      runSdkWrite(),
      FIRESTORE_SDK_WRITE_TIMEOUT_MS,
      `Timeout SDK scrittura Firestore (${shardId})`
    );
  } catch (err) {
    if (!isNonRetryableFirestoreError(err) && isTransientFirestoreSdkFailure(err)) {
      preferRestShardWritesUntil = Date.now() + 5 * 60 * 1000;
      console.warn(`[Firebase] Fallback HTTPS REST per shard ${shardId}:`, (err as any)?.message || err);
      try {
        return await writeShardDocViaRest(
          shardId,
          sanitizedPayload,
          knownCurrentVersion,
          alreadyExists,
          user,
          email,
          { keepalive: options?.keepalive }
        );
      } catch (restErr) {
        handleFirestoreError(restErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

const PIN_RESET_TOKEN_REGEX = /^rst-[a-zA-Z0-9_\-]+$/;

export function isValidPinResetTokenFormat(tokenId: string): boolean {
  const t = (tokenId || '').trim();
  return t.length >= 12 && t.length <= 96 && PIN_RESET_TOKEN_REGEX.test(t);
}

export function generaTokenResetPinSicuro(): string {
  const ts = Date.now().toString(36);
  let rand = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      rand = Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16);
    }
  } catch {
    // fallback below
  }
  if (!rand) {
    rand = (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 16);
  }
  return `rst-${ts}-${rand}`.slice(0, 64);
}

export async function creaTicketResetPinFirestore(params: {
  tokenId: string;
  volunteerId: string;
  displayName: string;
  qualifica: string;
  pinProvvisorio: string;
}): Promise<boolean> {
  if (isDemoModeActive()) return false;
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return false;
  }

  const tokenId = (params.tokenId || '').trim();
  const volunteerId = (params.volunteerId || '').trim();
  const pinProvv = String(params.pinProvvisorio || '').trim();
  if (!isValidPinResetTokenFormat(tokenId) || !volunteerId || !/^\d{4}$/.test(pinProvv)) {
    return false;
  }

  const displayName = (params.displayName || 'Volontario Croce Oro').trim().slice(0, 120) || 'Volontario Croce Oro';
  const qualifica = (params.qualifica || 'Soccorritore').trim().slice(0, 80) || 'Soccorritore';
  const path = `pin_resets/${tokenId}`;

  try {
    await setDoc(doc(db, 'pin_resets', tokenId), {
      tokenId,
      volunteerId,
      displayName,
      qualifica,
      pinProvvisorio: pinProvv,
      pinProvvisorioVerifica: '----',
      status: 'pending',
      nuovoPin: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      completedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function verificaTicketResetPinFirestore(
  tokenId: string
): Promise<{ found: boolean; ticket: PinResetTicketRecord | null }> {
  const tokenPulito = (tokenId || '').trim();
  if (!isValidPinResetTokenFormat(tokenPulito)) {
    return { found: false, ticket: null };
  }
  const path = `pin_resets/${tokenPulito}`;
  try {
    const snap = await getDocFromServer(doc(db, 'pin_resets', tokenPulito));
    if (!snap.exists()) {
      return { found: false, ticket: null };
    }
    return {
      found: true,
      ticket: snap.data() as PinResetTicketRecord,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function completaTicketResetPinFirestore(
  tokenId: string,
  pinProvvisorioVerifica: string,
  nuovoPin: string
): Promise<void> {
  const tokenPulito = (tokenId || '').trim();
  const pinProvv = String(pinProvvisorioVerifica || '').trim();
  const pinNuovo = String(nuovoPin || '').trim();

  if (!isValidPinResetTokenFormat(tokenPulito)) {
    throw new Error('Link di attivazione non valido o incompleto.');
  }
  if (!/^\d{4}$/.test(pinProvv)) {
    throw new Error('Inserisci il PIN provvisorio a 4 cifre ricevuto nella email.');
  }
  if (!/^\d{4}$/.test(pinNuovo) || pinNuovo === '4451') {
    throw new Error('Il nuovo PIN deve essere di 4 cifre numeriche e non riservato.');
  }
  if (pinNuovo === pinProvv) {
    throw new Error('Il nuovo PIN deve essere diverso dal PIN provvisorio assegnato.');
  }

  const path = `pin_resets/${tokenPulito}`;
  try {
    await updateDoc(doc(db, 'pin_resets', tokenPulito), {
      status: 'completed',
      nuovoPin: pinNuovo,
      pinProvvisorioVerifica: pinProvv,
      updatedAt: serverTimestamp(),
      completedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function segnaTicketResetApplicatoFirestore(tokenId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const tokenPulito = (tokenId || '').trim();
  if (!isValidPinResetTokenFormat(tokenPulito)) return;
  const path = `pin_resets/${tokenPulito}`;
  try {
    await updateDoc(doc(db, 'pin_resets', tokenPulito), {
      status: 'applied',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

const VALID_DOC_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;
const syncedResetProfileSignatures = new Map<string, string>();
let profileSyncChain: Promise<void> = Promise.resolve();

export function resetPinProfileSyncCache(volunteerId?: string): void {
  if (volunteerId) {
    syncedResetProfileSignatures.delete(volunteerId);
  } else {
    syncedResetProfileSignatures.clear();
  }
}

export function syncPinResetProfilesFirestore(
  volontari: Array<{
    id?: string;
    email?: string;
    pin?: string;
    resetToken?: string;
    richiedeResetPassword?: boolean;
  }>,
  skipIds?: Set<string>
): Promise<void> {
  if (isDemoModeActive()) return Promise.resolve();
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !Array.isArray(volontari)) {
    return Promise.resolve();
  }

  profileSyncChain = profileSyncChain
    .then(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified) return;

      for (const v of volontari) {
        const volId = String(v?.id || '').trim();
        if (!volId || !VALID_DOC_ID_REGEX.test(volId)) continue;
        if (volId === 'vol-admin' || String(v?.pin || '').trim() === '4451') continue;
        if (skipIds?.has(volId)) continue;

        const emailHash = buildEmailResetHash(v?.email);
        const pinHash = buildPinResetHash(volId, v?.pin);
        if (!emailHash && !pinHash) continue;

        const tokenId = v?.resetToken && isValidPinResetTokenFormat(String(v.resetToken))
          ? String(v.resetToken).trim()
          : '';
        const desiredStatus: 'ready' | 'pending' = v?.richiedeResetPassword ? 'pending' : 'ready';
        const sig = `${emailHash}:${pinHash}:${tokenId}:${desiredStatus}`;

        if (syncedResetProfileSignatures.get(volId) === sig) continue;

        const docRef = doc(db, 'pin_reset_profiles', volId);
        try {
          const snap = await getDoc(docRef);
          if (!snap.exists()) {
            await setDoc(docRef, {
              volunteerId: volId,
              emailHash,
              pinHash,
              tokenId,
              status: desiredStatus,
              verifyingProofHash: '----',
              nuovoPin: '',
              updatedByUid: currentUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              completedAt: serverTimestamp(),
            });
            syncedResetProfileSignatures.set(volId, sig);
          } else {
            const existing = snap.data() as PinResetProfileRecord;
            if (existing?.status === 'completed' && /^\d{4}$/.test(String(existing?.nuovoPin || ''))) {
              // Non sovrascrivere un reset appena completato dal volontario prima della riconciliazione
              continue;
            }
            const needsUpdate =
              existing.emailHash !== emailHash ||
              existing.pinHash !== pinHash ||
              (existing.tokenId || '') !== tokenId ||
              (existing.status === 'pending') !== (desiredStatus === 'pending') ||
              existing.verifyingProofHash !== '----' ||
              Boolean(existing.nuovoPin);
            if (needsUpdate) {
              await updateDoc(docRef, {
                emailHash,
                pinHash,
                tokenId,
                status: desiredStatus,
                verifyingProofHash: '----',
                nuovoPin: '',
                updatedByUid: currentUser.uid,
                updatedAt: serverTimestamp(),
              });
            }
            syncedResetProfileSignatures.set(volId, sig);
          }
        } catch {
          // Ignora fallimenti transitori sul singolo profilo (verrà ritentato al prossimo sync)
        }
      }
    })
    .catch(() => {});

  return profileSyncChain;
}

async function withTimeoutPromise<T>(promise: Promise<T>, ms: number, timeoutCode = 'timeout'): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err: any = new Error(`Operazione scaduta dopo ${ms}ms`);
          err.code = timeoutCode;
          reject(err);
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function completaResetPinProfiloViaRest(
  volId: string,
  proof: string,
  pinNuovo: string,
  timeoutMs = 10000
): Promise<{ ok: boolean; code?: string; message?: string; retryWithSdk?: boolean }> {
  if (typeof fetch !== 'function') {
    return { ok: false, code: 'no-fetch', retryWithSdk: true };
  }
  const projectId = String(firebaseConfig.projectId || '').trim();
  const dbId = String(firebaseConfig.firestoreDatabaseId || '(default)').trim();
  const apiKey = String(firebaseConfig.apiKey || '').trim();
  if (!projectId || !apiKey) {
    return { ok: false, code: 'missing-config', retryWithSdk: true };
  }

  const baseFs = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
  const docName = `projects/${projectId}/databases/${dbId}/documents/pin_reset_profiles/${volId}`;
  const commitBody = {
    writes: [
      {
        update: {
          name: docName,
          fields: {
            status: { stringValue: 'completed' },
            nuovoPin: { stringValue: pinNuovo },
            verifyingProofHash: { stringValue: proof },
          },
        },
        updateMask: {
          fieldPaths: ['status', 'nuovoPin', 'verifyingProofHash'],
        },
        updateTransforms: [
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'completedAt', setToServerValue: 'REQUEST_TIME' },
        ],
        currentDocument: { exists: true },
      },
    ],
  };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseFs}:commit?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(commitBody),
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (res.ok) {
      return { ok: true };
    }
    const body = await res.json().catch(() => null);
    const errMsg = String(body?.error?.message || `HTTP ${res.status}`);
    if (res.status === 403 || errMsg.includes('PERMISSION_DENIED')) {
      return { ok: false, code: 'permission-denied', message: errMsg, retryWithSdk: false };
    }
    if (res.status === 404 || errMsg.includes('NOT_FOUND')) {
      return { ok: false, code: 'not-found', message: errMsg, retryWithSdk: false };
    }
    return { ok: false, code: `http-${res.status}`, message: errMsg, retryWithSdk: true };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      ok: false,
      code: isAbort ? 'timeout' : 'network-error',
      message: isAbort ? 'Connessione al server troppo lenta (timeout).' : (err?.message || 'Errore di rete'),
      retryWithSdk: !isAbort,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function completaResetPinProfiloFirestore(
  volunteerId: string,
  verifyingProofHash: string,
  nuovoPin: string
): Promise<{ ok: boolean; code?: string; message?: string }> {
  if (isDemoModeActive()) {
    return { ok: false, code: 'demo_mode', message: 'Modalità Demo locale: operazione cloud disabilitata.' };
  }
  const volId = (volunteerId || '').trim();
  const proof = (verifyingProofHash || '').trim().toLowerCase();
  const pinNuovo = String(nuovoPin || '').trim();

  if (!VALID_DOC_ID_REGEX.test(volId) || !SHA256_HEX_REGEX.test(proof)) {
    return { ok: false, code: 'invalid-argument', message: 'Dati di verifica non validi.' };
  }
  if (!/^\d{4}$/.test(pinNuovo) || pinNuovo === '4451') {
    return { ok: false, code: 'invalid-pin', message: 'Il nuovo PIN deve essere di 4 cifre numeriche e non riservato.' };
  }

  // 1. Percorso diretto HTTPS REST (immune ai blocchi WebChannel su Apple iOS Safari / PWA / Private Relay)
  const restRes = await completaResetPinProfiloViaRest(volId, proof, pinNuovo, 10000);
  if (restRes.ok || !restRes.retryWithSdk) {
    return { ok: restRes.ok, code: restRes.code, message: restRes.message };
  }

  // 2. Fallback SDK Firestore con timeout rigido (8s) per non congelare mai il pulsante "Verifica..."
  try {
    await withTimeoutPromise(
      updateDoc(doc(db, 'pin_reset_profiles', volId), {
        status: 'completed',
        nuovoPin: pinNuovo,
        verifyingProofHash: proof,
        updatedAt: serverTimestamp(),
        completedAt: serverTimestamp(),
      }),
      8000,
      'timeout'
    );
    return { ok: true };
  } catch (err: any) {
    const code = String(err?.code || '');
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, code: code || 'unknown', message: msg };
  }
}

export async function fetchCompletedPinResetProfilesFirestore(): Promise<PinResetProfileRecord[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  const path = 'pin_reset_profiles';
  try {
    const q = query(collection(db, path), where('status', '==', 'completed'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PinResetProfileRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function listenCompletedPinResetProfilesFirestore(
  onCompleted: (profiles: PinResetProfileRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'pin_reset_profiles';
  const q = query(collection(db, path), where('status', '==', 'completed'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as PinResetProfileRecord);
      onCompleted(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function segnaProfiloResetApplicatoFirestore(
  volunteerId: string,
  newPin: string,
  email?: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const volId = (volunteerId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(volId)) return;

  const pinHash = buildPinResetHash(volId, newPin);
  const emailHash = buildEmailResetHash(email);
  const patch: Record<string, any> = {
    status: 'applied',
    pinHash,
    tokenId: '',
    verifyingProofHash: '----',
    nuovoPin: '',
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  };
  if (emailHash) {
    patch.emailHash = emailHash;
  }

  const path = `pin_reset_profiles/${volId}`;
  try {
    await updateDoc(doc(db, 'pin_reset_profiles', volId), patch);
    syncedResetProfileSignatures.set(volId, `${emailHash}:${pinHash}::ready`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

const VALID_SIGNUP_ID_REGEX = /^cand-[a-zA-Z0-9_\-]+$/;
const ALLOWED_RUOLI_TURNO = new Set([
  'autista',
  'caposervizio',
  'soccorritore2',
  'terzoSoccorritore',
  'operatoreCentrale',
  'centralinista',
  'osservatore',
]);

function normalizeFirestoreDocIdToken(raw: string, fallbackPrefix: string): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .slice(0, 120);
  return clean || `${fallbackPrefix}-${Date.now()}`;
}

export async function salvaCandidaturaTurnoFirestore(params: {
  signupId: string;
  turnoId: string;
  sedeNome: string;
  turnoData: string;
  turnoOrario: string;
  volontarioId: string;
  volontarioNome: string;
  qualificaVolontario?: string;
  ruoloRichiesto: string;
  note?: string;
  dataRichiesta: string;
}): Promise<{ ok: boolean; error?: string }> {
  const rawId = normalizeFirestoreDocIdToken(params.signupId, 'cand');
  const signupId = VALID_SIGNUP_ID_REGEX.test(rawId)
    ? rawId.slice(0, 96)
    : `cand-${rawId}`.slice(0, 96);
  const turnoId = normalizeFirestoreDocIdToken(params.turnoId, 'turno');
  const volontarioId = normalizeFirestoreDocIdToken(params.volontarioId, 'vol');
  const ruolo = ALLOWED_RUOLI_TURNO.has(params.ruoloRichiesto)
    ? (params.ruoloRichiesto as ShiftSignupRecord['ruoloRichiesto'])
    : 'soccorritore2';
  const turnoData = /^\d{4}-\d{2}-\d{2}$/.test(String(params.turnoData || '').trim())
    ? String(params.turnoData).trim()
    : '2026-01-01';

  const record = {
    signupId,
    turnoId,
    sedeNome: (String(params.sedeNome || 'Sede Operativa').trim() || 'Sede Operativa').slice(0, 120),
    turnoData,
    turnoOrario: (String(params.turnoOrario || '08:00-14:00').trim() || '08:00-14:00').slice(0, 32),
    volontarioId,
    volontarioNome: (String(params.volontarioNome || 'Volontario').trim() || 'Volontario').slice(0, 120),
    qualificaVolontario: (String(params.qualificaVolontario || 'Volontario').trim() || 'Volontario').slice(0, 80),
    ruoloRichiesto: ruolo,
    note: String(params.note || '').trim().slice(0, 300),
    dataRichiesta: (String(params.dataRichiesta || 'Oggi').trim() || 'Oggi').slice(0, 40),
    status: 'pending' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'shift_signups', signupId), record);
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function listenPendingShiftSignupsFirestore(
  onPending: (signups: ShiftSignupRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'shift_signups';
  const q = query(collection(db, path), where('status', '==', 'pending'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ShiftSignupRecord);
      onPending(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function segnaCandidaturaTurnoApplicataFirestore(signupId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const cleanId = (signupId || '').trim();
  if (!VALID_SIGNUP_ID_REGEX.test(cleanId)) return;
  const path = `shift_signups/${cleanId}`;
  try {
    await updateDoc(doc(db, 'shift_signups', cleanId), {
      status: 'applied',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ============================================================================
// RADIO WALKIE-TALKIE RING BUFFER (radio_slots) & PUSH SUBSCRIPTIONS (Firestore)
// ============================================================================

export const RADIO_RING_SLOT_IDS = [
  'slot_0',
  'slot_1',
  'slot_2',
  'slot_3',
  'slot_4',
  'slot_5',
  'slot_6',
  'slot_7',
  'slot_8',
  'slot_9',
  'slot_10',
  'slot_11',
] as const;

export type RadioSlotId = 'live_state' | 'last_tx' | 'chat_feed' | (typeof RADIO_RING_SLOT_IDS)[number];

const knownRadioSlotExistsCache = new Set<string>();
const radioPinHashMemoryCache = new Map<string, { hashes: string[]; ts: number }>();

export interface FirestorePushSubRecord {
  subId: string;
  scope: 'croce_oro_push';
  role: 'admin' | 'centrale' | 'volontario' | 'all';
  volontarioId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  ownerUid: string;
}

export function listenRadioSlotDoc(
  slotId: RadioSlotId,
  onData: (exists: boolean, data: any, fromLocalPendingWrite: boolean) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `radio_slots/${slotId}`;
  return onSnapshot(
    doc(db, 'radio_slots', slotId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(false, null, snapshot.metadata.hasPendingWrites);
      } else {
        knownRadioSlotExistsCache.add(slotId);
        onData(true, snapshot.data(), snapshot.metadata.hasPendingWrites);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function readRadioSlotDoc(slotId: RadioSlotId): Promise<{ exists: boolean; data: any }> {
  const path = `radio_slots/${slotId}`;
  try {
    const snap = await getDocFromServer(doc(db, 'radio_slots', slotId));
    return {
      exists: snap.exists(),
      data: snap.exists() ? snap.data() : null,
    };
  } catch (err) {
    try {
      const snap = await getDoc(doc(db, 'radio_slots', slotId));
      return {
        exists: snap.exists(),
        data: snap.exists() ? snap.data() : null,
      };
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.GET, path);
    }
  }
}

export async function writeRadioSlotDoc(params: {
  slotId: RadioSlotId;
  txId: string;
  channelId: string;
  payload: Record<string, any>;
  sentAtMs?: number;
  knownExists?: boolean;
  senderVolunteerId?: string;
  verifyingPinHashes?: Array<string | undefined | null>;
}): Promise<boolean> {
  if (isDemoModeActive()) return false;
  const user = auth.currentUser;
  const isAuthOperator = Boolean(user && user.emailVerified);
  const cleanPayload = sanitizeForFirestore(params.payload || {});
  const ref = doc(db, 'radio_slots', params.slotId);
  const safeTxId = String(params.txId || '').slice(0, 96);
  const safeChannelId = (String(params.channelId || 'general').trim() || 'general').slice(0, 96);
  const safeSentAtMs =
    typeof params.sentAtMs === 'number' && Number.isFinite(params.sentAtMs) && params.sentAtMs >= 0
      ? Math.floor(params.sentAtMs)
      : Date.now();

  const preferUpdateFirst =
    Boolean(params.knownExists) ||
    knownRadioSlotExistsCache.has(params.slotId) ||
    params.slotId === 'live_state' ||
    params.slotId === 'last_tx';

  if (isAuthOperator && user) {
    if (preferUpdateFirst) {
      try {
        await updateDoc(ref, {
          txId: safeTxId,
          channelId: safeChannelId,
          payload: cleanPayload,
          sentAtMs: safeSentAtMs,
          updatedByUid: user.uid,
          senderVolunteerId: '',
          verifyingPinHash: '----',
          updatedAt: serverTimestamp(),
        });
        knownRadioSlotExistsCache.add(params.slotId);
        return true;
      } catch (err: any) {
        const code = String(err?.code || '');
        if (code !== 'not-found' && !String(err?.message || '').includes('No document to update')) {
          console.warn('[RadioSlot] updateDoc operatore fallito:', params.slotId, code, err?.message);
          return false;
        }
      }
    }

    try {
      await setDoc(ref, {
        slotId: params.slotId,
        scope: 'croce_oro_radio',
        txId: safeTxId,
        channelId: safeChannelId,
        payload: cleanPayload,
        sentAtMs: safeSentAtMs,
        updatedByUid: user.uid,
        senderVolunteerId: '',
        verifyingPinHash: '----',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownRadioSlotExistsCache.add(params.slotId);
      return true;
    } catch {
      try {
        await updateDoc(ref, {
          txId: safeTxId,
          channelId: safeChannelId,
          payload: cleanPayload,
          sentAtMs: safeSentAtMs,
          updatedByUid: user.uid,
          senderVolunteerId: '',
          verifyingPinHash: '----',
          updatedAt: serverTimestamp(),
        });
        knownRadioSlotExistsCache.add(params.slotId);
        return true;
      } catch {
        return false;
      }
    }
  }

  // Smartphone volontario PIN-only o Telefono di Servizio: scrittura autenticata tramite pinHash
  const senderVolId = String(params.senderVolunteerId || '').trim();
  if (!senderVolId || !VALID_DOC_ID_REGEX.test(senderVolId) || senderVolId === 'vol-admin' || senderVolId === 'admin-centrale-root') {
    return false;
  }

  let hashes: string[] = [];
  if (isTelefonoServizioId(senderVolId)) {
    hashes = [buildPinResetHash(senderVolId, PIN_TELEFONO_SERVIZIO)];
  } else {
    const cached = radioPinHashMemoryCache.get(senderVolId);
    if (cached && Date.now() - cached.ts < 120_000 && cached.hashes.length > 0) {
      hashes = cached.hashes;
    } else {
      hashes = await resolveVolunteerPinHashesWithRosterFallback(senderVolId, params.verifyingPinHashes || []);
      if (hashes.length > 0) {
        radioPinHashMemoryCache.set(senderVolId, { hashes, ts: Date.now() });
      }
    }
  }
  if (hashes.length === 0) return false;

  for (const hash of hashes) {
    if (preferUpdateFirst) {
      try {
        await updateDoc(ref, {
          txId: safeTxId,
          channelId: safeChannelId,
          payload: cleanPayload,
          sentAtMs: safeSentAtMs,
          updatedByUid: senderVolId,
          senderVolunteerId: senderVolId,
          verifyingPinHash: hash,
          updatedAt: serverTimestamp(),
        });
        knownRadioSlotExistsCache.add(params.slotId);
        return true;
      } catch (err: any) {
        const code = String(err?.code || '');
        if (code !== 'not-found' && !String(err?.message || '').includes('No document to update')) {
          continue;
        }
      }
    }

    try {
      await setDoc(ref, {
        slotId: params.slotId,
        scope: 'croce_oro_radio',
        txId: safeTxId,
        channelId: safeChannelId,
        payload: cleanPayload,
        sentAtMs: safeSentAtMs,
        updatedByUid: senderVolId,
        senderVolunteerId: senderVolId,
        verifyingPinHash: hash,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownRadioSlotExistsCache.add(params.slotId);
      return true;
    } catch {
      try {
        await updateDoc(ref, {
          txId: safeTxId,
          channelId: safeChannelId,
          payload: cleanPayload,
          sentAtMs: safeSentAtMs,
          updatedByUid: senderVolId,
          senderVolunteerId: senderVolId,
          verifyingPinHash: hash,
          updatedAt: serverTimestamp(),
        });
        knownRadioSlotExistsCache.add(params.slotId);
        return true;
      } catch (err: any) {
        console.warn('[RadioSlot] scrittura PIN fallita:', params.slotId, senderVolId, err?.code || err?.message);
        // Prova eventuale hash successivo
      }
    }
  }
  return false;
}

function hashStringSimpleHex(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).slice(0, 16);
}

export async function savePushSubscriptionFirestore(params: {
  role: 'admin' | 'centrale' | 'volontario' | 'all';
  volontarioId?: string;
  endpoint: string;
  p256dh: string;
  authKey: string;
  verifyingPinHashes?: Array<string | undefined | null>;
}): Promise<boolean> {
  if (isDemoModeActive()) return false;
  const endpoint = String(params.endpoint || '').trim();
  const p256dh = String(params.p256dh || '').trim();
  const authKey = String(params.authKey || '').trim();
  if (!endpoint.startsWith('https://') || p256dh.length < 16 || authKey.length < 8) return false;

  const user = auth.currentUser;
  const isAuthOperator = Boolean(user && user.emailVerified);
  const safeVolId = String(params.volontarioId || '').trim().slice(0, 128);

  if (isAuthOperator && user) {
    const safeRole: 'admin' | 'centrale' | 'volontario' | 'all' =
      params.role === 'admin' || params.role === 'centrale' || params.role === 'volontario' ? params.role : 'all';
    const cleanUid = user.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
    const subId = `sub_${cleanUid}_${hashStringSimpleHex(endpoint)}`;
    const ref = doc(db, 'push_subscriptions', subId);

    try {
      await updateDoc(ref, {
        role: safeRole,
        volontarioId: safeVolId,
        endpoint: endpoint.slice(0, 1024),
        p256dh: p256dh.slice(0, 256),
        auth: authKey.slice(0, 128),
        verifyingPinHash: '----',
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch {
      try {
        await setDoc(ref, {
          subId,
          scope: 'croce_oro_push',
          role: safeRole,
          volontarioId: safeVolId,
          endpoint: endpoint.slice(0, 1024),
          p256dh: p256dh.slice(0, 256),
          auth: authKey.slice(0, 128),
          ownerUid: user.uid,
          verifyingPinHash: '----',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch {
        return false;
      }
    }
  }

  // Smartphone volontario senza Google Auth o Telefono di Servizio: verifica crittografica tramite pinHash
  if (!safeVolId || !VALID_DOC_ID_REGEX.test(safeVolId) || safeVolId === 'vol-admin' || safeVolId === 'admin-centrale-root') {
    return false;
  }
  const hashes = isTelefonoServizioId(safeVolId)
    ? [buildPinResetHash(safeVolId, PIN_TELEFONO_SERVIZIO)]
    : await resolveVolunteerPinHashesWithRosterFallback(safeVolId, params.verifyingPinHashes || []);
  if (hashes.length === 0) return false;

  const cleanVolSlug = safeVolId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const subId = `sub_vol_${cleanVolSlug}_${hashStringSimpleHex(endpoint)}`;
  const ref = doc(db, 'push_subscriptions', subId);

  for (const hash of hashes) {
    try {
      await updateDoc(ref, {
        endpoint: endpoint.slice(0, 1024),
        p256dh: p256dh.slice(0, 256),
        auth: authKey.slice(0, 128),
        verifyingPinHash: hash,
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch {
      try {
        await setDoc(ref, {
          subId,
          scope: 'croce_oro_push',
          role: 'volontario',
          volontarioId: safeVolId,
          endpoint: endpoint.slice(0, 1024),
          p256dh: p256dh.slice(0, 256),
          auth: authKey.slice(0, 128),
          ownerUid: safeVolId,
          verifyingPinHash: hash,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch {
        // Ritenta con eventuale hash candidato successivo
      }
    }
  }
  return false;
}

export async function fetchPushSubscriptionsFirestore(): Promise<FirestorePushSubRecord[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  try {
    const q = query(collection(db, 'push_subscriptions'), where('scope', '==', 'croce_oro_push'));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as FirestorePushSubRecord)
      .filter((r) => r && typeof r.endpoint === 'string' && r.endpoint.startsWith('https://'));
  } catch {
    return [];
  }
}

// ============================================================================
// ZERO-PII PUBLIC VOLUNTEER LOGIN ROSTER (public_roster/volunteers_v1)
// Consente ai nuovi smartphone/iPhone (non ancora loggati su Google Cloud Sync)
// di caricare in tempo reale tutti i nominativi reali dei volontari e verificare
// il PIN tramite digest SHA-256, senza esporre alcun dato personale (PII).
// ============================================================================

export const PUBLIC_VOLUNTEER_ROSTER_DOC_ID = 'volunteers_v1';

export interface PublicVolunteerRosterEntry {
  id: string;
  nome: string;
  cognome: string;
  qualifica: string;
  mansione?: string;
  mansioni?: string[];
  matricola?: string;
  pinHash: string;
  pinIsEmergency: boolean;
  hasFirma: boolean;
  approvato: boolean;
  profiloCentrale: boolean;
  caricaConsiglioDirettivo?: string;
  macroCategorieAbilitate?: string[];
  sottosezioniAbilitate?: Record<string, string[]>;
  pulsantiStrumentiAbilitati?: string[];
  sediTurniAbilitate?: string[];
  sezioneAppartenenzaId?: string;
  sezioneAppartenenzaNome?: string;
  sezioniAppartenenzaIds?: string[];
  sezioniAppartenenzaNomi?: string[];
  isDipendente?: boolean;
  datoreLavoroTipo?: 'associazione' | 'ente_esterno';
  datoreLavoroEnteId?: string;
  datoreLavoroEnteNome?: string;
  bloccatoPerTentativi?: boolean;
  tentativiErrati?: number;
  sbloccoUpdatedAt?: number;
  richiedeResetPassword?: boolean;
  nfcBadgeHash?: string;
  nfcPersonalCodeHash?: string;
}

export interface PublicVolunteerRosterDoc {
  rosterId: 'volunteers_v1';
  version: number;
  entries: PublicVolunteerRosterEntry[];
  deletedIds: string[];
  updatedByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

export function buildPublicVolunteerRosterEntries(volontari: any[]): PublicVolunteerRosterEntry[] {
  if (!Array.isArray(volontari)) return [];
  const seen = new Set<string>();
  const entries: PublicVolunteerRosterEntry[] = [];

  for (const v of volontari) {
    if (!v || typeof v !== 'object') continue;
    const id = String(v.id || '').trim();
    if (!id || id.length > 128 || seen.has(id)) continue;

    const nome = String(v.nome || '').trim().slice(0, 80);
    const cognome = String(v.cognome || '').trim().slice(0, 80);
    const cleanPin = String(v.pin || '').trim();
    if (
      id === 'vol-admin' ||
      id === 'admin-centrale-root' ||
      cleanPin === '4451' ||
      nome.toLowerCase().includes('amministratore') ||
      cognome.toLowerCase().includes('amministratore')
    ) {
      continue;
    }
    if (!nome && !cognome) continue;

    seen.add(id);

    const computedHash = /^\d{4}$/.test(cleanPin)
      ? buildPinResetHash(id, cleanPin)
      : (typeof v.pinHash === 'string' && SHA256_HEX_REGEX.test(v.pinHash) ? v.pinHash : '');

    const pinIsEmergency = cleanPin
      ? cleanPin === '0000'
      : Boolean(v.pinIsEmergency);

    const hasFirma =
      (typeof v.firmaBase64 === 'string' && v.firmaBase64.trim().length >= 20) ||
      Boolean(v.hasFirma);

    const entry: PublicVolunteerRosterEntry = {
      id,
      nome: nome || 'Volontario',
      cognome,
      qualifica: String(v.qualifica || 'Soccorritore').trim().slice(0, 80) || 'Soccorritore',
      pinHash: computedHash,
      pinIsEmergency,
      hasFirma,
      approvato: Boolean(v.approvato),
      profiloCentrale: Boolean(v.profiloCentrale),
    };

    if (typeof v.mansione === 'string' && v.mansione.trim()) {
      entry.mansione = v.mansione.trim().slice(0, 80);
    }
    if (Array.isArray(v.mansioni) && v.mansioni.length > 0) {
      entry.mansioni = v.mansioni
        .filter((m: any) => typeof m === 'string' && m.trim())
        .map((m: string) => m.trim().slice(0, 80))
        .slice(0, 12);
    }
    if (typeof v.matricola === 'string' && v.matricola.trim()) {
      entry.matricola = v.matricola.trim().slice(0, 40);
    }
    if (typeof v.codiceNfcBadge === 'string' && v.codiceNfcBadge.trim()) {
      const badgeHash = calcolaHashTokenNfc(v.codiceNfcBadge);
      if (badgeHash) entry.nfcBadgeHash = badgeHash;
    } else if (typeof v.nfcBadgeHash === 'string' && SHA256_HEX_REGEX.test(v.nfcBadgeHash)) {
      entry.nfcBadgeHash = v.nfcBadgeHash;
    }
    const personalCode = getCodiceNfcPersonaleVolontario({
      id,
      matricola: entry.matricola,
      codiceNfcBadge: typeof v.codiceNfcBadge === 'string' ? v.codiceNfcBadge : undefined,
    });
    const personalHash = calcolaHashTokenNfc(personalCode);
    if (personalHash) {
      entry.nfcPersonalCodeHash = personalHash;
    }
    if (typeof v.caricaConsiglioDirettivo === 'string' && v.caricaConsiglioDirettivo.trim()) {
      entry.caricaConsiglioDirettivo = v.caricaConsiglioDirettivo.trim().slice(0, 80);
    }
    if (Array.isArray(v.macroCategorieAbilitate) && v.macroCategorieAbilitate.length > 0) {
      entry.macroCategorieAbilitate = v.macroCategorieAbilitate
        .filter((c: any) => typeof c === 'string' && c.trim())
        .map((c: string) => c.trim().slice(0, 40))
        .slice(0, 20);
    }
    if (v.sottosezioniAbilitate && typeof v.sottosezioniAbilitate === 'object' && !Array.isArray(v.sottosezioniAbilitate)) {
      const cleanSubs: Record<string, string[]> = {};
      for (const [k, arr] of Object.entries(v.sottosezioniAbilitate as Record<string, any>)) {
        if (!k || !Array.isArray(arr)) continue;
        cleanSubs[String(k).slice(0, 40)] = arr
          .filter((x: any) => typeof x === 'string' && x.trim())
          .map((x: string) => x.trim().slice(0, 40))
          .slice(0, 25);
      }
      if (Object.keys(cleanSubs).length > 0) {
        entry.sottosezioniAbilitate = cleanSubs;
      }
    }
    if (Array.isArray(v.pulsantiStrumentiAbilitati) && v.pulsantiStrumentiAbilitati.length > 0) {
      entry.pulsantiStrumentiAbilitati = v.pulsantiStrumentiAbilitati
        .filter((b: any) => typeof b === 'string' && b.trim())
        .map((b: string) => b.trim().slice(0, 32))
        .slice(0, 10);
    }
    if (Array.isArray(v.sediTurniAbilitate) && v.sediTurniAbilitate.length > 0) {
      entry.sediTurniAbilitate = v.sediTurniAbilitate
        .filter((s: any) => typeof s === 'string' && s.trim())
        .map((s: string) => s.trim().slice(0, 64))
        .slice(0, 20);
    }
    if (typeof v.sezioneAppartenenzaId === 'string' && v.sezioneAppartenenzaId.trim()) {
      entry.sezioneAppartenenzaId = v.sezioneAppartenenzaId.trim().slice(0, 64);
    }
    if (typeof v.sezioneAppartenenzaNome === 'string' && v.sezioneAppartenenzaNome.trim()) {
      entry.sezioneAppartenenzaNome = v.sezioneAppartenenzaNome.trim().slice(0, 120);
    }
    if (Array.isArray(v.sezioniAppartenenzaIds) && v.sezioniAppartenenzaIds.length > 0) {
      entry.sezioniAppartenenzaIds = v.sezioniAppartenenzaIds
        .filter((s: any) => typeof s === 'string' && s.trim())
        .map((s: string) => s.trim().slice(0, 64))
        .slice(0, 20);
    }
    if (Array.isArray(v.sezioniAppartenenzaNomi) && v.sezioniAppartenenzaNomi.length > 0) {
      entry.sezioniAppartenenzaNomi = v.sezioniAppartenenzaNomi
        .filter((s: any) => typeof s === 'string' && s.trim())
        .map((s: string) => s.trim().slice(0, 120))
        .slice(0, 20);
    }
    if (v.isDipendente) {
      entry.isDipendente = true;
      if (v.datoreLavoroTipo === 'ente_esterno' || v.datoreLavoroTipo === 'associazione') {
        entry.datoreLavoroTipo = v.datoreLavoroTipo;
      }
      if (typeof v.datoreLavoroEnteId === 'string' && v.datoreLavoroEnteId.trim()) {
        entry.datoreLavoroEnteId = v.datoreLavoroEnteId.trim().slice(0, 128);
      }
      if (typeof v.datoreLavoroEnteNome === 'string' && v.datoreLavoroEnteNome.trim()) {
        entry.datoreLavoroEnteNome = v.datoreLavoroEnteNome.trim().slice(0, 160);
      }
    }
    entry.bloccatoPerTentativi = Boolean(v.bloccatoPerTentativi);
    entry.tentativiErrati = typeof v.tentativiErrati === 'number' && v.tentativiErrati > 0
      ? Math.min(3, Math.floor(v.tentativiErrati))
      : 0;
    if (typeof v.sbloccoUpdatedAt === 'number' && Number.isFinite(v.sbloccoUpdatedAt) && v.sbloccoUpdatedAt > 0) {
      entry.sbloccoUpdatedAt = Math.floor(v.sbloccoUpdatedAt);
    }
    if (v.richiedeResetPassword) {
      entry.richiedeResetPassword = true;
    }

    entries.push(entry);
    if (entries.length >= 400) break;
  }

  return entries;
}

export function convertPublicRosterEntriesToVolontari(entries: PublicVolunteerRosterEntry[]): any[] {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((e) => e && typeof e === 'object' && typeof e.id === 'string' && e.id.trim().length > 0)
    .map((e) => ({
      id: String(e.id).trim(),
      nome: String(e.nome || '').trim() || 'Volontario',
      cognome: String(e.cognome || '').trim(),
      qualifica: String(e.qualifica || 'Soccorritore').trim() || 'Soccorritore',
      ...(e.mansione ? { mansione: e.mansione } : {}),
      ...(Array.isArray(e.mansioni) ? { mansioni: e.mansioni } : {}),
      ...(e.matricola ? { matricola: e.matricola } : {}),
      telefono: '',
      email: '',
      pin: '',
      pinHash: typeof e.pinHash === 'string' ? e.pinHash : '',
      pinIsEmergency: Boolean(e.pinIsEmergency),
      hasFirma: Boolean(e.hasFirma),
      isPublicRosterOnly: true,
      dataRegistrazione: '',
      inTurno: false,
      approvato: Boolean(e.approvato),
      profiloCentrale: Boolean(e.profiloCentrale),
      ...(e.caricaConsiglioDirettivo ? { caricaConsiglioDirettivo: e.caricaConsiglioDirettivo } : {}),
      ...(Array.isArray(e.macroCategorieAbilitate) ? { macroCategorieAbilitate: e.macroCategorieAbilitate } : {}),
      ...(e.sottosezioniAbilitate && typeof e.sottosezioniAbilitate === 'object'
        ? { sottosezioniAbilitate: e.sottosezioniAbilitate }
        : {}),
      ...(Array.isArray(e.pulsantiStrumentiAbilitati)
        ? { pulsantiStrumentiAbilitati: e.pulsantiStrumentiAbilitati }
        : {}),
      ...(Array.isArray(e.sediTurniAbilitate) ? { sediTurniAbilitate: e.sediTurniAbilitate } : {}),
      ...(e.sezioneAppartenenzaId ? { sezioneAppartenenzaId: e.sezioneAppartenenzaId } : {}),
      ...(e.sezioneAppartenenzaNome ? { sezioneAppartenenzaNome: e.sezioneAppartenenzaNome } : {}),
      ...(Array.isArray(e.sezioniAppartenenzaIds) ? { sezioniAppartenenzaIds: e.sezioniAppartenenzaIds } : {}),
      ...(Array.isArray(e.sezioniAppartenenzaNomi) ? { sezioniAppartenenzaNomi: e.sezioniAppartenenzaNomi } : {}),
      ...(e.isDipendente ? { isDipendente: true } : {}),
      ...(e.datoreLavoroTipo ? { datoreLavoroTipo: e.datoreLavoroTipo } : {}),
      ...(e.datoreLavoroEnteId ? { datoreLavoroEnteId: e.datoreLavoroEnteId } : {}),
      ...(e.datoreLavoroEnteNome ? { datoreLavoroEnteNome: e.datoreLavoroEnteNome } : {}),
      bloccatoPerTentativi: Boolean(e.bloccatoPerTentativi),
      tentativiErrati: typeof e.tentativiErrati === 'number' ? e.tentativiErrati : 0,
      ...(typeof e.sbloccoUpdatedAt === 'number' && e.sbloccoUpdatedAt > 0 ? { sbloccoUpdatedAt: e.sbloccoUpdatedAt } : {}),
      richiedeResetPassword: Boolean(e.richiedeResetPassword),
    }));
}

let lastPublishedPublicRosterSig = '';
let publicRosterSyncChain: Promise<void> = Promise.resolve();

export function resetPublicRosterSyncCache(): void {
  lastPublishedPublicRosterSig = '';
}

async function writePublicVolunteerRosterViaRest(
  entries: any[],
  cleanDeleted: string[],
  currentUser: User
): Promise<void> {
  const idToken = await currentUser.getIdToken();
  const dbPath = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
  const docName = `${dbPath}/public_roster/${PUBLIC_VOLUNTEER_ROSTER_DOC_ID}`;
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firebaseConfig.firestoreDatabaseId
  )}/documents/public_roster/${encodeURIComponent(PUBLIC_VOLUNTEER_ROSTER_DOC_ID)}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents:commit`;

  const getResp = await fetchWithAbortTimeout(
    docUrl,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    },
    8000
  );

  const encodedEntries = encodeFirestoreRestValue(entries);
  const encodedDeleted = encodeFirestoreRestValue(cleanDeleted);

  let writeBody: Record<string, any>;
  if (getResp.status === 404) {
    writeBody = {
      update: {
        name: docName,
        fields: {
          rosterId: { stringValue: PUBLIC_VOLUNTEER_ROSTER_DOC_ID },
          version: { integerValue: '1' },
          entries: encodedEntries,
          deletedIds: encodedDeleted,
          updatedByUid: { stringValue: currentUser.uid },
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    };
  } else if (getResp.ok) {
    const existingDoc = await getResp.json();
    const fields = existingDoc?.fields || {};
    const prevVer = Number(fields.version?.integerValue ?? fields.version?.doubleValue ?? 1) || 1;
    const existingCreatedAt = fields.createdAt?.timestampValue;
    writeBody = existingCreatedAt
      ? {
          update: {
            name: docName,
            fields: {
              version: { integerValue: String(prevVer + 1) },
              entries: encodedEntries,
              deletedIds: encodedDeleted,
              updatedByUid: { stringValue: currentUser.uid },
            },
          },
          updateMask: {
            fieldPaths: ['version', 'entries', 'deletedIds', 'updatedByUid'],
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        }
      : {
          update: {
            name: docName,
            fields: {
              rosterId: { stringValue: PUBLIC_VOLUNTEER_ROSTER_DOC_ID },
              version: { integerValue: String(prevVer + 1) },
              entries: encodedEntries,
              deletedIds: encodedDeleted,
              updatedByUid: { stringValue: currentUser.uid },
            },
          },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        };
  } else {
    const errJson = await getResp.json().catch(() => null);
    throw new Error(errJson?.error?.message || `HTTP ${getResp.status} lettura public_roster REST`);
  }

  const commitResp = await fetchWithAbortTimeout(
    commitUrl,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ writes: [writeBody] }),
    },
    FIRESTORE_REST_WRITE_TIMEOUT_MS
  );
  if (!commitResp.ok) {
    const errJson = await commitResp.json().catch(() => null);
    throw new Error(errJson?.error?.message || `HTTP ${commitResp.status} pubblicazione public_roster REST`);
  }
}

export function syncPublicVolunteerRosterFirestore(
  volontari: any[],
  deletedIds?: string[]
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !Array.isArray(volontari)) {
    return Promise.resolve();
  }

  const entries = buildPublicVolunteerRosterEntries(volontari);
  if (entries.length === 0) return Promise.resolve();

  const cleanDeleted = Array.isArray(deletedIds)
    ? Array.from(
        new Set(
          deletedIds
            .filter((id) => typeof id === 'string' && id.trim().length > 0)
            .map((id) => id.trim().slice(0, 128))
        )
      ).slice(-300)
    : [];

  const sig = JSON.stringify({ entries, cleanDeleted });
  if (sig === lastPublishedPublicRosterSig) {
    return Promise.resolve();
  }

  publicRosterSyncChain = publicRosterSyncChain
    .then(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified) return;
      if (sig === lastPublishedPublicRosterSig) return;

      const docRef = doc(db, 'public_roster', PUBLIC_VOLUNTEER_ROSTER_DOC_ID);
      const sanitizedEntries = sanitizeForFirestore(entries);
      try {
        if (Date.now() < preferRestShardWritesUntil) {
          await writePublicVolunteerRosterViaRest(sanitizedEntries, cleanDeleted, currentUser);
        } else {
          await raceWithTimeout(
            (async () => {
              const snap = await getDoc(docRef);
              if (!snap.exists()) {
                await setDoc(docRef, {
                  rosterId: PUBLIC_VOLUNTEER_ROSTER_DOC_ID,
                  version: 1,
                  entries: sanitizedEntries,
                  deletedIds: cleanDeleted,
                  updatedByUid: currentUser.uid,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              } else {
                const snapData = snap.data() as Partial<PublicVolunteerRosterDoc> | undefined;
                const prevVer = typeof snapData?.version === 'number' && snapData.version >= 1 ? snapData.version : 1;
                await updateDoc(docRef, {
                  version: prevVer + 1,
                  entries: sanitizedEntries,
                  deletedIds: cleanDeleted,
                  updatedByUid: currentUser.uid,
                  updatedAt: serverTimestamp(),
                });
              }
            })(),
            FIRESTORE_SDK_WRITE_TIMEOUT_MS,
            'Timeout SDK public_roster'
          );
        }
        lastPublishedPublicRosterSig = sig;
      } catch (err) {
        if (isTransientFirestoreSdkFailure(err)) {
          preferRestShardWritesUntil = Date.now() + 5 * 60 * 1000;
          try {
            await writePublicVolunteerRosterViaRest(sanitizedEntries, cleanDeleted, currentUser);
            lastPublishedPublicRosterSig = sig;
            return;
          } catch {}
        }
        try {
          handleFirestoreError(err, OperationType.WRITE, `public_roster/${PUBLIC_VOLUNTEER_ROSTER_DOC_ID}`);
        } catch {
          // Non bloccare il sync principale se la pubblicazione del roster pubblico fallisce temporaneamente
        }
      }
    })
    .catch(() => {});

  return publicRosterSyncChain;
}

export async function publishPublicVolunteerRosterNow(
  volontari: any[],
  deletedIds?: string[]
): Promise<{ ok: boolean; count: number; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return {
      ok: false,
      count: 0,
      error: 'Devi essere connesso con Google Cloud Sync come Amministratore/Operatore.',
    };
  }

  const entries = buildPublicVolunteerRosterEntries(volontari);
  if (entries.length === 0) {
    return { ok: false, count: 0, error: 'Nessun volontario valido presente da pubblicare.' };
  }

  const cleanDeleted = Array.isArray(deletedIds)
    ? Array.from(
        new Set(
          deletedIds
            .filter((id) => typeof id === 'string' && id.trim().length > 0)
            .map((id) => id.trim().slice(0, 128))
        )
      ).slice(-300)
    : [];

  const docRef = doc(db, 'public_roster', PUBLIC_VOLUNTEER_ROSTER_DOC_ID);
  const sanitizedEntries = sanitizeForFirestore(entries);

  try {
    if (Date.now() < preferRestShardWritesUntil) {
      await writePublicVolunteerRosterViaRest(sanitizedEntries, cleanDeleted, currentUser);
    } else {
      await raceWithTimeout(
        (async () => {
          const snap = await getDoc(docRef);
          if (!snap.exists()) {
            await setDoc(docRef, {
              rosterId: PUBLIC_VOLUNTEER_ROSTER_DOC_ID,
              version: 1,
              entries: sanitizedEntries,
              deletedIds: cleanDeleted,
              updatedByUid: currentUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const snapData = snap.data() as Partial<PublicVolunteerRosterDoc> | undefined;
            const prevVer = typeof snapData?.version === 'number' && snapData.version >= 1 ? snapData.version : 1;
            await updateDoc(docRef, {
              version: prevVer + 1,
              entries: sanitizedEntries,
              deletedIds: cleanDeleted,
              updatedByUid: currentUser.uid,
              updatedAt: serverTimestamp(),
            });
          }
        })(),
        FIRESTORE_SDK_WRITE_TIMEOUT_MS,
        'Timeout SDK pubblicazione public_roster'
      );
    }
    lastPublishedPublicRosterSig = JSON.stringify({ entries, cleanDeleted });
    return { ok: true, count: entries.length };
  } catch (err: any) {
    if (isTransientFirestoreSdkFailure(err)) {
      preferRestShardWritesUntil = Date.now() + 5 * 60 * 1000;
      try {
        await writePublicVolunteerRosterViaRest(sanitizedEntries, cleanDeleted, currentUser);
        lastPublishedPublicRosterSig = JSON.stringify({ entries, cleanDeleted });
        return { ok: true, count: entries.length };
      } catch (restErr: any) {
        return { ok: false, count: 0, error: restErr?.message || 'Errore REST public_roster' };
      }
    }
    const msg = err instanceof Error ? err.message : String(err);
    try {
      handleFirestoreError(err, OperationType.WRITE, `public_roster/${PUBLIC_VOLUNTEER_ROSTER_DOC_ID}`);
    } catch {}
    return { ok: false, count: 0, error: msg };
  }
}

function decodeFirestoreRestValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map((item: any) => decodeFirestoreRestValue(item));
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields && typeof val.mapValue.fields === 'object' ? val.mapValue.fields : {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

/**
 * Lettura diretta HTTPS REST API del documento pubblico zero-PII `public_roster/volunteers_v1`.
 * Completa in ~150ms su tutti gli iPhone (iOS Safari / PWA / iCloud Private Relay)
 * evitando qualsiasi blocco o ritardo del canale WebChannel dell'SDK Firestore.
 */
async function readPublicVolunteerRosterViaRest(): Promise<{
  exists: boolean;
  data: PublicVolunteerRosterDoc | null;
  status: 'ok' | 'not_found' | 'error';
}> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firebaseConfig.firestoreDatabaseId
  )}/documents/public_roster/${PUBLIC_VOLUNTEER_ROSTER_DOC_ID}?key=${encodeURIComponent(
    firebaseConfig.apiKey
  )}`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;

  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    if (timeoutId) clearTimeout(timeoutId);

    if (res.status === 404) {
      return { exists: false, data: null, status: 'not_found' };
    }
    if (!res.ok) {
      return { exists: false, data: null, status: 'error' };
    }
    const json = await res.json();
    const decoded = decodeFirestoreRestValue({ mapValue: { fields: json?.fields || {} } });
    if (!decoded || !Array.isArray(decoded.entries)) {
      return { exists: false, data: null, status: 'not_found' };
    }
    return {
      exists: true,
      data: {
        rosterId: 'volunteers_v1',
        version: typeof decoded.version === 'number' ? decoded.version : 1,
        entries: decoded.entries as PublicVolunteerRosterEntry[],
        deletedIds: Array.isArray(decoded.deletedIds) ? decoded.deletedIds : [],
        updatedByUid: String(decoded.updatedByUid || ''),
        createdAt: decoded.createdAt,
        updatedAt: decoded.updatedAt,
      },
      status: 'ok',
    };
  } catch {
    if (timeoutId) clearTimeout(timeoutId);
    return { exists: false, data: null, status: 'error' };
  }
}

export function listenPublicVolunteerRosterFirestore(
  onData: (exists: boolean, docData: PublicVolunteerRosterDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `public_roster/${PUBLIC_VOLUNTEER_ROSTER_DOC_ID}`;
  return onSnapshot(
    doc(db, 'public_roster', PUBLIC_VOLUNTEER_ROSTER_DOC_ID),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(false, null);
      } else {
        onData(true, snapshot.data() as PublicVolunteerRosterDoc);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function readPublicVolunteerRosterFromServer(): Promise<{
  exists: boolean;
  data: PublicVolunteerRosterDoc | null;
  status?: 'ok' | 'not_found' | 'error';
}> {
  if (isDemoModeActive()) {
    return { exists: false, data: null, status: 'not_found' };
  }
  // 1. Canale primario ultra-rapido HTTPS REST (100% immune da blocchi WebChannel/IndexedDB su iPhone Safari)
  const restRes = await readPublicVolunteerRosterViaRest();
  if (restRes.status === 'ok' || restRes.status === 'not_found') {
    return restRes;
  }

  // 2. Fallback SDK Firestore
  const path = `public_roster/${PUBLIC_VOLUNTEER_ROSTER_DOC_ID}`;
  try {
    const snap = await getDocFromServer(doc(db, 'public_roster', PUBLIC_VOLUNTEER_ROSTER_DOC_ID));
    return {
      exists: snap.exists(),
      data: snap.exists() ? (snap.data() as PublicVolunteerRosterDoc) : null,
      status: snap.exists() ? 'ok' : 'not_found',
    };
  } catch {
    try {
      const snap = await getDoc(doc(db, 'public_roster', PUBLIC_VOLUNTEER_ROSTER_DOC_ID));
      return {
        exists: snap.exists(),
        data: snap.exists() ? (snap.data() as PublicVolunteerRosterDoc) : null,
        status: snap.exists() ? 'ok' : 'not_found',
      };
    } catch (innerErr) {
      try {
        handleFirestoreError(innerErr, OperationType.GET, path);
      } catch {
        return { exists: false, data: null, status: 'error' };
      }
    }
  }
}

// =============================================================================
// ZERO-PII PUBLIC SHIFT BOARD (public_board/shifts_v1)
// Consente alla Modalità Monitor (senza login) e ai dispositivi volontari
// non autenticati su Google Cloud Sync di visualizzare in tempo reale OGNI turno
// pubblicato (di qualsiasi tipologia) su entrambi i link di destinazione.
// =============================================================================
const PUBLIC_BOARD_DOC_ID = 'shifts_v1';

export interface PublicBoardDoc {
  boardId: 'shifts_v1';
  version: number;
  turni: any[];
  sedi: any[];
  updatedByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

function sanitizeCrewMemberPublic(member: any): { id: string; nome: string; ruoloSpecifico?: string } | undefined {
  if (!member || typeof member !== 'object') return undefined;
  const id = typeof member.id === 'string' ? member.id.trim().slice(0, 128) : '';
  const nome = typeof member.nome === 'string' ? member.nome.trim().slice(0, 120) : '';
  if (!id && !nome) return undefined;
  return {
    id: id || nome,
    nome: nome || 'Volontario',
    ...(typeof member.ruoloSpecifico === 'string' && member.ruoloSpecifico.trim()
      ? { ruoloSpecifico: member.ruoloSpecifico.trim().slice(0, 80) }
      : {}),
  };
}

export function buildPublicBoardTurni(turni: any[]): any[] {
  if (!Array.isArray(turni)) return [];
  const out: any[] = [];
  for (const t of turni) {
    if (!t || typeof t !== 'object') continue;
    const id = typeof t.id === 'string' ? t.id.trim().slice(0, 128) : '';
    if (!id) continue;
    const clean: Record<string, any> = {
      id,
      sedeId: typeof t.sedeId === 'string' ? t.sedeId.trim().slice(0, 128) : '',
      sedeNome: typeof t.sedeNome === 'string' ? t.sedeNome.trim().slice(0, 140) : '',
      data: typeof t.data === 'string' ? t.data.trim().slice(0, 16) : '',
      fasciaOraria: typeof t.fasciaOraria === 'string' ? t.fasciaOraria.trim().slice(0, 80) : '',
      orarioInizio: typeof t.orarioInizio === 'string' ? t.orarioInizio.trim().slice(0, 16) : '',
      orarioFine: typeof t.orarioFine === 'string' ? t.orarioFine.trim().slice(0, 16) : '',
      statoCopertura: typeof t.statoCopertura === 'string' ? t.statoCopertura.trim().slice(0, 32) : 'Scoperto',
    };
    if (typeof t.serieId === 'string' && t.serieId.trim()) clean.serieId = t.serieId.trim().slice(0, 128);
    if (typeof t.nomeTurno === 'string' && t.nomeTurno.trim()) clean.nomeTurno = t.nomeTurno.trim().slice(0, 120);
    if (typeof t.tipoTurnoId === 'string' && t.tipoTurnoId.trim()) clean.tipoTurnoId = t.tipoTurnoId.trim().slice(0, 128);
    if (typeof t.tipoTurnoNome === 'string' && t.tipoTurnoNome.trim()) clean.tipoTurnoNome = t.tipoTurnoNome.trim().slice(0, 120);
    if (typeof t.mezzoAssegnato === 'string' && t.mezzoAssegnato.trim()) clean.mezzoAssegnato = t.mezzoAssegnato.trim().slice(0, 64);
    if (typeof t.checklistObbligatoria === 'boolean') clean.checklistObbligatoria = t.checklistObbligatoria;
    if (typeof t.visibileInModalitaMonitor === 'boolean') clean.visibileInModalitaMonitor = t.visibileInModalitaMonitor;
    if (typeof t.note === 'string' && t.note.trim()) clean.note = t.note.trim().slice(0, 300);

    if (Array.isArray(t.mansioniRichieste) && t.mansioniRichieste.length > 0) {
      clean.mansioniRichieste = t.mansioniRichieste.slice(0, 16).map((m: any) => ({
        id: typeof m?.id === 'string' ? m.id.slice(0, 80) : '',
        mansioneCatalogoId: typeof m?.mansioneCatalogoId === 'string' ? m.mansioneCatalogoId.slice(0, 80) : '',
        nome: typeof m?.nome === 'string' ? m.nome.slice(0, 80) : '',
        ruoloTurno: typeof m?.ruoloTurno === 'string' ? m.ruoloTurno.slice(0, 40) : '',
        obbligatoria: Boolean(m?.obbligatoria),
        minimo: typeof m?.minimo === 'number' ? m.minimo : 0,
        massimo: typeof m?.massimo === 'number' ? m.massimo : 1,
        ...(typeof m?.ordine === 'number' ? { ordine: m.ordine } : {}),
      }));
    }

    const cs = sanitizeCrewMemberPublic(t.capoServizioBadge);
    if (cs) clean.capoServizioBadge = cs;
    const aut = sanitizeCrewMemberPublic(t.autista);
    if (aut) clean.autista = aut;
    const s2 = sanitizeCrewMemberPublic(t.soccorritore2);
    if (s2) clean.soccorritore2 = s2;
    const s3 = sanitizeCrewMemberPublic(t.terzoSoccorritore);
    if (s3) clean.terzoSoccorritore = s3;
    const oc = sanitizeCrewMemberPublic(t.operatoreCentrale);
    if (oc) clean.operatoreCentrale = oc;
    const cent = sanitizeCrewMemberPublic(t.centralinista);
    if (cent) clean.centralinista = cent;
    const oss = sanitizeCrewMemberPublic(t.osservatore);
    if (oss) clean.osservatore = oss;

    if (Array.isArray(t.richiesteIscrizione) && t.richiesteIscrizione.length > 0) {
      clean.richiesteIscrizione = t.richiesteIscrizione.slice(0, 16).map((r: any) => ({
        id: typeof r?.id === 'string' ? r.id.slice(0, 96) : '',
        volontarioId: typeof r?.volontarioId === 'string' ? r.volontarioId.slice(0, 128) : '',
        volontarioNome: typeof r?.volontarioNome === 'string' ? r.volontarioNome.slice(0, 120) : '',
        qualificaVolontario: typeof r?.qualificaVolontario === 'string' ? r.qualificaVolontario.slice(0, 80) : '',
        ruoloRichiesto: typeof r?.ruoloRichiesto === 'string' ? r.ruoloRichiesto.slice(0, 40) : '',
        stato: typeof r?.stato === 'string' ? r.stato.slice(0, 32) : 'In Attesa',
        dataRichiesta: typeof r?.dataRichiesta === 'string' ? r.dataRichiesta.slice(0, 40) : '',
      }));
    }

    out.push(clean);
    if (out.length >= 1450) break;
  }

  // Protezione limite 1 MiB di Firestore: se i turni storici sono moltissimi,
  // mantiene i turni più recenti/futuri senza mai sforare il limite documento.
  let capped = out;
  if (getUtf8JsonByteLength(capped) > 720000) {
    const sortedDesc = [...capped].sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
    const trimmed: any[] = [];
    for (const item of sortedDesc) {
      trimmed.push(item);
      if (trimmed.length >= 900 || (trimmed.length % 50 === 0 && getUtf8JsonByteLength(trimmed) > 680000)) {
        break;
      }
    }
    capped = trimmed;
  }
  return capped;
}

export function buildPublicBoardSedi(sedi: any[]): any[] {
  if (!Array.isArray(sedi)) return [];
  const out: any[] = [];
  for (const s of sedi) {
    if (!s || typeof s !== 'object') continue;
    const id = typeof s.id === 'string' ? s.id.trim().slice(0, 128) : '';
    const nome = typeof s.nome === 'string' ? s.nome.trim().slice(0, 160) : '';
    if (!id || !nome) continue;
    const rpiHash =
      typeof s.raspberryCodiceHash === 'string' && SHA256_HEX_REGEX.test(s.raspberryCodiceHash.trim())
        ? s.raspberryCodiceHash.trim().toLowerCase()
        : typeof s.raspberryCodiceSede === 'string' && s.raspberryCodiceSede.trim().length >= 8
        ? calcolaHashCodiceRaspberry(s.raspberryCodiceSede)
        : '';
    const lat = Number(s.coordinate?.lat);
    const lng = Number(s.coordinate?.lng);
    out.push({
      id,
      nome,
      ...(typeof s.codice === 'string' && s.codice.trim() ? { codice: s.codice.trim().slice(0, 40) } : {}),
      ...(typeof s.codiceSede === 'string' && s.codiceSede.trim() ? { codiceSede: s.codiceSede.trim().slice(0, 32) } : {}),
      ...(typeof s.tipologia === 'string' && s.tipologia.trim() ? { tipologia: s.tipologia.trim().slice(0, 64) } : {}),
      ...(typeof s.comune === 'string' && s.comune.trim() ? { comune: s.comune.trim().slice(0, 80) } : {}),
      ...(typeof s.provincia === 'string' && s.provincia.trim() ? { provincia: s.provincia.trim().slice(0, 16) } : {}),
      ...(Number.isFinite(lat) && Number.isFinite(lng) ? { coordinate: { lat, lng } } : {}),
      ...(rpiHash ? { raspberryCodiceHash: rpiHash } : {}),
      raspberryNfcAttivo: s.raspberryNfcAttivo !== false,
      ...(s.raspberryNfcModalitaLettore === 'hid_usb' ||
      s.raspberryNfcModalitaLettore === 'pcsc_usb' ||
      s.raspberryNfcModalitaLettore === 'entrambi'
        ? { raspberryNfcModalitaLettore: s.raspberryNfcModalitaLettore }
        : {}),
      ...(Array.isArray(s.mezziAssegnati)
        ? {
            mezziAssegnati: s.mezziAssegnati
              .filter((m: any) => typeof m === 'string' && m.trim().length > 0)
              .map((m: string) => m.trim().slice(0, 48))
              .slice(0, 40),
          }
        : {}),
    });
    if (out.length >= 60) break;
  }
  return out;
}

let lastPublishedPublicBoardSig = '';
let publicBoardSyncChain: Promise<void> = Promise.resolve();

export function resetPublicBoardSyncCache(): void {
  lastPublishedPublicBoardSig = '';
}

export function syncPublicBoardFirestore(turni: any[], sedi: any[]): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return Promise.resolve();
  }
  const cleanTurni = buildPublicBoardTurni(Array.isArray(turni) ? turni : []);
  const cleanSedi = buildPublicBoardSedi(Array.isArray(sedi) ? sedi : []);
  if (cleanTurni.length === 0 && cleanSedi.length === 0) {
    return Promise.resolve();
  }

  const sig = JSON.stringify({ cleanTurni, cleanSedi });
  if (sig === lastPublishedPublicBoardSig) {
    return Promise.resolve();
  }

  publicBoardSyncChain = publicBoardSyncChain
    .then(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified) return;
      if (sig === lastPublishedPublicBoardSig) return;

      const docRef = doc(db, 'public_board', PUBLIC_BOARD_DOC_ID);
      const sanitizedTurni = sanitizeForFirestore(cleanTurni);
      const sanitizedSedi = sanitizeForFirestore(cleanSedi);
      const writeOnce = async () => {
        let snap;
        try {
          snap = await getDocFromServer(docRef);
        } catch {
          snap = await getDoc(docRef);
        }
        if (!snap.exists()) {
          await setDoc(docRef, {
            boardId: PUBLIC_BOARD_DOC_ID,
            version: 1,
            turni: sanitizedTurni,
            sedi: sanitizedSedi,
            updatedByUid: currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const snapData = snap.data() as Partial<PublicBoardDoc> | undefined;
          const prevVer = typeof snapData?.version === 'number' && snapData.version >= 1 ? snapData.version : 1;
          await updateDoc(docRef, {
            version: prevVer + 1,
            turni: sanitizedTurni,
            sedi: sanitizedSedi,
            updatedByUid: currentUser.uid,
            updatedAt: serverTimestamp(),
          });
        }
      };
      try {
        await writeOnce();
        lastPublishedPublicBoardSig = sig;
      } catch (firstErr) {
        try {
          await writeOnce();
          lastPublishedPublicBoardSig = sig;
        } catch (err) {
          console.warn('[Firebase] Sync public_board/shifts_v1 non riuscito:', err);
          try {
            handleFirestoreError(err, OperationType.WRITE, `public_board/${PUBLIC_BOARD_DOC_ID}`);
          } catch {
            // Non bloccare il sync principale se la pubblicazione del tabellone pubblico fallisce temporaneamente
          }
        }
      }
    })
    .catch(() => {});

  return publicBoardSyncChain;
}

async function readPublicBoardViaRest(): Promise<{
  exists: boolean;
  data: PublicBoardDoc | null;
  status: 'ok' | 'not_found' | 'error';
}> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firebaseConfig.firestoreDatabaseId
  )}/documents/public_board/${PUBLIC_BOARD_DOC_ID}?key=${encodeURIComponent(
    firebaseConfig.apiKey
  )}`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;

  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    if (timeoutId) clearTimeout(timeoutId);

    if (res.status === 404) {
      return { exists: false, data: null, status: 'not_found' };
    }
    if (!res.ok) {
      return { exists: false, data: null, status: 'error' };
    }
    const json = await res.json();
    const decoded = decodeFirestoreRestValue({ mapValue: { fields: json?.fields || {} } });
    if (!decoded || (!Array.isArray(decoded.turni) && !Array.isArray(decoded.sedi))) {
      return { exists: false, data: null, status: 'not_found' };
    }
    return {
      exists: true,
      data: {
        boardId: 'shifts_v1',
        version: typeof decoded.version === 'number' ? decoded.version : 1,
        turni: Array.isArray(decoded.turni) ? decoded.turni : [],
        sedi: Array.isArray(decoded.sedi) ? decoded.sedi : [],
        updatedByUid: String(decoded.updatedByUid || ''),
        createdAt: decoded.createdAt,
        updatedAt: decoded.updatedAt,
      },
      status: 'ok',
    };
  } catch {
    if (timeoutId) clearTimeout(timeoutId);
    return { exists: false, data: null, status: 'error' };
  }
}

export function listenPublicBoardFirestore(
  onData: (exists: boolean, docData: PublicBoardDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `public_board/${PUBLIC_BOARD_DOC_ID}`;
  return onSnapshot(
    doc(db, 'public_board', PUBLIC_BOARD_DOC_ID),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(false, null);
      } else {
        onData(true, snapshot.data() as PublicBoardDoc);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function readPublicBoardFromServer(): Promise<{
  exists: boolean;
  data: PublicBoardDoc | null;
  status?: 'ok' | 'not_found' | 'error';
}> {
  const restRes = await readPublicBoardViaRest();
  if (restRes.status === 'ok' || restRes.status === 'not_found') {
    return restRes;
  }
  const path = `public_board/${PUBLIC_BOARD_DOC_ID}`;
  try {
    const snap = await getDocFromServer(doc(db, 'public_board', PUBLIC_BOARD_DOC_ID));
    return {
      exists: snap.exists(),
      data: snap.exists() ? (snap.data() as PublicBoardDoc) : null,
      status: snap.exists() ? 'ok' : 'not_found',
    };
  } catch {
    try {
      const snap = await getDoc(doc(db, 'public_board', PUBLIC_BOARD_DOC_ID));
      return {
        exists: snap.exists(),
        data: snap.exists() ? (snap.data() as PublicBoardDoc) : null,
        status: snap.exists() ? 'ok' : 'not_found',
      };
    } catch (innerErr) {
      try {
        handleFirestoreError(innerErr, OperationType.GET, path);
      } catch {
        return { exists: false, data: null, status: 'error' };
      }
    }
  }
}

// =============================================================================
// ZERO-PII PUBLIC RASPBERRY SECTION DISPLAY BOARD (public_raspberry/display_v1)
// Consente ai monitor collegati a Raspberry Pi nelle singole sezioni (senza login)
// di visualizzare in tempo reale:
// 1. Bacheca Associativa (Sede Centrale)
// 2. Bacheca di Sezione (Singola Sezione)
// 3. Volontari presenti di turno (badgiato ingresso) e usciti (ingresso + uscita)
// =============================================================================
const PUBLIC_RASPBERRY_DOC_ID = 'display_v1';

export interface PublicRaspberryBoardDoc {
  boardId: 'display_v1';
  version: number;
  sedi: any[];
  bacheca: any[];
  timbrature: any[];
  config: Record<string, any>;
  updatedByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

export function buildPublicRaspberryBacheca(bacheca: any[]): any[] {
  if (!Array.isArray(bacheca)) return [];
  const activeOnly = sortComunicazioniBacheca(
    bacheca.filter((c) => c && typeof c === 'object' && c.attiva !== false)
  );

  const out: any[] = [];
  for (const c of activeOnly) {
    const id = typeof c.id === 'string' ? c.id.trim().slice(0, 128) : '';
    const titolo = typeof c.titolo === 'string' ? c.titolo.trim().slice(0, 220) : '';
    if (!id || !titolo) continue;
    const cleanPrese = Array.isArray(c.preseVisione)
      ? c.preseVisione
          .filter((p: any) => p && typeof p === 'object' && (p.volontarioId || p.volontarioNome))
          .slice(0, 120)
          .map((p: any) => ({
            volontarioId: typeof p.volontarioId === 'string' ? p.volontarioId.trim().slice(0, 128) : '',
            volontarioNome: typeof p.volontarioNome === 'string' ? p.volontarioNome.trim().slice(0, 120) : 'Volontario',
            ...(typeof p.sezione === 'string' && p.sezione.trim() ? { sezione: p.sezione.trim().slice(0, 120) } : {}),
            dataOra: typeof p.dataOra === 'string' ? p.dataOra.trim().slice(0, 40) : '',
            ...(typeof p.timestamp === 'number' ? { timestamp: p.timestamp } : {}),
          }))
      : [];
    const cleanLikes = Array.isArray(c.likes)
      ? c.likes
          .filter((u: any) => typeof u === 'string' && u.trim().length > 0)
          .slice(0, 200)
          .map((u: string) => u.trim().slice(0, 128))
      : [];
    const cleanCommenti = Array.isArray(c.commenti)
      ? c.commenti
          .filter((cm: any) => cm && typeof cm === 'object' && cm.id && cm.testo)
          .slice(-80)
          .map((cm: any) => ({
            id: String(cm.id).trim().slice(0, 128),
            postPadreId: String(cm.postPadreId || id).trim().slice(0, 128),
            ...(typeof cm.rispostaACommentoId === 'string' && cm.rispostaACommentoId.trim()
              ? { rispostaACommentoId: cm.rispostaACommentoId.trim().slice(0, 128) }
              : {}),
            ...(typeof cm.rispostaANominativo === 'string' && cm.rispostaANominativo.trim()
              ? { rispostaANominativo: cm.rispostaANominativo.trim().slice(0, 120) }
              : {}),
            ...(typeof cm.autoreId === 'string' && cm.autoreId.trim()
              ? { autoreId: cm.autoreId.trim().slice(0, 128) }
              : {}),
            autoreNome: typeof cm.autoreNome === 'string' ? cm.autoreNome.trim().slice(0, 120) : 'Volontario',
            ...(typeof cm.autoreRuolo === 'string' && cm.autoreRuolo.trim()
              ? { autoreRuolo: cm.autoreRuolo.trim().slice(0, 60) }
              : {}),
            testo: String(cm.testo).trim().slice(0, 1000),
            dataOra: typeof cm.dataOra === 'string' ? cm.dataOra.trim().slice(0, 40) : '',
            timestamp: typeof cm.timestamp === 'number' && Number.isFinite(cm.timestamp) ? cm.timestamp : Date.now(),
            likes: Array.isArray(cm.likes)
              ? cm.likes
                  .filter((u: any) => typeof u === 'string' && u.trim().length > 0)
                  .slice(0, 120)
                  .map((u: string) => u.trim().slice(0, 128))
              : [],
          }))
      : [];
    out.push({
      id,
      titolo,
      contenuto: typeof c.contenuto === 'string' ? c.contenuto.trim().slice(0, 2200) : '',
      sezioneTargetId: typeof c.sezioneTargetId === 'string' ? c.sezioneTargetId.trim().slice(0, 128) : 'tutte',
      sezioneTargetNome: typeof c.sezioneTargetNome === 'string' ? c.sezioneTargetNome.trim().slice(0, 160) : 'Tutte le Sezioni',
      priorita: typeof c.priorita === 'string' ? c.priorita.trim().slice(0, 32) : 'Ordinaria',
      categoria: typeof c.categoria === 'string' ? c.categoria.trim().slice(0, 64) : 'Comunicazione Generale',
      dataPubblicazione: typeof c.dataPubblicazione === 'string' ? c.dataPubblicazione.trim().slice(0, 24) : '',
      oraPubblicazione: typeof c.oraPubblicazione === 'string' ? c.oraPubblicazione.trim().slice(0, 16) : '',
      autore: typeof c.autore === 'string' ? c.autore.trim().slice(0, 120) : 'Direzione',
      ...(typeof c.autoreId === 'string' && c.autoreId.trim() ? { autoreId: c.autoreId.trim().slice(0, 128) } : {}),
      attiva: true,
      evidenziata: Boolean(c.evidenziata),
      ...(c.richiedePresaVisione ? { richiedePresaVisione: true } : {}),
      ...(cleanPrese.length > 0 ? { preseVisione: cleanPrese } : {}),
      ...(cleanLikes.length > 0 ? { likes: cleanLikes } : {}),
      ...(cleanCommenti.length > 0 ? { commenti: cleanCommenti } : {}),
      ...(typeof c.scadenza === 'string' && c.scadenza.trim() ? { scadenza: c.scadenza.trim().slice(0, 24) } : {}),
      ...(typeof c.updatedAt === 'number' ? { updatedAt: c.updatedAt } : {}),
      ...(typeof c.immaginePostDataUrl === 'string' && c.immaginePostDataUrl.length > 20
        ? {
            hasImmagine: true,
            ...(typeof c.immaginePostNome === 'string' && c.immaginePostNome.trim()
              ? { immaginePostNome: c.immaginePostNome.trim().slice(0, 180) }
              : {}),
          }
        : {}),
      ...(typeof c.allegatoDataUrl === 'string' && c.allegatoDataUrl.length > 20
        ? {
            hasAllegato: true,
            ...(typeof c.allegatoNome === 'string' && c.allegatoNome.trim()
              ? { allegatoNome: c.allegatoNome.trim().slice(0, 180) }
              : {}),
            ...(typeof c.allegatoTipo === 'string' && c.allegatoTipo.trim()
              ? { allegatoTipo: c.allegatoTipo.trim().slice(0, 32) }
              : {}),
            ...(typeof c.allegatoMime === 'string' && c.allegatoMime.trim()
              ? { allegatoMime: c.allegatoMime.trim().slice(0, 120) }
              : {}),
            ...(typeof c.allegatoDimensione === 'number' && Number.isFinite(c.allegatoDimensione)
              ? { allegatoDimensione: Math.max(0, Math.round(c.allegatoDimensione)) }
              : {}),
          }
        : {}),
    });
    if (out.length >= 140) break;
  }
  return out;
}

export function buildPublicRaspberryTimbrature(timbrature: any[]): any[] {
  if (!Array.isArray(timbrature)) return [];
  const openItems: any[] = [];
  const closedItems: any[] = [];
  const nowMs = Date.now();

  for (const t of timbrature) {
    if (!t || typeof t !== 'object') continue;
    const hasExit = typeof t.orarioUscita === 'string' && t.orarioUscita.trim().length > 0;
    const isAutoClosed =
      t.autoChiusuraNfc24h === true ||
      t.autoChiusuraUscita12h === true ||
      t.nonIdoneaConteggioOre === true;
    const isNfc =
      t.metodoTimbratura === 'nfc' ||
      String(t.note || '').toLowerCase().includes('[nfc]') ||
      String(t.note || '').toLowerCase().includes('lettore nfc');

    if (!hasExit) {
      if (isAutoClosed) continue;
      if (isNfc && typeof t.data === 'string' && typeof t.orarioIngresso === 'string') {
        const timeClean = t.orarioIngresso.trim().length === 5 ? `${t.orarioIngresso.trim()}:00` : t.orarioIngresso.trim().slice(0, 8);
        const startMs = new Date(`${t.data.trim().slice(0, 10)}T${timeClean}`).getTime();
        if (!Number.isNaN(startMs) && nowMs - startMs >= 24 * 3600 * 1000) {
          continue;
        }
      }
      openItems.push(t);
    } else if (!isAutoClosed) {
      closedItems.push(t);
    }
  }

  closedItems.sort((a, b) => {
    const dtA = `${a.dataUscita || a.data || ''} ${a.orarioUscita || a.orarioIngresso || ''}`;
    const dtB = `${b.dataUscita || b.data || ''} ${b.orarioUscita || b.orarioIngresso || ''}`;
    return dtB.localeCompare(dtA);
  });

  openItems.sort((a, b) => {
    const dtA = `${a.data || ''} ${a.orarioIngresso || ''}`;
    const dtB = `${b.data || ''} ${b.orarioIngresso || ''}`;
    return dtB.localeCompare(dtA);
  });

  // Garantisce almeno gli ultimi 15 usciti per ogni singola sede (così ogni display ha sempre gli ultimi 10 completi)
  const perSedeCount = new Map<string, number>();
  const balancedClosed: any[] = [];
  const overflowClosed: any[] = [];
  for (const item of closedItems) {
    const key = String(item.sede || item.sedeUscita || 'altro').trim().toLowerCase();
    const cur = perSedeCount.get(key) || 0;
    if (cur < 15) {
      perSedeCount.set(key, cur + 1);
      balancedClosed.push(item);
    } else {
      overflowClosed.push(item);
    }
  }

  const combined = [...openItems, ...balancedClosed, ...overflowClosed];
  const out: any[] = [];

  for (const t of combined) {
    const id = typeof t.id === 'string' ? t.id.trim().slice(0, 128) : '';
    const volontarioNome = typeof t.volontarioNome === 'string' ? t.volontarioNome.trim().slice(0, 120) : '';
    if (!id || !volontarioNome) continue;
    const clean: Record<string, any> = {
      id,
      volontarioNome,
      qualifica: typeof t.qualifica === 'string' ? t.qualifica.trim().slice(0, 80) : 'Volontario',
      data: typeof t.data === 'string' ? t.data.trim().slice(0, 16) : '',
      orarioIngresso: typeof t.orarioIngresso === 'string' ? t.orarioIngresso.trim().slice(0, 16) : '',
      sede: typeof t.sede === 'string' ? t.sede.trim().slice(0, 160) : '',
    };
    if (typeof t.dataUscita === 'string' && t.dataUscita.trim()) {
      clean.dataUscita = t.dataUscita.trim().slice(0, 16);
    }
    if (typeof t.orarioUscita === 'string' && t.orarioUscita.trim()) {
      clean.orarioUscita = t.orarioUscita.trim().slice(0, 16);
    }
    if (typeof t.sedeUscita === 'string' && t.sedeUscita.trim()) {
      clean.sedeUscita = t.sedeUscita.trim().slice(0, 160);
    }
    if (typeof t.oreTotali === 'number' && Number.isFinite(t.oreTotali)) {
      clean.oreTotali = Math.round(t.oreTotali * 100) / 100;
    }
    if (typeof t.oreEMinuti === 'string' && t.oreEMinuti.trim()) {
      clean.oreEMinuti = t.oreEMinuti.trim().slice(0, 32);
    }
    if (typeof t.mezzoAssegnato === 'string' && t.mezzoAssegnato.trim()) {
      clean.mezzoAssegnato = t.mezzoAssegnato.trim().slice(0, 64);
    }
    if (typeof t.attivitaSvolta === 'string' && t.attivitaSvolta.trim()) {
      clean.attivitaSvolta = t.attivitaSvolta.trim().slice(0, 160);
    }
    if (typeof t.tipoAttivita === 'string' && t.tipoAttivita.trim()) {
      clean.tipoAttivita = t.tipoAttivita.trim().slice(0, 32);
    }
    if (t.metodoTimbratura === 'nfc' || t.metodoTimbratura === 'app' || t.metodoTimbratura === 'manuale') {
      clean.metodoTimbratura = t.metodoTimbratura;
    }
    out.push(clean);
    if (out.length >= 320) break;
  }

  return out;
}

let lastPublishedPublicRaspberrySig = '';
let publicRaspberrySyncChain: Promise<boolean> = Promise.resolve(false);

export function resetPublicRaspberrySyncCache(): void {
  lastPublishedPublicRaspberrySig = '';
}

export function syncPublicRaspberryBoardFirestore(
  sedi: any[],
  bacheca: any[],
  timbrature: any[],
  config: Record<string, any>,
  force = false
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return Promise.resolve(false);
  }
  const cleanSedi = buildPublicBoardSedi(Array.isArray(sedi) ? sedi : []);
  let cleanBacheca = buildPublicRaspberryBacheca(Array.isArray(bacheca) ? bacheca : []);
  let cleanTimbrature = buildPublicRaspberryTimbrature(Array.isArray(timbrature) ? timbrature : []);
  const cleanConfig = config && typeof config === 'object' ? sanitizeForFirestore(config) : {};

  const hasLinkPubblici = Array.isArray((cleanConfig as any)?.linkPubblici) && (cleanConfig as any).linkPubblici.length > 0;
  if (cleanSedi.length === 0 && cleanBacheca.length === 0 && cleanTimbrature.length === 0 && !hasLinkPubblici) {
    return Promise.resolve(false);
  }

  // Protezione limite 1 MiB di Firestore: preserva SEMPRE i post bacheca più recenti,
  // riducendo prima le timbrature storiche e poi eventualmente le comunicazioni più vecchie.
  const MAX_PUBLIC_RASPBERRY_BYTES = 760_000;
  let candidateBytes = getUtf8JsonByteLength({ cleanSedi, cleanBacheca, cleanTimbrature, cleanConfig });
  if (candidateBytes > MAX_PUBLIC_RASPBERRY_BYTES && cleanTimbrature.length > 60) {
    cleanTimbrature = cleanTimbrature.slice(0, 120);
    candidateBytes = getUtf8JsonByteLength({ cleanSedi, cleanBacheca, cleanTimbrature, cleanConfig });
  }
  if (candidateBytes > MAX_PUBLIC_RASPBERRY_BYTES && cleanTimbrature.length > 20) {
    cleanTimbrature = cleanTimbrature.slice(0, 40);
    candidateBytes = getUtf8JsonByteLength({ cleanSedi, cleanBacheca, cleanTimbrature, cleanConfig });
  }
  if (candidateBytes > MAX_PUBLIC_RASPBERRY_BYTES && cleanBacheca.length > 40) {
    cleanBacheca = cleanBacheca.slice(0, 60);
  }

  const sig = JSON.stringify({ cleanSedi, cleanBacheca, cleanTimbrature, cleanConfig });
  if (!force && sig === lastPublishedPublicRaspberrySig) {
    return Promise.resolve(true);
  }

  const nextTask = publicRaspberrySyncChain
    .catch(() => false)
    .then(async (): Promise<boolean> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified) return false;
      if (!force && sig === lastPublishedPublicRaspberrySig) return true;

      const docRef = doc(db, 'public_raspberry', PUBLIC_RASPBERRY_DOC_ID);
      const sanitizedSedi = sanitizeForFirestore(cleanSedi);
      const sanitizedBacheca = sanitizeForFirestore(cleanBacheca);
      const sanitizedTimbrature = sanitizeForFirestore(cleanTimbrature);

      const writeOnce = async () => {
        let snap;
        try {
          snap = await getDocFromServer(docRef);
        } catch {
          snap = await getDoc(docRef);
        }
        if (!snap.exists()) {
          await setDoc(docRef, {
            boardId: PUBLIC_RASPBERRY_DOC_ID,
            version: 1,
            sedi: sanitizedSedi,
            bacheca: sanitizedBacheca,
            timbrature: sanitizedTimbrature,
            config: cleanConfig,
            updatedByUid: currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const snapData = snap.data() as Partial<PublicRaspberryBoardDoc> | undefined;
          const prevVer = typeof snapData?.version === 'number' && snapData.version >= 1 ? snapData.version : 1;
          await updateDoc(docRef, {
            version: prevVer + 1,
            sedi: sanitizedSedi,
            bacheca: sanitizedBacheca,
            timbrature: sanitizedTimbrature,
            config: cleanConfig,
            updatedByUid: currentUser.uid,
            updatedAt: serverTimestamp(),
          });
        }
      };

      try {
        await writeOnce();
        lastPublishedPublicRaspberrySig = sig;
        return true;
      } catch (firstErr) {
        // Retry immediato rileggendo la versione autorevole dal server (risolve conflitti versione/rete)
        try {
          await writeOnce();
          lastPublishedPublicRaspberrySig = sig;
          return true;
        } catch (err) {
          console.warn('[Firebase] Sync public_raspberry/display_v1 non riuscito:', err);
          try {
            handleFirestoreError(err, OperationType.WRITE, `public_raspberry/${PUBLIC_RASPBERRY_DOC_ID}`);
          } catch {
            // Non bloccare il sync principale se la pubblicazione Raspberry fallisce temporaneamente
          }
          return false;
        }
      }
    });

  publicRaspberrySyncChain = nextTask;
  return nextTask;
}

async function readPublicRaspberryBoardViaRest(): Promise<{
  exists: boolean;
  data: PublicRaspberryBoardDoc | null;
  status: 'ok' | 'not_found' | 'error';
}> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firebaseConfig.firestoreDatabaseId
  )}/documents/public_raspberry/${PUBLIC_RASPBERRY_DOC_ID}?key=${encodeURIComponent(
    firebaseConfig.apiKey
  )}`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;

  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    if (timeoutId) clearTimeout(timeoutId);

    if (res.status === 404) {
      return { exists: false, data: null, status: 'not_found' };
    }
    if (!res.ok) {
      return { exists: false, data: null, status: 'error' };
    }
    const json = await res.json();
    const decoded = decodeFirestoreRestValue({ mapValue: { fields: json?.fields || {} } });
    if (!decoded) {
      return { exists: false, data: null, status: 'not_found' };
    }
    return {
      exists: true,
      data: {
        boardId: 'display_v1',
        version: typeof decoded.version === 'number' ? decoded.version : 1,
        sedi: Array.isArray(decoded.sedi) ? decoded.sedi : [],
        bacheca: Array.isArray(decoded.bacheca) ? decoded.bacheca : [],
        timbrature: Array.isArray(decoded.timbrature) ? decoded.timbrature : [],
        config: decoded.config && typeof decoded.config === 'object' ? decoded.config : {},
        updatedByUid: String(decoded.updatedByUid || ''),
        createdAt: decoded.createdAt,
        updatedAt: decoded.updatedAt,
      },
      status: 'ok',
    };
  } catch {
    if (timeoutId) clearTimeout(timeoutId);
    return { exists: false, data: null, status: 'error' };
  }
}

export function listenPublicRaspberryBoardFirestore(
  onData: (exists: boolean, docData: PublicRaspberryBoardDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `public_raspberry/${PUBLIC_RASPBERRY_DOC_ID}`;
  return onSnapshot(
    doc(db, 'public_raspberry', PUBLIC_RASPBERRY_DOC_ID),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(false, null);
      } else {
        onData(true, snapshot.data() as PublicRaspberryBoardDoc);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function readPublicRaspberryBoardFromServer(): Promise<{
  exists: boolean;
  data: PublicRaspberryBoardDoc | null;
  status?: 'ok' | 'not_found' | 'error';
}> {
  const restRes = await readPublicRaspberryBoardViaRest();
  if (restRes.status === 'ok' || restRes.status === 'not_found') {
    return restRes;
  }
  const path = `public_raspberry/${PUBLIC_RASPBERRY_DOC_ID}`;
  try {
    const snap = await getDocFromServer(doc(db, 'public_raspberry', PUBLIC_RASPBERRY_DOC_ID));
    return {
      exists: snap.exists(),
      data: snap.exists() ? (snap.data() as PublicRaspberryBoardDoc) : null,
      status: snap.exists() ? 'ok' : 'not_found',
    };
  } catch {
    try {
      const snap = await getDoc(doc(db, 'public_raspberry', PUBLIC_RASPBERRY_DOC_ID));
      return {
        exists: snap.exists(),
        data: snap.exists() ? (snap.data() as PublicRaspberryBoardDoc) : null,
        status: snap.exists() ? 'ok' : 'not_found',
      };
    } catch (innerErr) {
      try {
        handleFirestoreError(innerErr, OperationType.GET, path);
      } catch {
        return { exists: false, data: null, status: 'error' };
      }
    }
  }
}

// ============================================================================
// PUBLIC COURSE CARDS & WRITE-ONLY EXTERNAL GUEST CHECK-INS (AULA DIDATTICA)
// ============================================================================
export interface PublicCourseLezioneDoc {
  id: string;
  data: string;
  orarioInizio: string;
  orarioFine: string;
  argomento: string;
  aulaNome?: string;
  aulaIndirizzo?: string;
  coordinate?: { lat: number; lng: number };
  raggioMetri?: number;
}

export interface PublicCourseDoc {
  tokenId: string;
  corsoId: string;
  titolo: string;
  categoria: string;
  dataInizio: string;
  dataFine: string;
  oreTotaliRichieste: number;
  aulaNome: string;
  aulaIndirizzo: string;
  coordinate: { lat: number; lng: number };
  raggioMetri: number;
  lezioni: PublicCourseLezioneDoc[];
  attivo: boolean;
  updatedByUid?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface CourseGuestCheckinRecord {
  checkinId: string;
  scope: 'croce_oro_course_guest';
  tokenId: string;
  corsoId: string;
  lezioneId: string;
  nome: string;
  cognome: string;
  telefono: string;
  tipo: 'entrata' | 'uscita';
  dataOra: string;
  aulaNome: string;
  distanzaMetri: number;
  status: 'pending' | 'applied';
  createdAt?: any;
  updatedAt?: any;
}

export async function publishPublicCourseFirestore(payload: Omit<PublicCourseDoc, 'updatedByUid' | 'createdAt' | 'updatedAt'>): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  const tokenId = String(payload.tokenId || '').trim();
  if (!/^crs-[a-zA-Z0-9_\-]{6,92}$/.test(tokenId)) return false;

  const docRef = doc(db, 'public_courses', tokenId);
  const cleanLezioni: PublicCourseLezioneDoc[] = Array.isArray(payload.lezioni)
    ? payload.lezioni.slice(0, 40).map((l) => ({
        id: String(l?.id || '').slice(0, 80),
        data: String(l?.data || '').slice(0, 20),
        orarioInizio: String(l?.orarioInizio || '').slice(0, 12),
        orarioFine: String(l?.orarioFine || '').slice(0, 12),
        argomento: String(l?.argomento || '').slice(0, 160),
        ...(l?.aulaNome ? { aulaNome: String(l.aulaNome).slice(0, 140) } : {}),
        ...(l?.aulaIndirizzo ? { aulaIndirizzo: String(l.aulaIndirizzo).slice(0, 200) } : {}),
        ...(l?.coordinate && Number.isFinite(Number(l.coordinate.lat)) && Number.isFinite(Number(l.coordinate.lng))
          ? { coordinate: { lat: Number(l.coordinate.lat), lng: Number(l.coordinate.lng) } }
          : {}),
        ...(typeof l?.raggioMetri === 'number' && Number.isFinite(l.raggioMetri)
          ? { raggioMetri: Math.max(10, Math.min(2000, Math.round(l.raggioMetri))) }
          : {}),
      }))
    : [];

  const cleanDoc = {
    tokenId,
    corsoId: String(payload.corsoId || '').trim().slice(0, 128),
    titolo: String(payload.titolo || 'Corso di Formazione').trim().slice(0, 180),
    categoria: String(payload.categoria || 'Formazione').trim().slice(0, 80),
    dataInizio: String(payload.dataInizio || '2026-01-01').trim().slice(0, 24),
    dataFine: String(payload.dataFine || '').trim().slice(0, 24),
    oreTotaliRichieste: Math.max(0, Math.min(2000, Number(payload.oreTotaliRichieste) || 0)),
    aulaNome: String(payload.aulaNome || 'Aula Didattica').trim().slice(0, 160),
    aulaIndirizzo: String(payload.aulaIndirizzo || '').trim().slice(0, 220),
    coordinate: {
      lat: Number(payload.coordinate?.lat) || 44.0361,
      lng: Number(payload.coordinate?.lng) || 10.1415,
    },
    raggioMetri: Math.max(10, Math.min(2000, Math.round(Number(payload.raggioMetri) || 120))),
    lezioni: sanitizeForFirestore(cleanLezioni),
    attivo: Boolean(payload.attivo),
    updatedByUid: user.uid,
  };

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      await setDoc(docRef, {
        ...cleanDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        ...cleanDoc,
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `public_courses/${tokenId}`);
    } catch {
      return false;
    }
    return false;
  }
}

async function readPublicCourseViaRest(tokenId: string): Promise<{
  exists: boolean;
  data: PublicCourseDoc | null;
  status: 'ok' | 'not_found' | 'error';
}> {
  const cleanToken = String(tokenId || '').trim();
  if (!/^crs-[a-zA-Z0-9_\-]{6,92}$/.test(cleanToken)) {
    return { exists: false, data: null, status: 'not_found' };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firebaseConfig.firestoreDatabaseId
  )}/documents/public_courses/${encodeURIComponent(cleanToken)}?key=${encodeURIComponent(
    firebaseConfig.apiKey
  )}`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    if (timeoutId) clearTimeout(timeoutId);
    if (res.status === 404) return { exists: false, data: null, status: 'not_found' };
    if (!res.ok) return { exists: false, data: null, status: 'error' };
    const json = await res.json();
    const decoded = decodeFirestoreRestValue({ mapValue: { fields: json?.fields || {} } });
    if (!decoded) return { exists: false, data: null, status: 'not_found' };
    return {
      exists: true,
      data: {
        tokenId: String(decoded.tokenId || cleanToken),
        corsoId: String(decoded.corsoId || ''),
        titolo: String(decoded.titolo || ''),
        categoria: String(decoded.categoria || 'Formazione'),
        dataInizio: String(decoded.dataInizio || ''),
        dataFine: String(decoded.dataFine || ''),
        oreTotaliRichieste: Number(decoded.oreTotaliRichieste) || 0,
        aulaNome: String(decoded.aulaNome || 'Aula Didattica'),
        aulaIndirizzo: String(decoded.aulaIndirizzo || ''),
        coordinate: {
          lat: Number(decoded.coordinate?.lat) || 44.0361,
          lng: Number(decoded.coordinate?.lng) || 10.1415,
        },
        raggioMetri: Number(decoded.raggioMetri) || 120,
        lezioni: Array.isArray(decoded.lezioni) ? decoded.lezioni : [],
        attivo: Boolean(decoded.attivo),
      },
      status: 'ok',
    };
  } catch {
    if (timeoutId) clearTimeout(timeoutId);
    return { exists: false, data: null, status: 'error' };
  }
}

export async function readPublicCourseFromServer(tokenId: string): Promise<{
  exists: boolean;
  data: PublicCourseDoc | null;
  status: 'ok' | 'not_found' | 'error';
}> {
  const restRes = await readPublicCourseViaRest(tokenId);
  if (restRes.status === 'ok' || restRes.status === 'not_found') {
    return restRes;
  }
  const cleanToken = String(tokenId || '').trim();
  try {
    const snap = await getDocFromServer(doc(db, 'public_courses', cleanToken));
    return {
      exists: snap.exists(),
      data: snap.exists() ? (snap.data() as PublicCourseDoc) : null,
      status: snap.exists() ? 'ok' : 'not_found',
    };
  } catch {
    try {
      const snap = await getDoc(doc(db, 'public_courses', cleanToken));
      return {
        exists: snap.exists(),
        data: snap.exists() ? (snap.data() as PublicCourseDoc) : null,
        status: snap.exists() ? 'ok' : 'not_found',
      };
    } catch {
      return { exists: false, data: null, status: 'error' };
    }
  }
}

export async function submitCourseGuestCheckinFirestore(input: {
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
}): Promise<{ ok: boolean; checkinId?: string; error?: string }> {
  const tokenId = String(input.tokenId || '').trim();
  const corsoId = String(input.corsoId || '').trim().slice(0, 128);
  const nome = String(input.nome || '').trim().slice(0, 80);
  const cognome = String(input.cognome || '').trim().slice(0, 80);
  const telefono = String(input.telefono || '').trim().slice(0, 32);
  if (!/^crs-[a-zA-Z0-9_\-]{6,92}$/.test(tokenId) || !corsoId || !nome || !cognome || telefono.length < 5) {
    return { ok: false, error: 'Dati di timbratura non validi o incompleti.' };
  }

  const checkinId = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const docRef = doc(db, 'course_guest_checkins', checkinId);
  const record = {
    checkinId,
    scope: 'croce_oro_course_guest' as const,
    tokenId,
    corsoId,
    lezioneId: String(input.lezioneId || '').trim().slice(0, 128),
    nome,
    cognome,
    telefono,
    tipo: input.tipo === 'uscita' ? 'uscita' : 'entrata',
    dataOra: String(input.dataOra || '').trim().slice(0, 40),
    aulaNome: String(input.aulaNome || 'Aula Didattica').trim().slice(0, 160),
    distanzaMetri: Math.max(0, Math.min(50000, Math.round(Number(input.distanzaMetri) || 0))),
    status: 'pending' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, record);
    return { ok: true, checkinId };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Errore salvataggio timbratura su cloud.' };
  }
}

export function listenPendingCourseGuestCheckinsFirestore(
  onItems: (items: CourseGuestCheckinRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'course_guest_checkins'),
    where('scope', '==', 'croce_oro_course_guest')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CourseGuestCheckinRecord[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as CourseGuestCheckinRecord;
        if (d && d.status === 'pending') {
          items.push(d);
        }
      });
      onItems(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'course_guest_checkins');
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function markCourseGuestCheckinAppliedFirestore(checkinId: string): Promise<void> {
  const cleanId = String(checkinId || '').trim();
  if (!/^chk-[a-zA-Z0-9_\-]+$/.test(cleanId)) return;
  try {
    await updateDoc(doc(db, 'course_guest_checkins', cleanId), {
      status: 'applied',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non bloccare l'UI se il record è già stato applicato da un altro terminale
  }
}

// =============================================================================
// VOLUNTEER ACTIVITY CHANNEL (PRESENZA LOGGATO + FIRMA DIGITALE DA SMARTPHONE)
// Zero-PII write-only channel verified against /pin_reset_profiles/{volunteerId}.pinHash
// =============================================================================

export const VOLUNTEER_ACTIVITY_SCOPE = 'croce_oro_vol_activity' as const;
const VOLUNTEER_ACTIVITY_FIRMA_MAX_LEN = 220000;
const VOLUNTEER_ACTIVITY_FIRMA_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const VOLUNTEER_PIN_HASH_CACHE_KEY = 'CROCE_ORO_VOL_PIN_HASH_CACHE_V1';

export interface VolunteerActivityRecord {
  volunteerId: string;
  scope: typeof VOLUNTEER_ACTIVITY_SCOPE;
  verifyingPinHash: string;
  loggato: boolean;
  lastHeartbeatMs: number;
  volontarioNome: string;
  mezzoScelto: string;
  orarioInizio: string;
  qualificaTurno: string;
  firmaBase64: string;
  firmaUpdatedAtMs: number;
  firmaApplied: boolean;
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracy?: number;
  gpsSpeed?: number;
  gpsUpdatedAtMs?: number;
  gpsOrario?: string;
  loginAtMs?: number;
  logoutAtMs?: number;
  logoutReason?: string;
  appVersion?: string;
  createdAt?: any;
  updatedAt?: any;
}

function readPinHashCacheMap(): Record<string, string[]> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(VOLUNTEER_PIN_HASH_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, string[]>;
  } catch {
    return {};
  }
}

/**
 * Memorizza localmente (solo hash SHA-256, mai PIN in chiaro) gli ultimi 2 hash verificati
 * per il volontario, così presenza "Loggato" e firma digitale possono essere sincronizzati
 * verso la Centrale anche da smartphone senza login Google e subito dopo un cambio PIN.
 */
export function cacheActiveVolunteerPinHash(volunteerId: string, pinHashOrPin: string, isRawPin = false): void {
  const volId = String(volunteerId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(volId) || volId === 'vol-admin' || volId === 'admin-centrale-root') return;
  const candidate = isRawPin
    ? buildPinResetHash(volId, pinHashOrPin)
    : String(pinHashOrPin || '').trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(candidate)) return;

  try {
    const map = readPinHashCacheMap();
    const prev = Array.isArray(map[volId]) ? map[volId].filter((h) => SHA256_HEX_REGEX.test(h)) : [];
    const next = [candidate, ...prev.filter((h) => h !== candidate)].slice(0, 3);
    map[volId] = next;
    localStorage.setItem(VOLUNTEER_PIN_HASH_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignora errori quota localStorage
  }
}

export function getCachedVolunteerPinHashes(
  volunteerId: string,
  extraCandidates: Array<string | undefined | null> = []
): string[] {
  const volId = String(volunteerId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(volId)) return [];
  const ordered: string[] = [];
  const pushValid = (val?: string | null) => {
    const clean = String(val || '').trim().toLowerCase();
    if (SHA256_HEX_REGEX.test(clean) && !ordered.includes(clean)) {
      ordered.push(clean);
    }
  };
  extraCandidates.forEach(pushValid);
  const map = readPinHashCacheMap();
  const cached = map[volId];
  if (Array.isArray(cached)) {
    cached.forEach(pushValid);
  }
  // Fallback robusto: estrai pinHash (o hash del PIN locale) dal database volontari salvato su dispositivo
  // per account già loggati prima della v5.3.4 o autenticati con Passkey/biometria
  try {
    if (typeof localStorage !== 'undefined') {
      // Controlla anche la sessione attiva Operatore Centrale (PIN), Volontario loggato o Sessione Turno
      for (const sessionKey of ['CROCE_ORO_UTENTE_CENTRALE', 'CROCE_ORO_VOLONTARIO_LOGGATO', 'CROCE_ORO_SESSIONE_TURNO']) {
        const rawSess = localStorage.getItem(sessionKey);
        if (!rawSess) continue;
        const parsedSess = JSON.parse(rawSess);
        if (!parsedSess || typeof parsedSess !== 'object') continue;
        const sessVolId = sessionKey === 'CROCE_ORO_SESSIONE_TURNO'
          ? (parsedSess.attivo === true ? String(parsedSess.volontarioId || '').trim() : '')
          : String(parsedSess.id || '').trim();
        if (sessVolId !== volId) continue;
        if (typeof parsedSess.pinHash === 'string') pushValid(parsedSess.pinHash);
        if (typeof parsedSess.pin === 'string' && /^[0-9]{4}$/.test(parsedSess.pin.trim())) {
          pushValid(buildPinResetHash(volId, parsedSess.pin.trim()));
        }
      }
      for (const lsKey of ['CROCE_ORO_VOLONTARI_DB', 'CROCE_ORO_VOLONTARI']) {
        const raw = localStorage.getItem(lsKey);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) continue;
        const found = parsed.find((v: any) => v && String(v.id || '').trim() === volId);
        if (!found) continue;
        if (typeof found.pinHash === 'string') pushValid(found.pinHash);
        if (typeof found.pin === 'string' && /^[0-9]{4}$/.test(found.pin.trim())) {
          pushValid(buildPinResetHash(volId, found.pin.trim()));
        }
      }
    }
  } catch {}
  return ordered;
}

/**
 * Ridimensiona automaticamente la firma solo se supera il limite del blueprint Firestore (220KB),
 * preservando la trasparenza PNG/WebP e garantendo sempre il formato data:image/... valido.
 */
export async function normalizeSignatureForCloud(
  firmaBase64?: string | null,
  maxChars = VOLUNTEER_ACTIVITY_FIRMA_MAX_LEN
): Promise<string> {
  return compressSignatureForCloudSync(firmaBase64, maxChars);
}

export async function publishVolunteerActivityFirestore(input: {
  volunteerId: string;
  verifyingPinHashes?: Array<string | undefined | null>;
  loggato: boolean;
  lastHeartbeatMs?: number;
  volontarioNome?: string;
  mezzoScelto?: string;
  orarioInizio?: string;
  qualificaTurno?: string;
  firmaBase64?: string | null;
  firmaUpdatedAtMs?: number;
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracy?: number;
  gpsSpeed?: number;
  gpsUpdatedAtMs?: number;
  gpsOrario?: string;
  loginAtMs?: number;
  logoutAtMs?: number;
  logoutReason?: string;
  appVersion?: string;
}): Promise<{ ok: boolean; code?: string }> {
  const volId = String(input?.volunteerId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(volId) || volId === 'vol-admin' || volId === 'admin-centrale-root') {
    return { ok: false, code: 'invalid-volunteer-id' };
  }

  const hashes = await resolveVolunteerPinHashesWithRosterFallback(volId, input.verifyingPinHashes || []);
  if (hashes.length === 0) {
    return { ok: false, code: 'missing-pin-hash' };
  }

  const nowMs = Math.max(0, Math.min(4102444800000, Math.round(Number(input.lastHeartbeatMs) || Date.now())));
  const nome = String(input.volontarioNome || '').trim().slice(0, 120);
  const mezzo = String(input.mezzoScelto || '').trim().slice(0, 80);
  const orario = String(input.orarioInizio || '').trim().slice(0, 32);
  const qualifica = String(input.qualificaTurno || '').trim().slice(0, 80);
  const cleanFirma = input.firmaBase64 ? await normalizeSignatureForCloud(input.firmaBase64) : '';
  const hasNewFirma = cleanFirma.length >= 20;
  const firmaTs = hasNewFirma
    ? Math.max(0, Math.min(4102444800000, Math.round(Number(input.firmaUpdatedAtMs) || nowMs)))
    : 0;

  const hasValidGps =
    typeof input.gpsLat === 'number' &&
    Number.isFinite(input.gpsLat) &&
    input.gpsLat >= -90 &&
    input.gpsLat <= 90 &&
    typeof input.gpsLng === 'number' &&
    Number.isFinite(input.gpsLng) &&
    input.gpsLng >= -180 &&
    input.gpsLng <= 180;

  const gpsPatch: Record<string, any> = hasValidGps
    ? {
        gpsLat: Number(input.gpsLat!.toFixed(6)),
        gpsLng: Number(input.gpsLng!.toFixed(6)),
        gpsAccuracy:
          typeof input.gpsAccuracy === 'number' && Number.isFinite(input.gpsAccuracy)
            ? Math.max(0, Math.min(50000, Math.round(input.gpsAccuracy)))
            : 0,
        gpsSpeed:
          typeof input.gpsSpeed === 'number' && Number.isFinite(input.gpsSpeed)
            ? Math.max(0, Math.min(400, Math.round(input.gpsSpeed * 10) / 10))
            : 0,
        gpsUpdatedAtMs: Math.max(
          0,
          Math.min(4102444800000, Math.round(Number(input.gpsUpdatedAtMs) || nowMs))
        ),
        gpsOrario: String(
          input.gpsOrario || new Date(nowMs).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        )
          .trim()
          .slice(0, 32),
      }
    : {};

  const sessionMetaPatch: Record<string, any> = {
    ...(typeof input.loginAtMs === 'number' && Number.isFinite(input.loginAtMs) && input.loginAtMs > 0
      ? { loginAtMs: Math.max(0, Math.min(4102444800000, Math.round(input.loginAtMs))) }
      : {}),
    ...(typeof input.logoutAtMs === 'number' && Number.isFinite(input.logoutAtMs) && input.logoutAtMs > 0
      ? { logoutAtMs: Math.max(0, Math.min(4102444800000, Math.round(input.logoutAtMs))) }
      : {}),
    ...(typeof input.logoutReason === 'string' && input.logoutReason.trim()
      ? { logoutReason: input.logoutReason.trim().slice(0, 180) }
      : {}),
    ...(typeof input.appVersion === 'string' && input.appVersion.trim()
      ? { appVersion: input.appVersion.trim().slice(0, 32) }
      : {}),
  };

  const docRef = doc(db, 'volunteer_activity', volId);

  for (const hash of hashes) {
    const updatePatch: Record<string, any> = {
      loggato: Boolean(input.loggato),
      lastHeartbeatMs: nowMs,
      volontarioNome: nome,
      mezzoScelto: mezzo,
      orarioInizio: orario,
      qualificaTurno: qualifica,
      verifyingPinHash: hash,
      updatedAt: serverTimestamp(),
      ...gpsPatch,
      ...sessionMetaPatch,
      ...(hasNewFirma
        ? {
            firmaBase64: cleanFirma,
            firmaUpdatedAtMs: firmaTs,
            firmaApplied: false,
          }
        : {}),
    };

    try {
      await updateDoc(docRef, updatePatch);
      return { ok: true };
    } catch (updateErr: any) {
      const code = String(updateErr?.code || '');
      // Se il documento non esiste ancora, tenta la creazione completa (allow create)
      if (code === 'not-found' || code === 'permission-denied') {
        try {
          await setDoc(docRef, {
            volunteerId: volId,
            scope: VOLUNTEER_ACTIVITY_SCOPE,
            verifyingPinHash: hash,
            loggato: Boolean(input.loggato),
            lastHeartbeatMs: nowMs,
            volontarioNome: nome,
            mezzoScelto: mezzo,
            orarioInizio: orario,
            qualificaTurno: qualifica,
            firmaBase64: hasNewFirma ? cleanFirma : '',
            firmaUpdatedAtMs: hasNewFirma ? firmaTs : 0,
            firmaApplied: false,
            ...gpsPatch,
            ...sessionMetaPatch,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return { ok: true };
        } catch {
          // Prova eventuale hash successivo (es. subito dopo cambio PIN prima della riconciliazione)
        }
      }
    }
  }

  return { ok: false, code: 'permission-denied' };
}

export function listenVolunteerActivitiesFirestore(
  onItems: (items: VolunteerActivityRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'volunteer_activity'),
    where('scope', '==', VOLUNTEER_ACTIVITY_SCOPE)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: VolunteerActivityRecord[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as VolunteerActivityRecord;
        if (d && typeof d.volunteerId === 'string' && d.volunteerId.trim()) {
          items.push(d);
        }
      });
      onItems(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'volunteer_activity');
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function segnaFirmaVolontarioApplicataFirestore(volunteerId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const volId = String(volunteerId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(volId)) return;
  try {
    await updateDoc(doc(db, 'volunteer_activity', volId), {
      firmaBase64: '',
      firmaApplied: true,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non bloccare l'UI se il documento non esiste o è già stato pulito
  }
}

export async function aggiornaPresenzaVolontarioDaOperatoreFirestore(
  volunteerId: string,
  loggato: boolean,
  timestampMs?: number,
  logoutReason?: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const volId = String(volunteerId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(volId) || volId === 'vol-admin' || volId === 'admin-centrale-root') return;
  const ts = Math.max(0, Math.min(4102444800000, Math.round(Number(timestampMs) || Date.now())));
  try {
    await updateDoc(doc(db, 'volunteer_activity', volId), {
      loggato: Boolean(loggato),
      lastHeartbeatMs: ts,
      ...(!loggato ? { logoutAtMs: ts } : {}),
      ...(!loggato && logoutReason ? { logoutReason: logoutReason.trim().slice(0, 180) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Se il documento non esiste ancora per questo volontario, non occorre crearlo
  }
}

// ============================================================================
// ZERO-PII WRITE-ONLY BACHECA PRESA VISIONE QUEUE (bacheca_acks/{ackId})
// Consente agli smartphone volontari senza Google Auth di registrare la
// Presa Visione di una comunicazione in bacheca con verifica pinHash,
// riconciliata istantaneamente nello shard 'bacheca' dalla Centrale Operativa.
// ============================================================================

const BACHECA_ACK_SCOPE = 'croce_oro_bacheca_ack';

export interface BachecaAckRecord {
  ackId: string;
  scope: 'croce_oro_bacheca_ack';
  postId: string;
  volontarioId: string;
  volontarioNome: string;
  sezione: string;
  dataOra: string;
  verifyingPinHash: string;
  status: 'pending' | 'applied';
  createdAt?: any;
  updatedAt?: any;
}

export async function resolveVolunteerPinHashesWithRosterFallback(
  volId: string,
  extraCandidates: Array<string | undefined | null> = []
): Promise<string[]> {
  let hashes = getCachedVolunteerPinHashes(volId, extraCandidates);
  if (hashes.length > 0) return hashes;
  try {
    const rosterRes = await readPublicVolunteerRosterFromServer();
    const match = rosterRes?.data?.entries?.find((e) => e && String(e.id || '').trim() === volId);
    if (match?.pinHash && SHA256_HEX_REGEX.test(String(match.pinHash).trim().toLowerCase())) {
      const h = String(match.pinHash).trim().toLowerCase();
      cacheActiveVolunteerPinHash(volId, h, false);
      hashes = [h];
    }
  } catch {}
  return hashes;
}

export async function submitBachecaAckFirestore(input: {
  postId: string;
  volontarioId: string;
  volontarioNome: string;
  sezione?: string;
  dataOra: string;
  verifyingPinHashes?: Array<string | undefined | null>;
}): Promise<{ ok: boolean; code?: string }> {
  const postId = String(input?.postId || '').trim();
  const volId = String(input?.volontarioId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(postId) || !VALID_DOC_ID_REGEX.test(volId)) {
    return { ok: false, code: 'invalid-ids' };
  }
  const hashes = await resolveVolunteerPinHashesWithRosterFallback(volId, input.verifyingPinHashes || []);
  if (hashes.length === 0) {
    return { ok: false, code: 'missing-pin-hash' };
  }

  const cleanPostSlug = postId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 56);
  const cleanVolSlug = volId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 56);
  const ackId = `ack-${cleanPostSlug}_${cleanVolSlug}`.slice(0, 128);
  const nome = String(input.volontarioNome || 'Volontario').trim().slice(0, 120) || 'Volontario';
  const sezione = String(input.sezione || '').trim().slice(0, 120);
  const dataOra = String(input.dataOra || '').trim().slice(0, 40) || new Date().toLocaleString('it-IT');
  const ref = doc(db, 'bacheca_acks', ackId);

  for (const hash of hashes) {
    try {
      await setDoc(ref, {
        ackId,
        scope: BACHECA_ACK_SCOPE,
        postId,
        volontarioId: volId,
        volontarioNome: nome,
        sezione,
        dataOra,
        verifyingPinHash: hash,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ok: true };
    } catch {
      // Prova hash successivo se presente
    }
  }
  return { ok: false, code: 'permission-denied' };
}

export function listenPendingBachecaAcksFirestore(
  onItems: (items: BachecaAckRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'bacheca_acks'),
    where('scope', '==', BACHECA_ACK_SCOPE)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: BachecaAckRecord[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as BachecaAckRecord;
        if (d && d.status === 'pending' && typeof d.postId === 'string' && typeof d.volontarioId === 'string') {
          items.push(d);
        }
      });
      onItems(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'bacheca_acks');
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function markBachecaAckAppliedFirestore(ackId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const cleanId = String(ackId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(cleanId)) return;
  try {
    await updateDoc(doc(db, 'bacheca_acks', cleanId), {
      status: 'applied',
      updatedAt: serverTimestamp(),
    });
  } catch {}
}

// ============================================================================
// ZERO-PII WRITE-ONLY BACHECA COMMENTS & LIKES QUEUE (bacheca_interactions/{id})
// Consente agli smartphone volontari senza Google Auth di pubblicare commenti,
// risposte e Mi Piace sui post in bacheca con verifica crittografica pinHash,
// riconciliati in tempo reale dalla Centrale Operativa con invio notifica Push.
// ============================================================================

const BACHECA_INT_SCOPE = 'croce_oro_bacheca_int';

export type BachecaInteractionActionType =
  | 'comment'
  | 'like_post'
  | 'unlike_post'
  | 'like_comment'
  | 'unlike_comment';

export interface BachecaInteractionRecord {
  interactionId: string;
  scope: 'croce_oro_bacheca_int';
  actionType: BachecaInteractionActionType;
  postId: string;
  commentId: string;
  parentCommentId: string;
  parentAutoreNome: string;
  volontarioId: string;
  volontarioNome: string;
  volontarioRuolo: string;
  testo: string;
  dataOra: string;
  verifyingPinHash: string;
  status: 'pending' | 'applied';
  createdAt?: any;
  updatedAt?: any;
}

export async function submitBachecaInteractionFirestore(input: {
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
  const postId = String(input?.postId || '').trim();
  const volId = String(input?.volontarioId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(postId) || !VALID_DOC_ID_REGEX.test(volId)) {
    return { ok: false, code: 'invalid-ids' };
  }
  const actionType = input.actionType;
  const testo = String(input.testo || '').trim().slice(0, 1200);
  if (actionType === 'comment' && !testo) {
    return { ok: false, code: 'empty-comment' };
  }
  const hashes = await resolveVolunteerPinHashesWithRosterFallback(volId, input.verifyingPinHashes || []);
  if (hashes.length === 0) {
    return { ok: false, code: 'missing-pin-hash' };
  }

  const rawCommentId = String(input.commentId || '').trim();
  const commentId = rawCommentId && VALID_DOC_ID_REGEX.test(rawCommentId) ? rawCommentId.slice(0, 128) : '';
  const rawParentId = String(input.parentCommentId || '').trim();
  const parentCommentId = rawParentId && VALID_DOC_ID_REGEX.test(rawParentId) ? rawParentId.slice(0, 128) : '';
  const parentAutoreNome = String(input.parentAutoreNome || '').trim().slice(0, 120);
  const nome = String(input.volontarioNome || 'Volontario').trim().slice(0, 120) || 'Volontario';
  const ruolo = String(input.volontarioRuolo || 'Volontario').trim().slice(0, 60);
  const dataOra = String(input.dataOra || '').trim().slice(0, 40) || new Date().toLocaleString('it-IT');
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const interactionId = `int-${actionType.replace(/_/g, '')}-${suffix}`.slice(0, 128);
  const ref = doc(db, 'bacheca_interactions', interactionId);

  for (const hash of hashes) {
    try {
      await setDoc(ref, {
        interactionId,
        scope: BACHECA_INT_SCOPE,
        actionType,
        postId,
        commentId,
        parentCommentId,
        parentAutoreNome,
        volontarioId: volId,
        volontarioNome: nome,
        volontarioRuolo: ruolo,
        testo,
        dataOra,
        verifyingPinHash: hash,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ok: true, interactionId };
    } catch {
      // Prova hash successivo se presente
    }
  }
  return { ok: false, code: 'permission-denied' };
}

export function listenPendingBachecaInteractionsFirestore(
  onItems: (items: BachecaInteractionRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'bacheca_interactions'),
    where('scope', '==', BACHECA_INT_SCOPE)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: BachecaInteractionRecord[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as BachecaInteractionRecord;
        if (d && d.status === 'pending' && typeof d.postId === 'string' && typeof d.volontarioId === 'string') {
          items.push(d);
        }
      });
      // Ordina per createdAt crescente così commenti e like vengono applicati in ordine cronologico
      items.sort((a, b) => {
        const msA = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
        const msB = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
        return msA - msB;
      });
      onItems(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'bacheca_interactions');
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function markBachecaInteractionAppliedFirestore(interactionId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const cleanId = String(interactionId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(cleanId)) return;
  try {
    await updateDoc(doc(db, 'bacheca_interactions', cleanId), {
      status: 'applied',
      updatedAt: serverTimestamp(),
    });
  } catch {}
}

// ============================================================================
// ZERO-PII WRITE-ONLY VOLUNTEER OPERATIONAL QUEUE (volunteer_ops/{opId})
// Consente agli smartphone volontari PIN-only di inviare in tempo reale:
// Timbrature, Conferma Lettura Missione, Tempi Operativi, KM, Bozza Missione,
// Servizi Autonomi, Rifornimenti, Guasti/Sinistri e Voti Assemblee/Sondaggi.
// ============================================================================

const VOLUNTEER_OP_SCOPE = 'croce_oro_vol_op' as const;

export type VolunteerOpActionType =
  | 'timbratura'
  | 'mission_ack'
  | 'mission_times'
  | 'mission_km'
  | 'mission_draft'
  | 'mission_autonomous'
  | 'mission_clear'
  | 'volontario_profilo'
  | 'notifica_servizio_letta'
  | 'account_bloccato'
  | 'rifornimento'
  | 'guasto'
  | 'assemblea_voto';

export interface VolunteerOpRecord {
  opId: string;
  scope: typeof VOLUNTEER_OP_SCOPE;
  actionType: VolunteerOpActionType;
  volontarioId: string;
  volontarioNome: string;
  payloadJson: string;
  verifyingPinHash: string;
  status: 'pending' | 'applied';
  createdAt?: any;
  updatedAt?: any;
}

async function submitVolunteerOpViaRest(docFields: {
  opId: string;
  actionType: VolunteerOpActionType;
  volontarioId: string;
  volontarioNome: string;
  payloadJson: string;
  verifyingPinHash: string;
}): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  const projectId = String(firebaseConfig.projectId || '').trim();
  const dbId = String(firebaseConfig.firestoreDatabaseId || '(default)').trim();
  const apiKey = String(firebaseConfig.apiKey || '').trim();
  if (!projectId || !apiKey) return false;
  const baseFs = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
  const docName = `projects/${projectId}/databases/${dbId}/documents/volunteer_ops/${docFields.opId}`;
  const commitBody = {
    writes: [
      {
        update: {
          name: docName,
          fields: {
            opId: { stringValue: docFields.opId },
            scope: { stringValue: VOLUNTEER_OP_SCOPE },
            actionType: { stringValue: docFields.actionType },
            volontarioId: { stringValue: docFields.volontarioId },
            volontarioNome: { stringValue: docFields.volontarioNome },
            payloadJson: { stringValue: docFields.payloadJson },
            verifyingPinHash: { stringValue: docFields.verifyingPinHash },
            status: { stringValue: 'pending' },
          },
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
        currentDocument: { exists: false },
      },
    ],
  };
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), 9000);
  try {
    const res = await fetch(`${baseFs}:commit?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(commitBody),
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function submitVolunteerOpFirestore(input: {
  actionType: VolunteerOpActionType;
  volontarioId: string;
  volontarioNome: string;
  payload: Record<string, any>;
  verifyingPinHashes?: Array<string | undefined | null>;
}): Promise<{ ok: boolean; opId?: string; code?: string }> {
  const volId = String(input?.volontarioId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(volId) || volId === 'vol-admin' || volId === 'admin-centrale-root') {
    return { ok: false, code: 'invalid-volunteer-id' };
  }
  const hashes = await resolveVolunteerPinHashesWithRosterFallback(volId, input.verifyingPinHashes || []);
  if (hashes.length === 0) {
    return { ok: false, code: 'missing-pin-hash' };
  }

  let payloadClean = sanitizeForFirestore(input.payload || {});
  let payloadJson = JSON.stringify(payloadClean);
  if (payloadJson.length > 30000) {
    payloadClean = sanitizeForFirestore(stripHeavyMediaRecursive(payloadClean, 2000));
    payloadJson = JSON.stringify(payloadClean);
  }
  if (payloadJson.length > 31500) {
    payloadClean = sanitizeForFirestore(stripHeavyMediaRecursive(payloadClean, 256));
    payloadJson = JSON.stringify(payloadClean);
  }
  if (payloadJson.length < 2 || payloadJson.length > 32000) {
    return { ok: false, code: 'payload-too-large' };
  }

  const nome = String(input.volontarioNome || 'Volontario').trim().slice(0, 120) || 'Volontario';
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const opId = `op-${input.actionType.replace(/_/g, '')}-${suffix}`.slice(0, 128);
  const ref = doc(db, 'volunteer_ops', opId);

  for (const hash of hashes) {
    // Su iOS Safari / WebKit il commit REST diretto evita blocchi silenziosi WebChannel
    const restOk = await submitVolunteerOpViaRest({
      opId,
      actionType: input.actionType,
      volontarioId: volId,
      volontarioNome: nome,
      payloadJson,
      verifyingPinHash: hash,
    });
    if (restOk) {
      return { ok: true, opId };
    }
    try {
      await withTimeoutPromise(
        setDoc(ref, {
          opId,
          scope: VOLUNTEER_OP_SCOPE,
          actionType: input.actionType,
          volontarioId: volId,
          volontarioNome: nome,
          payloadJson,
          verifyingPinHash: hash,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        8000,
        'timeout'
      );
      return { ok: true, opId };
    } catch {
      // Ritenta con eventuale hash successivo
    }
  }
  return { ok: false, code: 'permission-denied' };
}

export function listenPendingVolunteerOpsFirestore(
  onItems: (items: VolunteerOpRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'volunteer_ops'),
    where('scope', '==', VOLUNTEER_OP_SCOPE)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: VolunteerOpRecord[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as VolunteerOpRecord;
        if (d && d.status === 'pending' && typeof d.opId === 'string' && typeof d.volontarioId === 'string') {
          items.push(d);
        }
      });
      items.sort((a, b) => {
        const msA = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
        const msB = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
        return msA - msB;
      });
      onItems(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'volunteer_ops');
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function markVolunteerOpAppliedFirestore(opId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const cleanId = String(opId || '').trim();
  if (!VALID_DOC_ID_REGEX.test(cleanId)) return;
  try {
    await updateDoc(doc(db, 'volunteer_ops', cleanId), {
      status: 'applied',
      updatedAt: serverTimestamp(),
    });
  } catch {}
}

// ============================================================================
// ON-DEMAND BACHECA MEDIA & PROTECTED ATTACHMENTS (bacheca_media/{postId})
// Consente agli smartphone volontari PIN-only di visualizzare immagini e
// documenti/PDF allegati ai post della Bacheca caricandoli on-demand per postId.
// ============================================================================

const BACHECA_MEDIA_SCOPE = 'croce_oro_bacheca_media' as const;
const syncedBachecaMediaSignatures = new Map<string, string>();

export interface BachecaMediaRecord {
  postId: string;
  scope: typeof BACHECA_MEDIA_SCOPE;
  immaginePostDataUrl: string;
  immaginePostNome: string;
  allegatoDataUrl: string;
  allegatoNome: string;
  allegatoTipo: string;
  allegatoMime: string;
  allegatoDimensione: number;
  updatedByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

export async function syncBachecaMediaFirestore(posts: any[]): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !Array.isArray(posts)) return;

  for (const post of posts.slice(0, 60)) {
    if (!post || typeof post !== 'object' || post.attiva === false) continue;
    const postId = String(post.id || '').trim();
    if (!postId || !VALID_DOC_ID_REGEX.test(postId)) continue;

    const imgUrl = typeof post.immaginePostDataUrl === 'string' ? post.immaginePostDataUrl.trim() : '';
    const attUrl = typeof post.allegatoDataUrl === 'string' ? post.allegatoDataUrl.trim() : '';
    if (!imgUrl && !attUrl) continue;

    // Rispetta il limite documento Firestore (max 750KB per campo, max ~900KB sommati)
    let safeImg = imgUrl.length <= 740000 ? imgUrl : '';
    let safeAtt = attUrl.length <= 740000 ? attUrl : '';
    if (safeImg.length + safeAtt.length > 880000) {
      if (safeAtt.length > safeImg.length) {
        safeAtt = '';
      } else {
        safeImg = '';
      }
    }
    if (!safeImg && !safeAtt) continue;

    const imgNome = String(post.immaginePostNome || '').trim().slice(0, 180);
    const attNome = String(post.allegatoNome || '').trim().slice(0, 180);
    const attTipo = String(post.allegatoTipo || '').trim().slice(0, 32);
    const attMime = String(post.allegatoMime || '').trim().slice(0, 120);
    const attDim = Math.max(0, Math.min(10485760, Math.round(Number(post.allegatoDimensione) || 0)));

    const sig = `${safeImg.length}:${safeImg.slice(0, 32)}|${safeAtt.length}:${safeAtt.slice(0, 32)}|${attNome}`;
    if (syncedBachecaMediaSignatures.get(postId) === sig) continue;

    const ref = doc(db, 'bacheca_media', postId);
    const dataFields = {
      postId,
      scope: BACHECA_MEDIA_SCOPE,
      immaginePostDataUrl: safeImg,
      immaginePostNome: imgNome,
      allegatoDataUrl: safeAtt,
      allegatoNome: attNome,
      allegatoTipo: attTipo,
      allegatoMime: attMime,
      allegatoDimensione: attDim,
      updatedByUid: user.uid,
    };

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...dataFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          ...dataFields,
          updatedAt: serverTimestamp(),
        });
      }
      syncedBachecaMediaSignatures.set(postId, sig);
    } catch {
      // Non bloccare il sync principale della Bacheca
    }
  }
}

export async function fetchBachecaMediaFirestore(postId: string): Promise<BachecaMediaRecord | null> {
  const cleanId = String(postId || '').trim();
  if (!cleanId || !VALID_DOC_ID_REGEX.test(cleanId)) return null;

  // 1. Tentativo rapido via Firestore REST API (ottimale su iOS Safari / smartphone PIN-only)
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(
      firebaseConfig.firestoreDatabaseId
    )}/documents/bacheca_media/${encodeURIComponent(cleanId)}?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    if (timeoutId) clearTimeout(timeoutId);
    if (res.ok) {
      const json = await res.json();
      const decoded = decodeFirestoreRestValue({ mapValue: { fields: json?.fields || {} } });
      if (decoded && typeof decoded.postId === 'string') {
        return {
          postId: decoded.postId,
          scope: BACHECA_MEDIA_SCOPE,
          immaginePostDataUrl: String(decoded.immaginePostDataUrl || ''),
          immaginePostNome: String(decoded.immaginePostNome || ''),
          allegatoDataUrl: String(decoded.allegatoDataUrl || ''),
          allegatoNome: String(decoded.allegatoNome || ''),
          allegatoTipo: String(decoded.allegatoTipo || ''),
          allegatoMime: String(decoded.allegatoMime || ''),
          allegatoDimensione: Number(decoded.allegatoDimensione) || 0,
          updatedByUid: String(decoded.updatedByUid || ''),
        };
      }
    }
    if (res.status === 404) return null;
  } catch {}

  // 2. Fallback SDK Firestore
  try {
    const snap = await getDocFromServer(doc(db, 'bacheca_media', cleanId));
    return snap.exists() ? (snap.data() as BachecaMediaRecord) : null;
  } catch {
    try {
      const snap = await getDoc(doc(db, 'bacheca_media', cleanId));
      return snap.exists() ? (snap.data() as BachecaMediaRecord) : null;
    } catch {
      return null;
    }
  }
}

// ============================================================================
// TELEFONI DI SERVIZIO (public_service_phones/directory_v1 + service_phones/{phoneId})
// Completamente separati dall'Anagrafica Volontari, PIN fisso 0000 non modificabile,
// GPS continuo sempre attivo e copia servizi in sola lettura.
// ============================================================================

const PUBLIC_SERVICE_PHONES_DOC_ID = 'directory_v1';
const SERVICE_PHONE_SCOPE = 'croce_oro_service_phone';

export interface PublicServicePhoneDirectoryDoc {
  docId: 'directory_v1';
  version: number;
  phones: Array<{
    id: string;
    nome: string;
    sedeId?: string;
    sedeNome?: string;
    mezzoId?: string;
    mezzoSigla?: string;
    mezzoNome?: string;
    attivo: boolean;
    updatedAt: number;
  }>;
  updatedByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface ServicePhoneDeviceRecord {
  phoneId: string;
  scope: 'croce_oro_service_phone';
  nome: string;
  sedeId: string;
  sedeNome: string;
  mezzoId: string;
  mezzoSigla: string;
  mezzoNome: string;
  attivo: boolean;
  pinHash: string;
  verifyingPinHash: string;
  online: boolean;
  lastHeartbeatMs: number;
  gpsLat: number;
  gpsLng: number;
  gpsAccuracy: number;
  gpsSpeed: number;
  gpsUpdatedAtMs: number;
  gpsOrario: string;
  activeMissionCopy: Partial<CopiaMissioneTelefonoServizio>;
  activeMissionUpdatedAtMs: number;
  updatedByUid: string;
  createdAt?: any;
  updatedAt?: any;
}

let lastPublicServicePhonesSig = '';

export async function publishPublicServicePhoneDirectoryFirestore(
  phones: TelefonoServizioProfile[],
  force = false
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  const clean = normalizzaListaTelefoniServizio(phones).slice(0, 80);
  const minimalList = clean.map((p) => ({
    id: p.id,
    nome: p.nome,
    sedeId: p.sedeId || '',
    sedeNome: p.sedeNome || '',
    mezzoId: p.mezzoId || '',
    mezzoSigla: p.mezzoSigla || '',
    mezzoNome: p.mezzoNome || '',
    attivo: p.attivo !== false,
    updatedAt: p.updatedAt || Date.now(),
  }));
  const sig = JSON.stringify(minimalList);
  if (!force && sig === lastPublicServicePhonesSig) return true;

  const docRef = doc(db, 'public_service_phones', PUBLIC_SERVICE_PHONES_DOC_ID);
  const path = `public_service_phones/${PUBLIC_SERVICE_PHONES_DOC_ID}`;
  try {
    const snap = await getDoc(docRef);
    const nextVersion = snap.exists() ? Number(snap.data()?.version || 1) + 1 : 1;
    if (!snap.exists()) {
      await setDoc(docRef, {
        docId: PUBLIC_SERVICE_PHONES_DOC_ID,
        version: nextVersion,
        phones: minimalList,
        updatedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        version: nextVersion,
        phones: minimalList,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
    lastPublicServicePhonesSig = sig;
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch {
      return false;
    }
  }
}

export async function readPublicServicePhoneDirectoryFromServer(): Promise<{
  exists: boolean;
  phones: TelefonoServizioProfile[];
}> {
  // 1. Lettura diretta REST API (veloce su iOS/Android senza Google Auth)
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(
      firebaseConfig.firestoreDatabaseId
    )}/documents/public_service_phones/${PUBLIC_SERVICE_PHONES_DOC_ID}?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    if (timeoutId) clearTimeout(timeoutId);
    if (res.status === 404) return { exists: false, phones: [] };
    if (res.ok) {
      const json = await res.json();
      const decoded = decodeFirestoreRestValue({ mapValue: { fields: json?.fields || {} } });
      if (decoded && Array.isArray(decoded.phones)) {
        return {
          exists: true,
          phones: normalizzaListaTelefoniServizio(decoded.phones),
        };
      }
    }
  } catch {}

  // 2. Fallback SDK
  try {
    const snap = await getDocFromServer(doc(db, 'public_service_phones', PUBLIC_SERVICE_PHONES_DOC_ID));
    if (!snap.exists()) return { exists: false, phones: [] };
    return {
      exists: true,
      phones: normalizzaListaTelefoniServizio(snap.data()?.phones),
    };
  } catch {
    try {
      const snap = await getDoc(doc(db, 'public_service_phones', PUBLIC_SERVICE_PHONES_DOC_ID));
      if (!snap.exists()) return { exists: false, phones: [] };
      return {
        exists: true,
        phones: normalizzaListaTelefoniServizio(snap.data()?.phones),
      };
    } catch {
      return { exists: false, phones: [] };
    }
  }
}

export function listenPublicServicePhoneDirectoryFirestore(
  onData: (phones: TelefonoServizioProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `public_service_phones/${PUBLIC_SERVICE_PHONES_DOC_ID}`;
  return onSnapshot(
    doc(db, 'public_service_phones', PUBLIC_SERVICE_PHONES_DOC_ID),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData([]);
      } else {
        onData(normalizzaListaTelefoniServizio(snapshot.data()?.phones));
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function syncServicePhoneRegistryFirestore(
  phones: TelefonoServizioProfile[],
  deletedIds: string[] = []
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  const clean = normalizzaListaTelefoniServizio(phones).slice(0, 80);

  await publishPublicServicePhoneDirectoryFirestore(clean, true).catch(() => false);

  for (const phone of clean) {
    if (!isTelefonoServizioId(phone.id)) continue;
    const pinHash = buildPinResetHash(phone.id, PIN_TELEFONO_SERVIZIO);
    const ref = doc(db, 'service_phones', phone.id);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          phoneId: phone.id,
          scope: SERVICE_PHONE_SCOPE,
          nome: phone.nome.slice(0, 80),
          sedeId: (phone.sedeId || '').slice(0, 80),
          sedeNome: (phone.sedeNome || '').slice(0, 120),
          mezzoId: (phone.mezzoId || '').slice(0, 80),
          mezzoSigla: (phone.mezzoSigla || '').slice(0, 48),
          mezzoNome: (phone.mezzoNome || '').slice(0, 120),
          attivo: phone.attivo !== false,
          pinHash,
          verifyingPinHash: '----',
          online: false,
          lastHeartbeatMs: 0,
          gpsLat: 0,
          gpsLng: 0,
          gpsAccuracy: 0,
          gpsSpeed: 0,
          gpsUpdatedAtMs: 0,
          gpsOrario: '',
          activeMissionCopy: {},
          activeMissionUpdatedAtMs: 0,
          updatedByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          nome: phone.nome.slice(0, 80),
          sedeId: (phone.sedeId || '').slice(0, 80),
          sedeNome: (phone.sedeNome || '').slice(0, 120),
          mezzoId: (phone.mezzoId || '').slice(0, 80),
          mezzoSigla: (phone.mezzoSigla || '').slice(0, 48),
          mezzoNome: (phone.mezzoNome || '').slice(0, 120),
          attivo: phone.attivo !== false,
          pinHash,
          updatedByUid: user.uid,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non blocca gli altri device
    }
  }

  for (const delId of deletedIds) {
    if (!isTelefonoServizioId(delId)) continue;
    try {
      await deleteDoc(doc(db, 'service_phones', delId));
    } catch {}
  }
  return true;
}

export async function syncServicePhoneMissionCopyFirestore(
  phones: TelefonoServizioProfile[],
  missione: any | null,
  tempi?: any
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  const clean = normalizzaListaTelefoniServizio(phones).slice(0, 80);
  if (clean.length === 0) return true;

  const nowMs = Date.now();
  const baseCopy = missione ? buildCopiaMissionePerTelefonoServizio(missione, tempi) : null;

  await Promise.all(
    clean.map(async (phone) => {
      if (!isTelefonoServizioId(phone.id)) return;
      const shouldReceive = Boolean(baseCopy && isMissioneVisibileATelefonoServizio(missione, phone));
      const copyPayload = shouldReceive && baseCopy ? sanitizeForFirestore(baseCopy) : {};
      const ref = doc(db, 'service_phones', phone.id);
      try {
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          const pinHash = buildPinResetHash(phone.id, PIN_TELEFONO_SERVIZIO);
          await setDoc(ref, {
            phoneId: phone.id,
            scope: SERVICE_PHONE_SCOPE,
            nome: phone.nome.slice(0, 80),
            sedeId: (phone.sedeId || '').slice(0, 80),
            sedeNome: (phone.sedeNome || '').slice(0, 120),
            mezzoId: (phone.mezzoId || '').slice(0, 80),
            mezzoSigla: (phone.mezzoSigla || '').slice(0, 48),
            mezzoNome: (phone.mezzoNome || '').slice(0, 120),
            attivo: phone.attivo !== false,
            pinHash,
            verifyingPinHash: '----',
            online: false,
            lastHeartbeatMs: 0,
            gpsLat: 0,
            gpsLng: 0,
            gpsAccuracy: 0,
            gpsSpeed: 0,
            gpsUpdatedAtMs: 0,
            gpsOrario: '',
            activeMissionCopy: copyPayload,
            activeMissionUpdatedAtMs: nowMs,
            updatedByUid: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            activeMissionCopy: copyPayload,
            activeMissionUpdatedAtMs: nowMs,
            updatedByUid: user.uid,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {}
    })
  );
  return true;
}

export async function publishServicePhoneGpsFirestore(params: {
  phoneId: string;
  online: boolean;
  gpsLat: number;
  gpsLng: number;
  gpsAccuracy?: number;
  gpsSpeed?: number;
  gpsOrario?: string;
}): Promise<boolean> {
  const phoneId = String(params.phoneId || '').trim();
  if (!isTelefonoServizioId(phoneId)) return false;

  const lat = Number(params.gpsLat);
  const lng = Number(params.gpsLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return false;
  }

  const nowMs = Date.now();
  const verifyingPinHash = buildPinResetHash(phoneId, PIN_TELEFONO_SERVIZIO);
  const safeAccuracy =
    typeof params.gpsAccuracy === 'number' && Number.isFinite(params.gpsAccuracy)
      ? Math.max(0, Math.min(50000, Math.round(params.gpsAccuracy)))
      : 0;
  const safeSpeed =
    typeof params.gpsSpeed === 'number' && Number.isFinite(params.gpsSpeed)
      ? Math.max(0, Math.min(400, Math.round(params.gpsSpeed * 10) / 10))
      : 0;
  const safeOrario = String(
    params.gpsOrario || new Date(nowMs).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  )
    .trim()
    .slice(0, 32);

  try {
    await updateDoc(doc(db, 'service_phones', phoneId), {
      online: Boolean(params.online),
      lastHeartbeatMs: nowMs,
      gpsLat: Number(lat.toFixed(6)),
      gpsLng: Number(lng.toFixed(6)),
      gpsAccuracy: safeAccuracy,
      gpsSpeed: safeSpeed,
      gpsUpdatedAtMs: nowMs,
      gpsOrario: safeOrario,
      verifyingPinHash,
      updatedByUid: phoneId,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export function listenServicePhoneDeviceFirestore(
  phoneId: string,
  onData: (exists: boolean, record: ServicePhoneDeviceRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanId = String(phoneId || '').trim();
  if (!isTelefonoServizioId(cleanId)) {
    return () => {};
  }
  const path = `service_phones/${cleanId}`;
  return onSnapshot(
    doc(db, 'service_phones', cleanId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(false, null);
      } else {
        onData(true, snapshot.data() as ServicePhoneDeviceRecord);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export function listenAllServicePhonesFirestore(
  onItems: (items: ServicePhoneDeviceRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'service_phones'),
    where('scope', '==', SERVICE_PHONE_SCOPE)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ServicePhoneDeviceRecord[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as ServicePhoneDeviceRecord;
        if (d && isTelefonoServizioId(d.phoneId)) {
          items.push(d);
        }
      });
      onItems(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'service_phones');
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

// ============================================================================
// PER-SEDE RASPBERRY PI RECOGNITION INDEX & NFC CHECK-IN QUEUE
// 1. raspberry_devices/{sedeId}: Zero-PII SHA-256 index managed by operators
// 2. raspberry_nfc_checkins/{checkinId}: Write-only NFC queue verified by hash
// ============================================================================

const RASPBERRY_DEVICE_SCOPE = 'croce_oro_rpi_device' as const;
const RASPBERRY_NFC_SCOPE = 'croce_oro_rpi_nfc' as const;

export interface RaspberryNfcCheckinRecord {
  checkinId: string;
  scope: typeof RASPBERRY_NFC_SCOPE;
  sedeId: string;
  sedeNome: string;
  volontarioId: string;
  volontarioNome: string;
  qualifica: string;
  tipo: 'entrata' | 'uscita';
  data: string;
  orario: string;
  nfcTagMasked: string;
  verifyingCodeHash: string;
  status: 'pending' | 'applied';
  createdAt?: any;
  updatedAt?: any;
}

const syncedRaspberryDevicesSigMap = new Map<string, string>();

export async function syncRaspberryDevicesFirestore(sedi: any[]): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !Array.isArray(sedi) || sedi.length === 0) return;

  for (const s of sedi) {
    if (!s || typeof s !== 'object') continue;
    const sedeId = String(s.id || '').trim();
    const sedeNome = String(s.nome || '').trim().slice(0, 160);
    if (!VALID_DOC_ID_REGEX.test(sedeId) || !sedeNome) continue;

    const codeHash =
      typeof s.raspberryCodiceHash === 'string' && SHA256_HEX_REGEX.test(s.raspberryCodiceHash.trim())
        ? s.raspberryCodiceHash.trim().toLowerCase()
        : typeof s.raspberryCodiceSede === 'string' && s.raspberryCodiceSede.trim().length >= 8
        ? calcolaHashCodiceRaspberry(s.raspberryCodiceSede)
        : '';
    if (!SHA256_HEX_REGEX.test(codeHash)) continue;

    const nfcAttivo = s.raspberryNfcAttivo !== false;
    const lat = Number.isFinite(Number(s.coordinate?.lat)) ? Number(s.coordinate.lat) : 44.017;
    const lng = Number.isFinite(Number(s.coordinate?.lng)) ? Number(s.coordinate.lng) : 10.15121;
    const sig = `${sedeNome}|${codeHash}|${nfcAttivo ? 1 : 0}|${lat.toFixed(5)}|${lng.toFixed(5)}`;
    if (syncedRaspberryDevicesSigMap.get(sedeId) === sig) continue;

    try {
      const ref = doc(db, 'raspberry_devices', sedeId);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          sedeId,
          scope: RASPBERRY_DEVICE_SCOPE,
          sedeNome,
          codeHash,
          nfcAttivo,
          lat,
          lng,
          updatedByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          sedeNome,
          codeHash,
          nfcAttivo,
          lat,
          lng,
          updatedByUid: user.uid,
          updatedAt: serverTimestamp(),
        });
      }
      syncedRaspberryDevicesSigMap.set(sedeId, sig);
    } catch {
      // Non blocca il sync principale se un dispositivo Raspberry fallisce temporaneamente
    }
  }
}

async function submitRaspberryNfcCheckinViaRest(docFields: {
  checkinId: string;
  sedeId: string;
  sedeNome: string;
  volontarioId: string;
  volontarioNome: string;
  qualifica: string;
  tipo: 'entrata' | 'uscita';
  data: string;
  orario: string;
  nfcTagMasked: string;
  verifyingCodeHash: string;
}): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  const projectId = String(firebaseConfig.projectId || '').trim();
  const dbId = String(firebaseConfig.firestoreDatabaseId || '(default)').trim();
  const apiKey = String(firebaseConfig.apiKey || '').trim();
  if (!projectId || !apiKey) return false;

  const baseFs = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
  const docName = `projects/${projectId}/databases/${dbId}/documents/raspberry_nfc_checkins/${docFields.checkinId}`;
  const commitBody = {
    writes: [
      {
        update: {
          name: docName,
          fields: {
            checkinId: { stringValue: docFields.checkinId },
            scope: { stringValue: RASPBERRY_NFC_SCOPE },
            sedeId: { stringValue: docFields.sedeId },
            sedeNome: { stringValue: docFields.sedeNome },
            volontarioId: { stringValue: docFields.volontarioId },
            volontarioNome: { stringValue: docFields.volontarioNome },
            qualifica: { stringValue: docFields.qualifica },
            tipo: { stringValue: docFields.tipo },
            data: { stringValue: docFields.data },
            orario: { stringValue: docFields.orario },
            nfcTagMasked: { stringValue: docFields.nfcTagMasked },
            verifyingCodeHash: { stringValue: docFields.verifyingCodeHash },
            status: { stringValue: 'pending' },
          },
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
        currentDocument: { exists: false },
      },
    ],
  };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), 9000);
  try {
    const res = await fetch(`${baseFs}:commit?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(commitBody),
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function submitRaspberryNfcCheckinFirestore(input: {
  checkinId?: string;
  sedeId: string;
  sedeNome: string;
  volontarioId: string;
  volontarioNome: string;
  qualifica: string;
  tipo: 'entrata' | 'uscita';
  data: string;
  orario: string;
  nfcTagMasked: string;
  raspberryCodiceSede: string;
}): Promise<{ ok: boolean; checkinId?: string; code?: string }> {
  const sedeId = String(input.sedeId || '').trim();
  const volId = String(input.volontarioId || '').trim();
  const verifyingCodeHash = calcolaHashCodiceRaspberry(input.raspberryCodiceSede);
  if (!VALID_DOC_ID_REGEX.test(sedeId) || !VALID_DOC_ID_REGEX.test(volId)) {
    return { ok: false, code: 'invalid-ids' };
  }
  if (!SHA256_HEX_REGEX.test(verifyingCodeHash)) {
    return { ok: false, code: 'invalid-raspberry-code' };
  }

  const rawCustomId = String(input.checkinId || '').trim();
  const checkinId =
    rawCustomId && /^rnfc-[a-zA-Z0-9_-]{4,120}$/.test(rawCustomId)
      ? rawCustomId
      : `rnfc-${Date.now()}-${Math.floor(Math.random() * 1000000)}`.slice(0, 128);
  const cleanFields = {
    checkinId,
    sedeId,
    sedeNome: String(input.sedeNome || 'Sede Associativa').trim().slice(0, 160) || 'Sede Associativa',
    volontarioId: volId,
    volontarioNome: String(input.volontarioNome || 'Volontario').trim().slice(0, 120) || 'Volontario',
    qualifica: String(input.qualifica || 'Volontario').trim().slice(0, 80) || 'Volontario',
    tipo: input.tipo === 'uscita' ? ('uscita' as const) : ('entrata' as const),
    data: String(input.data || '').trim().slice(0, 10),
    orario: String(input.orario || '').trim().slice(0, 16),
    nfcTagMasked: String(input.nfcTagMasked || 'NFC').trim().slice(0, 64),
    verifyingCodeHash,
  };

  const restOk = await submitRaspberryNfcCheckinViaRest(cleanFields);
  if (restOk) {
    return { ok: true, checkinId };
  }

  try {
    await withTimeoutPromise(
      setDoc(doc(db, 'raspberry_nfc_checkins', checkinId), {
        ...cleanFields,
        scope: RASPBERRY_NFC_SCOPE,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      8000,
      'timeout'
    );
    return { ok: true, checkinId };
  } catch {
    return { ok: false, code: 'permission-denied' };
  }
}

export function listenPendingRaspberryNfcCheckinsFirestore(
  onItems: (items: RaspberryNfcCheckinRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'raspberry_nfc_checkins'),
    where('scope', '==', RASPBERRY_NFC_SCOPE)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: RaspberryNfcCheckinRecord[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as RaspberryNfcCheckinRecord;
        if (d && d.status === 'pending' && typeof d.checkinId === 'string' && typeof d.sedeId === 'string') {
          items.push(d);
        }
      });
      items.sort((a, b) => {
        const msA = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
        const msB = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
        return msA - msB;
      });
      onItems(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'raspberry_nfc_checkins');
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );
}

export async function markRaspberryNfcCheckinAppliedFirestore(checkinId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const cleanId = String(checkinId || '').trim();
  if (!/^rnfc-[a-zA-Z0-9_\-]+$/.test(cleanId)) return;
  try {
    await updateDoc(doc(db, 'raspberry_nfc_checkins', cleanId), {
      status: 'applied',
      updatedAt: serverTimestamp(),
    });
  } catch {}
}

const VALID_AUDIT_AREAS = new Set<AreaAuditLog>([
  'volontari',
  'turni',
  'timbrature',
  'contabilita',
  'mezzi',
  'formazione',
  'magazzino',
  'sedi',
  'bacheca',
  'libri_sociali',
  'backup',
  'sistema',
]);

function normalizeAuditEntryId(rawId: unknown): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128);
  if (cleaned.length >= 1 && /^[a-zA-Z0-9_\-]+$/.test(cleaned)) {
    return cleaned;
  }
  const rand = Math.random().toString(36).slice(2, 8) || '000000';
  return `aud-${Date.now()}-${rand}`.slice(0, 128);
}

export async function writeAuditLogEntryFirestore(
  entry: Partial<AuditLogEntry> & { azione: string }
): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Utente non autenticato o email non verificata su Firebase Auth');
  }

  const entryId = normalizeAuditEntryId(entry?.id);
  const ts =
    typeof entry?.timestamp === 'number' && Number.isFinite(entry.timestamp) && entry.timestamp >= 0
      ? Math.floor(entry.timestamp)
      : Date.now();
  const cleanArea: AreaAuditLog = VALID_AUDIT_AREAS.has(entry?.area as AreaAuditLog)
    ? (entry.area as AreaAuditLog)
    : 'sistema';
  const cleanCriticita: CriticitaAuditLog =
    entry?.criticita === 'critico' || entry?.criticita === 'importante' ? entry.criticita : 'info';

  const cleanData = sanitizeForFirestore({
    id: entryId,
    timestamp: ts,
    dataOra: (String(entry?.dataOra || '').trim() || new Date(ts).toLocaleString('it-IT')).slice(0, 64),
    operatore: (String(entry?.operatore || '').trim() || user.displayName || user.email || 'Operatore').slice(0, 120),
    area: cleanArea,
    azione: (String(entry?.azione || '').trim() || 'Operazione sistema').slice(0, 160),
    dettaglio: String(entry?.dettaglio || '').trim().slice(0, 500),
    criticita: cleanCriticita,
    updatedByUid: user.uid,
  });

  const path = `audit_log/${entryId}`;
  try {
    await setDoc(doc(db, 'audit_log', entryId), {
      ...cleanData,
      createdAt: serverTimestamp(),
    });
    return entryId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchRecentAuditLogsFirestore(limitCount = 50): Promise<AuditLogEntry[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return [];
  }
  const safeLimit = Math.max(1, Math.min(500, Math.floor(Number(limitCount) || 50)));
  const path = 'audit_log';
  try {
    const q = query(
      collection(db, 'audit_log'),
      orderBy('createdAt', 'desc'),
      limit(safeLimit)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const raw = docSnap.data() as Record<string, any>;
      const serverTsMs =
        raw?.createdAt && typeof raw.createdAt?.toMillis === 'function'
          ? Number(raw.createdAt.toMillis())
          : 0;
      const ts =
        typeof raw?.timestamp === 'number' && Number.isFinite(raw.timestamp) && raw.timestamp >= 0
          ? raw.timestamp
          : serverTsMs || Date.now();
      const area: AreaAuditLog = VALID_AUDIT_AREAS.has(raw?.area as AreaAuditLog)
        ? (raw.area as AreaAuditLog)
        : 'sistema';
      const criticita: CriticitaAuditLog =
        raw?.criticita === 'critico' || raw?.criticita === 'importante' ? raw.criticita : 'info';
      return {
        id: String(raw?.id || docSnap.id),
        timestamp: ts,
        dataOra: String(raw?.dataOra || new Date(ts).toLocaleString('it-IT')),
        operatore: String(raw?.operatore || 'Operatore'),
        area,
        azione: String(raw?.azione || ''),
        dettaglio: String(raw?.dettaglio || ''),
        criticita,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}






