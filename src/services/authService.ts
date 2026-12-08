import {
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatFirestoreErrorForUser,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { UserProfile } from '../types/inventory';

function timestampToIso(value: unknown, fallback: string): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return fallback;
}

function sanitizeDisplayName(name: string | null | undefined, email: string | null | undefined): string {
  const cleaned = (name ?? '').trim();
  if (cleaned.length > 0) return cleaned.slice(0, 120);
  if (email && email.includes('@')) {
    return email.split('@')[0].slice(0, 120) || 'Workshop Owner';
  }
  return 'Workshop Owner';
}

function sanitizeWorkshopName(name: string | undefined): string {
  return (name ?? '').trim().slice(0, 160);
}

function sanitizePhotoUrl(url: string | null | undefined): string {
  return (url ?? '').trim().slice(0, 500);
}

function sanitizePhoneNumber(phone: string | null | undefined): string {
  return (phone ?? '').trim().slice(0, 40);
}

function normalizeUserRole(role: unknown): UserProfile['role'] {
  if (role === 'owner' || role === 'admin' || role === 'manager' || role === 'staff') {
    return role;
  }
  return 'owner';
}

export function formatFirebaseAuthError(error: unknown): string {
  if (!(error instanceof Error)) return 'An unexpected authentication error occurred.';
  const msg = error.message;
  if (msg.includes('auth/email-already-in-use')) {
    return 'An account with this email address already exists.';
  }
  if (msg.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Password must be at least 6 characters long.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
    return 'Invalid email or password. Please verify your credentials.';
  }
  if (msg.includes('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a few minutes before trying again.';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing.';
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'Browser blocked the sign-in popup. Please allow popups for this site.';
  }
  if (msg.includes('auth/operation-not-allowed')) {
    return 'This sign-in provider is not yet enabled in Firebase Authentication Console.';
  }
  if (msg.includes('auth/requires-recent-login')) {
    return 'For your security, please verify your current password or sign in again before completing this action.';
  }
  if (msg.includes('auth/expired-action-code') || msg.includes('auth/invalid-action-code')) {
    return 'This reset or verification link has expired or already been used.';
  }
  return formatFirestoreErrorForUser(error);
}

const inFlightProfileSyncs = new Map<string, Promise<UserProfile>>();

export function ensureUserProfile(
  user: User,
  overrides?: { displayName?: string; workshopName?: string; phoneNumber?: string }
): Promise<UserProfile> {
  const previous = inFlightProfileSyncs.get(user.uid);
  if (previous && !overrides) {
    return previous;
  }

  const run = async (): Promise<UserProfile> => {
    if (previous) {
      await previous.catch(() => undefined);
    }
    return ensureUserProfileSequential(user, overrides);
  };

  const tracked = run().finally(() => {
    if (inFlightProfileSyncs.get(user.uid) === tracked) {
      inFlightProfileSyncs.delete(user.uid);
    }
  });
  inFlightProfileSyncs.set(user.uid, tracked);
  return tracked;
}

async function ensureUserProfileSequential(
  user: User,
  overrides?: { displayName?: string; workshopName?: string; phoneNumber?: string }
): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const nowIso = new Date().toISOString();

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    const email = (user.email ?? 'owner@workshop.local').slice(0, 254);
    const displayName = sanitizeDisplayName(overrides?.displayName ?? user.displayName, email);
    const workshopName = sanitizeWorkshopName(overrides?.workshopName);
    const phoneNumber = sanitizePhoneNumber(overrides?.phoneNumber ?? user.phoneNumber);
    const photoURL = sanitizePhotoUrl(user.photoURL);

    try {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        workshopName,
        phoneNumber,
        photoURL,
        role: 'owner',
        lastLoginAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      uid: user.uid,
      email,
      displayName,
      workshopName,
      phoneNumber,
      photoURL,
      role: 'owner',
      lastLoginAt: nowIso,
      createdAt: user.metadata.creationTime ? new Date(user.metadata.creationTime).toISOString() : nowIso,
      updatedAt: nowIso,
    };
  }

  const data = existingSnap.data();
  const nextEmail = (user.email ?? data.email ?? 'owner@workshop.local').slice(0, 254);
  const nextDisplayName = overrides?.displayName
    ? sanitizeDisplayName(overrides.displayName, nextEmail)
    : sanitizeDisplayName(data.displayName ?? user.displayName, nextEmail);
  const nextWorkshopName =
    overrides?.workshopName !== undefined
      ? sanitizeWorkshopName(overrides.workshopName)
      : sanitizeWorkshopName(data.workshopName);
  const nextPhoneNumber =
    overrides?.phoneNumber !== undefined
      ? sanitizePhoneNumber(overrides.phoneNumber)
      : sanitizePhoneNumber(data.phoneNumber ?? user.phoneNumber);
  const nextPhotoURL = sanitizePhotoUrl(data.photoURL || user.photoURL);
  const resolvedRole = normalizeUserRole(data.role);

  try {
    await updateDoc(ref, {
      email: nextEmail,
      displayName: nextDisplayName,
      workshopName: nextWorkshopName,
      phoneNumber: nextPhoneNumber,
      photoURL: nextPhotoURL,
      lastLoginAt: nowIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return {
    uid: user.uid,
    email: nextEmail,
    displayName: nextDisplayName,
    workshopName: nextWorkshopName,
    phoneNumber: nextPhoneNumber,
    photoURL: nextPhotoURL,
    role: resolvedRole,
    lastLoginAt: nowIso,
    createdAt: timestampToIso(
      data.createdAt,
      user.metadata.creationTime ? new Date(user.metadata.creationTime).toISOString() : nowIso
    ),
    updatedAt: nowIso,
  };
}

export async function registerWithEmail(params: {
  email: string;
  password: string;
  displayName: string;
  workshopName?: string;
}): Promise<{ user: User; profile: UserProfile }> {
  const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
  const cleanName = sanitizeDisplayName(params.displayName, params.email);
  await updateProfile(cred.user, { displayName: cleanName });
  await sendEmailVerification(cred.user);
  const profile = await ensureUserProfile(cred.user, {
    displayName: cleanName,
    workshopName: params.workshopName,
  });
  return { user: cred.user, profile };
}

export async function signInWithEmail(email: string, password: string): Promise<{ user: User; profile: UserProfile }> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  const profile = await ensureUserProfile(cred.user);
  return { user: cred.user, profile };
}

export async function signInWithGoogle(): Promise<{ user: User; profile: UserProfile }> {
  const cred = await signInWithPopup(auth, googleAuthProvider);
  const profile = await ensureUserProfile(cred.user);
  return { user: cred.user, profile };
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

export async function requestPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function confirmPasswordResetWithCode(oobCode: string, newPassword: string): Promise<void> {
  await confirmPasswordReset(auth, oobCode, newPassword);
}

export async function applyEmailVerificationCode(oobCode: string): Promise<void> {
  await applyActionCode(auth, oobCode);
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) throw new Error('No active user session.');
  await sendEmailVerification(auth.currentUser);
}

export async function reloadCurrentUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
}

export async function changeUserPassword(currentPassword: string, newPassword: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('No authenticated email account found.');
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export async function updateAccountProfile(params: {
  displayName: string;
  workshopName: string;
  phoneNumber?: string;
  photoURL: string;
}): Promise<UserProfile> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to update your profile.');

  const displayName = sanitizeDisplayName(params.displayName, user.email);
  const workshopName = sanitizeWorkshopName(params.workshopName);
  const phoneNumber = sanitizePhoneNumber(params.phoneNumber);
  const photoURL = sanitizePhotoUrl(params.photoURL);

  await updateProfile(user, {
    displayName,
    photoURL: photoURL || null,
  });

  const path = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      displayName,
      workshopName,
      ...(params.phoneNumber !== undefined ? { phoneNumber } : {}),
      photoURL,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return ensureUserProfile(user, {
    displayName,
    workshopName,
    ...(params.phoneNumber !== undefined ? { phoneNumber } : {}),
  });
}

const USER_SUBCOLLECTIONS = [
  'transactions',
  'purchaseOrders',
  'activities',
  'materials',
  'categories',
  'units',
  'suppliers',
  'backups',
  'settings',
  'workshopSettings',
  'workshopBranding',
  'counters',
  'teamMembers',
] as const;

export async function deleteAccountAndCloudData(currentPassword?: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('No active user session.');

  const isPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  if (isPasswordProvider) {
    if (!currentPassword) {
      throw new Error('Please enter your current password to confirm account deletion.');
    }
    if (!user.email) throw new Error('Missing account email.');
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
  } else {
    await reauthenticateWithPopup(user, googleAuthProvider);
  }

  // Delete all cloud subcollections first while authenticated and verified
  if (user.emailVerified) {
    for (const subcol of USER_SUBCOLLECTIONS) {
      const colPath = `users/${user.uid}/${subcol}`;
      let snap;
      try {
        snap = await getDocs(
          query(collection(db, 'users', user.uid, subcol), where('ownerId', '==', user.uid), limit(500))
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, colPath);
      }
      if (!snap.empty) {
        for (let i = 0; i < snap.docs.length; i += 400) {
          const batch = writeBatch(db);
          snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
          try {
            await batch.commit();
          } catch (error) {
            handleFirestoreError(error, OperationType.DELETE, colPath);
          }
        }
      }
    }
  }

  const profilePath = `users/${user.uid}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, profilePath);
  }

  await deleteUser(user);
}
