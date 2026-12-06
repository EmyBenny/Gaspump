import { auth, FIREBASE_DATABASE_ID, FIREBASE_PROJECT_ID } from './firebase';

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
  path: string | null
): never {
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

export function formatFirebaseUiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);

  if (raw.includes('Quota exceeded')) {
    return `Firestore daily free-tier quota exceeded (resets midnight Pacific). Manage plan: https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIREBASE_DATABASE_ID}/data?openUpgradeDialog=true`;
  }

  if (raw.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not yet authorized in Firebase Authentication. Add "${host}" at https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`;
  }

  if (raw.includes('auth/operation-not-allowed')) {
    return `Email/Password sign-in is not enabled yet in Firebase Authentication. Enable the "Email/Password" provider at https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`;
  }

  if (
    raw.includes('auth/invalid-credential') ||
    raw.includes('auth/wrong-password') ||
    raw.includes('auth/user-not-found')
  ) {
    return 'Invalid email or password. Please check your credentials or use "Forgot password?".';
  }

  if (raw.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Switch to Sign In or reset your password.';
  }

  if (raw.includes('auth/weak-password')) {
    return 'Password is too weak. Please enter at least 6 characters.';
  }

  if (raw.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }

  if (raw.includes('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }

  if (raw.includes('auth/popup-closed-by-user') || raw.includes('auth/cancelled-popup-request')) {
    return 'Google sign-in popup was closed before completing authentication.';
  }

  if (raw.includes('auth/popup-blocked')) {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }

  if (raw.includes('auth/unauthorized-continue-uri') || raw.includes('auth/invalid-continue-uri')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not yet authorized in Firebase Authentication. Add "${host}" at https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('permission')) {
        return `Permission denied for ${parsed.operationType ?? 'operation'} on ${parsed.path ?? 'resource'}. Verify your email is verified and your operator role is active.`;
      }
      return parsed.error;
    }
  } catch {
    // Not a JSON FirestoreErrorInfo payload
  }

  return raw;
}
