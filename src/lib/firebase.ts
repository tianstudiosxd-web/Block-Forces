import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { PlayerAccount, PrimaryWeaponId } from '../types/blockForce';
import { generatePlayerId, sanitizePlayerName } from './blockForceStore';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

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
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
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
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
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

export async function signInWithGooglePopup() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutFirebase() {
  return signOut(auth);
}

export async function syncCloudAccount(
  account: PlayerAccount,
  teamCode: string,
): Promise<CloudPlayerProfile | null> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;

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
  const user = auth.currentUser;
  if (!user) return [];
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
  const user = auth.currentUser;
  if (!user || !user.emailVerified || fromProfile.uid !== user.uid) return;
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
  const user = auth.currentUser;
  if (!user || !user.emailVerified || req.toUid !== user.uid) return;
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
