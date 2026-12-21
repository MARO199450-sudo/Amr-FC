import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth } from 'firebase/auth';
import {
  Firestore,
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
export const FIRESTORE_PRICING_URL = 'https://firebase.google.com/pricing#cloud-firestore';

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

export function isFirestoreQuotaError(error: unknown): boolean {
  const raw =
    error instanceof Error
      ? `${error.message} ${String((error as { code?: unknown }).code ?? '')}`
      : String(error ?? '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('quota limit exceeded') ||
    lower.includes('quota exceeded') ||
    lower.includes('resource-exhausted') ||
    lower.includes('resource_exhausted') ||
    lower.includes('free daily read units') ||
    lower.includes('free daily write units')
  );
}

export function isFirestoreOfflineError(error: unknown): boolean {
  const raw =
    error instanceof Error
      ? `${error.message} ${String((error as { code?: unknown }).code ?? '')}`
      : String(error ?? '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('client is offline') ||
    lower.includes('unavailable') ||
    lower.includes('network-request-failed') ||
    lower.includes('firestore_client_offline')
  );
}

const QUOTA_COOLDOWN_KEY = `amr_fc_firestore_quota_${firebaseConfig.projectId}_${firebaseConfig.firestoreDatabaseId}`;

export function getCurrentPacificDateKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function isFirestoreQuotaExhaustedToday(): boolean {
  const today = getCurrentPacificDateKey();
  try {
    if (typeof window === 'undefined') return false;
    if (window.localStorage.getItem(QUOTA_COOLDOWN_KEY) === today) return true;
  } catch {
    // Ignore localStorage read failures
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage.getItem(QUOTA_COOLDOWN_KEY) === today) {
      return true;
    }
  } catch {
    // Ignore sessionStorage read failures
  }
  return false;
}

export function markFirestoreQuotaExhaustedToday(): void {
  const today = getCurrentPacificDateKey();
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(QUOTA_COOLDOWN_KEY, today);
    }
  } catch {
    // Ignore localStorage write failures
  }
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(QUOTA_COOLDOWN_KEY, today);
    }
  } catch {
    // Ignore sessionStorage write failures
  }
  void pauseFirestoreForQuota();
}

export function clearFirestoreQuotaExhaustedToday(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(QUOTA_COOLDOWN_KEY);
    }
  } catch {
    // Ignore localStorage removal failures
  }
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(QUOTA_COOLDOWN_KEY);
    }
  } catch {
    // Ignore sessionStorage removal failures
  }
}

let networkPausedForQuota = false;

export async function pauseFirestoreForQuota(): Promise<void> {
  networkPausedForQuota = true;
  try {
    await disableNetwork(db);
  } catch {
    // Ignore disableNetwork failures
  }
}

export async function resumeFirestoreNetwork(): Promise<void> {
  if (!networkPausedForQuota) return;
  networkPausedForQuota = false;
  try {
    await enableNetwork(db);
  } catch {
    // Ignore enableNetwork failures
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (isFirestoreQuotaError(error)) {
    markFirestoreQuotaExhaustedToday();
    throw new Error('FIRESTORE_WRITE_QUOTA_COOLDOWN');
  }
  if (isFirestoreOfflineError(error)) {
    throw new Error('FIRESTORE_CLIENT_OFFLINE');
  }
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

async function testConnection() {
  if (isFirestoreQuotaExhaustedToday()) {
    void pauseFirestoreForQuota();
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      markFirestoreQuotaExhaustedToday();
      return;
    }
    if (
      error instanceof Error &&
      error.message.includes('the client is offline') &&
      (typeof navigator === 'undefined' || navigator.onLine)
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
