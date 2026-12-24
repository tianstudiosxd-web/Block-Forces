import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import type { PlayerAccount, PrimaryWeaponId } from '../types/blockForce';
import { generatePlayerId, sanitizePlayerName } from './blockForceStore';

interface RawFirebaseConfig {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

// Optional JSON import via Vite glob so Vercel builds succeed even when
// firebase-applet-config.json is omitted and VITE_FIREBASE_* env vars are used instead.
const localConfigModules = import.meta.glob<RawFirebaseConfig>(
  '../../firebase-applet-config.json',
  { eager: true, import: 'default' },
);
const localConfig: RawFirebaseConfig =
  localConfigModules['../../firebase-applet-config.json'] ?? {};

function pickEnv(val: unknown, test: (s: string) => boolean): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  return trimmed && test(trimmed) ? trimmed : '';
}

const isValidApiKey = (s: string) => /^AIza[0-9A-Za-z_-]{25,}$/.test(s);
const isValidDomain = (s: string) => s.includes('.') && /^[a-zA-Z0-9.-]+$/.test(s);
const isValidProjectId = (s: string) => /^[a-z][a-z0-9-]{4,62}$/.test(s);
const isValidAppId = (s: string) => /^[0-9]+:[0-9]+:web:[a-zA-Z0-9]+$/.test(s);
const isValidSenderId = (s: string) => /^[0-9]{6,20}$/.test(s);
const isValidMeasurementId = (s: string) => /^G-[A-Z0-9]+$/i.test(s);
const isValidDatabaseId = (s: string) =>
  s === '(default)' || (/^[a-z][a-z0-9-]{3,62}$/.test(s) && s.includes('-'));

// Prefer firebase-applet-config.json when present; fall back to format-validated
// VITE_FIREBASE_* env vars for Vercel deployments without the JSON file.
const resolvedConfig: RawFirebaseConfig = {
  apiKey:
    (localConfig.apiKey && isValidApiKey(localConfig.apiKey) ? localConfig.apiKey : '') ||
    pickEnv(import.meta.env.VITE_FIREBASE_API_KEY, isValidApiKey),
  authDomain:
    (localConfig.authDomain && isValidDomain(localConfig.authDomain)
      ? localConfig.authDomain
      : '') || pickEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN, isValidDomain),
  projectId:
    (localConfig.projectId && isValidProjectId(localConfig.projectId)
      ? localConfig.projectId
      : '') || pickEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID, isValidProjectId),
  storageBucket:
    (localConfig.storageBucket && isValidDomain(localConfig.storageBucket)
      ? localConfig.storageBucket
      : '') || pickEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET, isValidDomain),
  messagingSenderId:
    (localConfig.messagingSenderId && isValidSenderId(localConfig.messagingSenderId)
      ? localConfig.messagingSenderId
      : '') ||
    pickEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID, isValidSenderId),
  appId:
    (localConfig.appId && isValidAppId(localConfig.appId) ? localConfig.appId : '') ||
    pickEnv(import.meta.env.VITE_FIREBASE_APP_ID, isValidAppId),
  measurementId:
    (localConfig.measurementId && isValidMeasurementId(localConfig.measurementId)
      ? localConfig.measurementId
      : '') ||
    pickEnv(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID, isValidMeasurementId),
  firestoreDatabaseId:
    (localConfig.firestoreDatabaseId &&
    isValidDatabaseId(localConfig.firestoreDatabaseId)
      ? localConfig.firestoreDatabaseId
      : '') || pickEnv(import.meta.env.VITE_FIREBASE_DATABASE_ID, isValidDatabaseId),
};

const missingFields: string[] = [];
if (!resolvedConfig.apiKey) missingFields.push('VITE_FIREBASE_API_KEY');
if (!resolvedConfig.projectId) missingFields.push('VITE_FIREBASE_PROJECT_ID');
if (!resolvedConfig.appId) missingFields.push('VITE_FIREBASE_APP_ID');

const hasRequiredFirebaseConfig = missingFields.length === 0;

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let initIssue: string | null = hasRequiredFirebaseConfig
  ? null
  : `Firebase belum dikonfigurasi pada deployment ini. Pastikan file firebase-applet-config.json ikut ter-deploy atau isi env valid di Vercel: ${missingFields.join(', ')}.`;

if (hasRequiredFirebaseConfig) {
  try {
    app =
      getApps().length > 0
        ? getApp()
        : initializeApp({
            apiKey: resolvedConfig.apiKey,
            authDomain: resolvedConfig.authDomain || undefined,
            projectId: resolvedConfig.projectId,
            storageBucket: resolvedConfig.storageBucket || undefined,
            messagingSenderId: resolvedConfig.messagingSenderId || undefined,
            appId: resolvedConfig.appId,
            measurementId: resolvedConfig.measurementId || undefined,
          });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    initIssue = `Gagal inisialisasi Firebase App: ${msg}`;
    console.warn(initIssue);
  }

  if (app) {
    try {
      authInstance = getAuth(app);
      void setPersistence(authInstance, browserLocalPersistence).catch(() => {
        if (!authInstance) return;
        void setPersistence(authInstance, browserSessionPersistence).catch(() => {
          if (!authInstance) return;
          void setPersistence(authInstance, inMemoryPersistence).catch(() => {});
        });
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      initIssue = `Gagal inisialisasi Firebase Auth: ${msg}`;
      console.warn(initIssue);
      authInstance = null;
    }

    try {
      const dbId = resolvedConfig.firestoreDatabaseId?.trim();
      const firestoreSettings = { experimentalAutoDetectLongPolling: true };
      try {
        dbInstance = dbId
          ? initializeFirestore(app, firestoreSettings, dbId)
          : initializeFirestore(app, firestoreSettings);
      } catch {
        dbInstance = dbId ? getFirestore(app, dbId) : getFirestore(app);
      }
    } catch (err) {
      console.warn('Firestore initialization skipped:', err);
      dbInstance = null;
    }
  }
}

export const firebaseEnabled = Boolean(app && authInstance);
export const firebaseInitIssue = initIssue;
export const db: Firestore | null = dbInstance;
export const auth: Auth | null = authInstance;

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested || !db) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  connectionTested = true;
  const activeDb = db;
  try {
    await getDocFromServer(doc(activeDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      // Allow Firestore auto-detected long polling to establish in proxied iframes/browsers.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        await getDocFromServer(doc(activeDb, 'test', 'connection'));
      } catch (retryError) {
        if (
          retryError instanceof Error &&
          retryError.message.includes('the client is offline')
        ) {
          console.warn('Firestore connection is temporarily offline; requests will retry.');
        }
      }
    }
  }
}

void testConnection();

export interface CloudPlayerProfile {
  uid: string;
  idNumber: string;
  name: string;
  nameLower: string;
  level: number;
  xp: number;
  coins: number;
  kills: number;
  wins: number;
  matches: number;
  skin: string;
  headgear: string;
  weaponFinish: string;
  primaryWeapon: PrimaryWeaponId;
  tacticalKit: string;
  teamCode: string;
  online: boolean;
}

export interface CloudFriendLink {
  ownerUid: string;
  friendUid: string;
  friendIdNumber: string;
  friendName: string;
  level: number;
  skin: string;
  headgear: string;
  primaryWeapon: PrimaryWeaponId;
}

export interface CloudFriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromIdNumber: string;
  fromName: string;
  fromLevel: number;
  fromSkin: string;
  fromHeadgear: string;
  fromPrimaryWeapon: PrimaryWeaponId;
  toIdNumber: string;
  toName: string;
  status: 'pending' | 'accepted' | 'declined';
}

export function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const tag = code ? ` (${code})` : '';

  if (
    code === 'auth/api-key-not-valid' ||
    msg.includes('api-key-not-valid') ||
    code === 'auth/invalid-api-key'
  ) {
    return `Konfigurasi API key Firebase tidak valid${tag}.`;
  }
  if (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/admin-restricted-operation' ||
    msg.includes('operation-not-allowed')
  ) {
    return 'Metode Email/Password belum diaktifkan di Firebase Console.';
  }
  if (code === 'auth/invalid-email' || code === 'auth/missing-email' || msg.includes('invalid-email')) {
    return 'Format alamat email tidak valid.';
  }
  if (code === 'auth/email-already-in-use' || msg.includes('email-already-in-use')) {
    return 'Email sudah terdaftar. Silakan pindah ke tab Masuk.';
  }
  if (
    code === 'auth/weak-password' ||
    code === 'auth/missing-password' ||
    code === 'auth/password-does-not-meet-requirements' ||
    msg.includes('weak-password')
  ) {
    return 'Password belum memenuhi syarat keamanan (minimal 6 karakter).';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    msg.includes('invalid-credential')
  ) {
    return 'Email atau password salah.';
  }
  if (code === 'auth/user-disabled') {
    return 'Akun email ini telah dinonaktifkan.';
  }
  if (code === 'auth/too-many-requests' || msg.includes('too-many-requests')) {
    return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
  }
  if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
    return 'Koneksi jaringan gagal. Periksa internet Anda lalu coba lagi.';
  }
  if (code === 'auth/web-storage-unsupported') {
    return 'Browser memblokir penyimpanan sesi. Izinkan cookie/storage lalu coba lagi.';
  }
  if (msg.includes('belum dikonfigurasi')) {
    return msg;
  }
  return `Autentikasi email gagal${tag}. Periksa data lalu coba lagi.`;
}

export async function signInWithEmail(email: string, password: string) {
  if (!auth) {
    throw new Error(
      firebaseInitIssue || 'Firebase belum dikonfigurasi pada deployment ini.',
    );
  }
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string,
) {
  if (!auth) {
    throw new Error(
      firebaseInitIssue || 'Firebase belum dikonfigurasi pada deployment ini.',
    );
  }
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = sanitizePlayerName(displayName) || 'Operator';
  try {
    await updateProfile(cred.user, { displayName: cleanName });
  } catch {
    // Profile name update is optional
  }
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Verification email can be resent later from the Friends menu
  }
  return cred;
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth?.currentUser) {
    throw new Error('Belum ada akun email yang masuk.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function sendResetPassword(email: string): Promise<void> {
  if (!auth) {
    throw new Error(
      firebaseInitIssue || 'Firebase belum dikonfigurasi pada deployment ini.',
    );
  }
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutFirebase() {
  if (!auth) return;
  return signOut(auth);
}

export async function syncCloudAccount(
  account: PlayerAccount,
  teamCode: string,
): Promise<CloudPlayerProfile | null> {
  const user = auth?.currentUser;
  if (!db || !user || !user.emailVerified) return null;

  const playerPath = `players/${user.uid}`;
  const privatePath = `playersPrivate/${user.uid}`;
  const cleanName = sanitizePlayerName(account.name) || 'Operator';
  const cleanId = /^[0-9]{8}$/.test(account.idNumber) ? account.idNumber : generatePlayerId();

  try {
    const playerRef = doc(db, 'players', user.uid);
    const snap = await getDoc(playerRef);
    const payload = {
      uid: user.uid,
      idNumber: cleanId,
      name: cleanName,
      nameLower: cleanName.toLowerCase(),
      level: Math.max(1, Math.min(9999, Math.round(account.level))),
      xp: Math.max(0, Math.round(account.xp)),
      coins: Math.max(0, Math.round(account.coins)),
      kills: Math.max(0, Math.round(account.kills)),
      wins: Math.max(0, Math.round(account.wins)),
      matches: Math.max(0, Math.round(account.matches)),
      skin: account.wardrobe.skin.slice(0, 32),
      headgear: account.wardrobe.headgear.slice(0, 32),
      weaponFinish: account.wardrobe.weaponFinish.slice(0, 32),
      primaryWeapon: account.loadout.primary,
      tacticalKit: account.loadout.tactical.slice(0, 32),
      teamCode: teamCode.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || 'BF-0000',
      online: true,
    };

    if (!snap.exists()) {
      await setDoc(playerRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(playerRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }

    if (user.email) {
      const privRef = doc(db, 'playersPrivate', user.uid);
      const privSnap = await getDoc(privRef);
      if (!privSnap.exists()) {
        await setDoc(privRef, {
          uid: user.uid,
          email: user.email.slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${playerPath} / ${privatePath}`);
  }
}

export async function searchCloudPlayers(rawQuery: string): Promise<CloudPlayerProfile[]> {
  const user = auth?.currentUser;
  if (!db || !user) return [];
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  const path = 'players';
  try {
    const results: CloudPlayerProfile[] = [];
    const seen = new Set<string>();

    if (/^[0-9]{4,8}$/.test(trimmed)) {
      const qById = query(
        collection(db, path),
        where('idNumber', '==', trimmed),
        limit(10),
      );
      const snapId = await getDocs(qById);
      snapId.forEach((d) => {
        const data = d.data() as CloudPlayerProfile;
        if (data.uid !== user.uid && !seen.has(data.uid)) {
          seen.add(data.uid);
          results.push(data);
        }
      });
    }

    const lower = trimmed.toLowerCase();
    const qByName = query(
      collection(db, path),
      where('nameLower', '>=', lower),
      where('nameLower', '<=', `${lower}\uf8ff`),
      limit(15),
    );
    const snapName = await getDocs(qByName);
    snapName.forEach((d) => {
      const data = d.data() as CloudPlayerProfile;
      if (data.uid !== user.uid && !seen.has(data.uid)) {
        seen.add(data.uid);
        results.push(data);
      }
    });

    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sendCloudFriendRequest(
  fromProfile: CloudPlayerProfile,
  toProfile: CloudPlayerProfile,
): Promise<void> {
  const user = auth?.currentUser;
  if (!db || !user || !user.emailVerified || fromProfile.uid !== user.uid) return;
  const reqId = `${fromProfile.uid}_${toProfile.uid}`;
  const path = `friendRequests/${reqId}`;
  try {
    const reqRef = doc(db, 'friendRequests', reqId);
    const existingSnap = await getDoc(reqRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as CloudFriendRequest;
      if (existingData.status === 'pending' || existingData.status === 'accepted') {
        return;
      }
      await deleteDoc(reqRef);
    }
    await setDoc(reqRef, {
      fromUid: fromProfile.uid,
      toUid: toProfile.uid,
      fromIdNumber: fromProfile.idNumber,
      fromName: fromProfile.name,
      fromLevel: fromProfile.level,
      fromSkin: fromProfile.skin,
      fromHeadgear: fromProfile.headgear,
      fromPrimaryWeapon: fromProfile.primaryWeapon,
      toIdNumber: toProfile.idNumber,
      toName: toProfile.name,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function respondCloudFriendRequest(
  req: CloudFriendRequest,
  myProfile: CloudPlayerProfile,
  accept: boolean,
): Promise<void> {
  const user = auth?.currentUser;
  if (!db || !user || !user.emailVerified || req.toUid !== user.uid) return;
  const path = `friendRequests/${req.id}`;
  try {
    const reqRef = doc(db, 'friendRequests', req.id);
    if (!accept) {
      await updateDoc(reqRef, {
        status: 'declined',
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'players', myProfile.uid, 'friends', req.fromUid), {
      ownerUid: myProfile.uid,
      friendUid: req.fromUid,
      friendIdNumber: req.fromIdNumber,
      friendName: req.fromName,
      level: req.fromLevel,
      skin: req.fromSkin,
      headgear: req.fromHeadgear,
      primaryWeapon: req.fromPrimaryWeapon,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'players', req.fromUid, 'friends', myProfile.uid), {
      ownerUid: req.fromUid,
      friendUid: myProfile.uid,
      friendIdNumber: myProfile.idNumber,
      friendName: myProfile.name,
      level: myProfile.level,
      skin: myProfile.skin,
      headgear: myProfile.headgear,
      primaryWeapon: myProfile.primaryWeapon,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeCloudFriends(
  uid: string,
  onUpdate: (friends: CloudFriendLink[]) => void,
): Unsubscribe {
  if (!db) return () => {};
  const path = `players/${uid}/friends`;
  const q = query(collection(db, 'players', uid, 'friends'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list: CloudFriendLink[] = [];
      snap.forEach((d) => list.push(d.data() as CloudFriendLink));
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeIncomingCloudRequests(
  uid: string,
  onUpdate: (requests: CloudFriendRequest[]) => void,
): Unsubscribe {
  if (!db) return () => {};
  const path = 'friendRequests';
  const q = query(
    collection(db, path),
    where('toUid', '==', uid),
    where('status', '==', 'pending'),
    limit(25),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: CloudFriendRequest[] = [];
      snap.forEach((d) => {
        list.push({ ...(d.data() as Omit<CloudFriendRequest, 'id'>), id: d.id });
      });
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}
