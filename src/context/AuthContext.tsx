import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, formatFirestoreErrorForUser, isFirebaseConfigured } from '../lib/firebase';
import {
  applyEmailVerificationCode,
  changeUserPassword,
  confirmPasswordResetWithCode,
  deleteAccountAndCloudData,
  ensureUserProfile,
  formatFirebaseAuthError,
  logoutUser,
  registerWithEmail,
  reloadCurrentUser,
  requestPasswordReset,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  updateAccountProfile,
} from '../services/authService';
import { UserProfile } from '../types/inventory';

export interface AuthUserSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  creationTime: string | null;
  lastSignInTime: string | null;
  providerIds: string[];
}

interface AuthContextValue {
  isConfigured: boolean;
  authReady: boolean;
  user: AuthUserSummary | null;
  profile: UserProfile | null;
  isVerified: boolean;
  authBusy: boolean;
  authError: string | null;
  authNotice: string | null;
  resetActionCode: string | null;
  clearAuthMessages: () => void;
  clearResetActionCode: () => void;
  register: (params: {
    email: string;
    password: string;
    displayName: string;
    workshopName?: string;
  }) => Promise<boolean>;
  loginWithEmail: (email: string, password: string) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  confirmPasswordReset: (newPassword: string) => Promise<boolean>;
  resendVerification: () => Promise<boolean>;
  refreshVerificationStatus: () => Promise<boolean>;
  updateProfile: (params: {
    displayName: string;
    workshopName: string;
    phoneNumber?: string;
    photoURL: string;
  }) => Promise<boolean>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  deleteAccount: (currentPassword?: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toUserSummary(u: User): AuthUserSummary {
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoURL: u.photoURL,
    emailVerified: u.emailVerified,
    creationTime: u.metadata.creationTime ?? null,
    lastSignInTime: u.metadata.lastSignInTime ?? null,
    providerIds: u.providerData.map((p) => p.providerId),
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [resetActionCode, setResetActionCode] = useState<string | null>(null);

  // Handle Firebase email action links (?mode=resetPassword&oobCode=... or ?mode=verifyEmail&oobCode=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const oobCode = params.get('oobCode');
    if (!mode || !oobCode) return;

    if (mode === 'resetPassword') {
      setResetActionCode(oobCode);
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (mode === 'verifyEmail') {
      void (async () => {
        try {
          await applyEmailVerificationCode(oobCode);
          const reloaded = await reloadCurrentUser();
          if (reloaded) {
            setUser(toUserSummary(reloaded));
          }
          setAuthNotice('Your email address has been verified. Cloud synchronization is now unlocked.');
        } catch (error) {
          setAuthError(formatFirebaseAuthError(error));
        } finally {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      })();
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUser(null);
        setProfile(null);
        setAuthReady(true);
        return;
      }

      setUser(toUserSummary(firebaseUser));
      try {
        const userProfile = await ensureUserProfile(firebaseUser);
        setProfile(userProfile);
      } catch (err) {
        console.error('Failed to load user profile:', err);
        setAuthError(formatFirestoreErrorForUser(err));
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  const clearAuthMessages = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const clearResetActionCode = useCallback(() => {
    setResetActionCode(null);
  }, []);

  const register = useCallback(
    async (params: {
      email: string;
      password: string;
      displayName: string;
      workshopName?: string;
    }): Promise<boolean> => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        const { user: created, profile: createdProfile } = await registerWithEmail(params);
        setUser(toUserSummary(created));
        setProfile(createdProfile);
        setAuthNotice(
          `Account created. A verification link was sent to ${created.email}. Verify your email to enable cloud sync.`
        );
        return true;
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const loginWithEmail = useCallback(async (email: string, password: string): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const { user: signedIn, profile: signedProfile } = await signInWithEmail(email, password);
      setUser(toUserSummary(signedIn));
      setProfile(signedProfile);
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const loginWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const { user: signedIn, profile: signedProfile } = await signInWithGoogle();
      setUser(toUserSummary(signedIn));
      setProfile(signedProfile);
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await logoutUser();
      setUser(null);
      setProfile(null);
      setAuthNotice('Signed out of cloud account. Workshop continues in local mode.');
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await requestPasswordReset(email);
      setAuthNotice(`Password reset instructions sent to ${email.trim()}.`);
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const confirmPasswordReset = useCallback(
    async (newPassword: string): Promise<boolean> => {
      if (!resetActionCode) {
        setAuthError('No active password reset link found.');
        return false;
      }
      setAuthBusy(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        await confirmPasswordResetWithCode(resetActionCode, newPassword);
        setResetActionCode(null);
        setAuthNotice('Your password has been reset. You can now sign in with your new password.');
        return true;
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    [resetActionCode]
  );

  const resendVerification = useCallback(async (): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await resendVerificationEmail();
      setAuthNotice('Verification email sent. Check your inbox and click the verification link.');
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const reloaded = await reloadCurrentUser();
      if (!reloaded) return false;
      const summary = toUserSummary(reloaded);
      setUser(summary);
      if (summary.emailVerified) {
        setAuthNotice('Email verified. Cloud storage and synchronization are now active.');
        return true;
      }
      setAuthError('Email is not verified yet. Please click the verification link in your inbox first.');
      return false;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const updateProfile = useCallback(
    async (params: {
      displayName: string;
      workshopName: string;
      phoneNumber?: string;
      photoURL: string;
    }): Promise<boolean> => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        const updatedProfile = await updateAccountProfile(params);
        setProfile(updatedProfile);
        if (auth.currentUser) {
          setUser(toUserSummary(auth.currentUser));
        }
        setAuthNotice('Account profile updated.');
        return true;
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<boolean> => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        await changeUserPassword(currentPassword, newPassword);
        setAuthNotice('Password updated successfully.');
        return true;
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const deleteAccount = useCallback(async (currentPassword?: string): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await deleteAccountAndCloudData(currentPassword);
      setUser(null);
      setProfile(null);
      setAuthNotice('Your cloud account and online workshop records have been permanently deleted.');
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const isVerified = Boolean(user && user.emailVerified);

  const value = useMemo<AuthContextValue>(
    () => ({
      isConfigured: isFirebaseConfigured,
      authReady,
      user,
      profile,
      isVerified,
      authBusy,
      authError,
      authNotice,
      resetActionCode,
      clearAuthMessages,
      clearResetActionCode,
      register,
      loginWithEmail,
      loginWithGoogle,
      logout,
      sendPasswordReset,
      confirmPasswordReset,
      resendVerification,
      refreshVerificationStatus,
      updateProfile,
      changePassword,
      deleteAccount,
    }),
    [
      authBusy,
      authError,
      authNotice,
      authReady,
      changePassword,
      clearAuthMessages,
      clearResetActionCode,
      confirmPasswordReset,
      deleteAccount,
      isVerified,
      loginWithEmail,
      loginWithGoogle,
      logout,
      profile,
      refreshVerificationStatus,
      register,
      resendVerification,
      resetActionCode,
      sendPasswordReset,
      updateProfile,
      user,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
