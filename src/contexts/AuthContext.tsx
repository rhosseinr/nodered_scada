import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, isFirestoreOfflineError } from '../firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  ensureUserProfile,
  type UserRole,
  type WorkspaceUser,
} from '../services/firestoreService';

export type AuthMode = 'firebase' | 'local' | null;

export interface LocalAuthStatus {
  loaded: boolean;
  configured: boolean;
  needsSetup: boolean;
  source: 'env' | 'claimed' | 'none' | 'error';
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: WorkspaceUser | null;
  authMode: AuthMode;
  isAuthenticated: boolean;
  authReady: boolean;
  authError: string | null;
  firestoreOffline: boolean;
  localAuthStatus: LocalAuthStatus;
  localAuthError: string | null;
  role: UserRole;
  canEdit: boolean;
  isAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithPassword: (username: string, password: string) => Promise<boolean>;
  setupLocalAdmin: (username: string, password: string) => Promise<boolean>;
  refreshLocalAuthStatus: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthError(err: unknown): string {
  const rec = err as { code?: string; message?: string } | null;
  const code = rec?.code ?? '';
  const message = rec?.message ?? '';

  if (code === 'auth/unauthorized-domain' || message.includes('unauthorized-domain')) {
    return `دامنه فعلی (${window.location.hostname}) در فهرست دامنه‌های مجاز Firebase Auth قرار ندارد. (auth/unauthorized-domain)`;
  }
  if (code === 'auth/popup-blocked' || message.includes('popup-blocked')) {
    return 'مرورگر پنجره ورود گوگل را مسدود کرد. لطفاً اجازه باز شدن Pop-up را بدهید و دوباره تلاش کنید. (auth/popup-blocked)';
  }
  if (code === 'auth/popup-closed-by-user' || message.includes('popup-closed-by-user')) {
    return 'پنجره ورود گوگل پیش از تکمیل احراز هویت بسته شد. اگر ایمیل را انتخاب کردید ولی وارد نشدید، ممکن است مرورگر کوکی‌های شخص ثالث یا ارتباط Pop-up را در پیش‌نمایش محدود کرده باشد. (auth/popup-closed-by-user)';
  }
  if (code === 'auth/cancelled-popup-request' || message.includes('cancelled-popup-request')) {
    return 'درخواست قبلی ورود لغو شد. لطفاً یک بار دیگر روی دکمه ورود کلیک کنید. (auth/cancelled-popup-request)';
  }
  if (code === 'auth/operation-not-allowed' || message.includes('operation-not-allowed')) {
    return 'ورود با گوگل در تنظیمات Firebase Authentication فعال نشده است. (auth/operation-not-allowed)';
  }
  if (code === 'auth/network-request-failed' || message.includes('network-request-failed')) {
    return 'ارتباط شبکه با سرویس ورود گوگل برقرار نشد. اتصال اینترنت یا فیلترشکن خود را بررسی کنید. (auth/network-request-failed)';
  }
  if (code === 'auth/web-storage-unsupported' || message.includes('web-storage-unsupported')) {
    return 'حافظه مرورگر برای نگه‌داشتن نشست کاربری در دسترس نیست. (auth/web-storage-unsupported)';
  }
  if (code) {
    return `ورود با حساب گوگل انجام نشد. کد خطا: ${code}`;
  }
  return 'ورود با حساب گوگل انجام نشد. لطفاً دوباره تلاش کنید.';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [localToken, setLocalToken] = useState<string | null>(null);
  const [localProfile, setLocalProfile] = useState<WorkspaceUser | null>(null);
  const [profile, setProfile] = useState<WorkspaceUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [firestoreOffline, setFirestoreOffline] = useState(false);
  const [localAuthError, setLocalAuthError] = useState<string | null>(null);
  const [localAuthStatus, setLocalAuthStatus] = useState<LocalAuthStatus>({
    loaded: false,
    configured: false,
    needsSetup: false,
    source: 'none',
  });

  const inFlightProfileRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const localTokenRef = useRef<string | null>(null);
  localTokenRef.current = localToken;

  const refreshLocalAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new Error('status_failed');
      }
      const data = (await res.json()) as {
        configured?: boolean;
        needsSetup?: boolean;
        source?: 'env' | 'claimed' | 'none';
      };
      setLocalAuthStatus({
        loaded: true,
        configured: Boolean(data.configured),
        needsSetup: Boolean(data.needsSetup),
        source: data.source ?? 'none',
      });
    } catch {
      setLocalAuthStatus({
        loaded: true,
        configured: false,
        needsSetup: false,
        source: 'error',
      });
    }
  }, []);

  useEffect(() => {
    void refreshLocalAuthStatus();
  }, [refreshLocalAuthStatus]);

  const loadProfileForUser = useCallback(async (user: User | null) => {
    if (!user) {
      inFlightProfileRef.current = null;
      setProfile(null);
      setAuthError(null);
      setFirestoreOffline(false);
      return;
    }

    if (!user.emailVerified) {
      setProfile({
        uid: user.uid,
        displayName: user.displayName || user.email?.split('@')[0] || 'کاربر',
        photoURL: user.photoURL || undefined,
        role: 'viewer',
        email: user.email || undefined,
      });
      setFirestoreOffline(false);
      setAuthError('ایمیل این حساب تأیید نشده است (email_verified=false)؛ دسترسی نوشتن محدود است.');
      return;
    }

    if (inFlightProfileRef.current?.uid === user.uid) {
      await inFlightProfileRef.current.promise;
      return;
    }

    const promise = (async () => {
      try {
        let wsUser: WorkspaceUser;
        try {
          wsUser = await ensureUserProfile(user);
        } catch (firstErr) {
          if (!isFirestoreOfflineError(firstErr)) {
            throw firstErr;
          }
          // Brief retry for transient proxy/network drops
          await new Promise((resolve) => window.setTimeout(resolve, 900));
          wsUser = await ensureUserProfile(user);
        }
        setProfile(wsUser);
        setFirestoreOffline(false);
        setAuthError(null);
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          const isBootstrap =
            user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
          setProfile({
            uid: user.uid,
            displayName: user.displayName || user.email?.split('@')[0] || 'کاربر',
            photoURL: user.photoURL || undefined,
            role: isBootstrap ? 'admin' : 'viewer',
            email: user.email || undefined,
          });
          setFirestoreOffline(true);
          setAuthError(null);
        } else {
          console.error('Failed to initialize workspace profile:', err);
          setAuthError('ورود انجام شد، اما دریافت اطلاعات سطح دسترسی از دیتابیس با خطا مواجه شد.');
        }
      } finally {
        if (inFlightProfileRef.current?.uid === user.uid) {
          inFlightProfileRef.current = null;
        }
      }
    })();

    inFlightProfileRef.current = { uid: user.uid, promise };
    await promise;
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      void loadProfileForUser(user).finally(() => {
        setAuthReady(true);
      });
    });

    return unsubscribe;
  }, [loadProfileForUser]);

  const applyLocalSession = useCallback(
    (
      token: string,
      user: { uid: string; username: string; displayName: string; role: UserRole }
    ) => {
      setLocalToken(token);
      setLocalProfile({
        uid: user.uid,
        displayName: user.displayName || user.username,
        role: user.role,
      });
      setLocalAuthError(null);
      setAuthError(null);
    },
    []
  );

  const signInWithPassword = useCallback(
    async (username: string, password: string): Promise<boolean> => {
      setLocalAuthError(null);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          token?: string;
          user?: { uid: string; username: string; displayName: string; role: UserRole };
          error?: string;
          needsSetup?: boolean;
        };

        if (!res.ok || !data.token || !data.user) {
          if (data.needsSetup) {
            await refreshLocalAuthStatus();
          }
          setLocalAuthError(data.error || 'نام کاربری یا رمز عبور نادرست است.');
          return false;
        }

        applyLocalSession(data.token, data.user);
        return true;
      } catch {
        setLocalAuthError('ارتباط با سرور احراز هویت برقرار نشد.');
        return false;
      }
    },
    [applyLocalSession, refreshLocalAuthStatus]
  );

  const setupLocalAdmin = useCallback(
    async (username: string, password: string): Promise<boolean> => {
      setLocalAuthError(null);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          token?: string;
          user?: { uid: string; username: string; displayName: string; role: UserRole };
          error?: string;
        };

        if (!res.ok || !data.token || !data.user) {
          await refreshLocalAuthStatus();
          setLocalAuthError(data.error || 'تنظیم اولیه حساب مدیر انجام نشد.');
          return false;
        }

        setLocalAuthStatus({
          loaded: true,
          configured: true,
          needsSetup: false,
          source: 'claimed',
        });
        applyLocalSession(data.token, data.user);
        return true;
      } catch {
        setLocalAuthError('ارتباط با سرور احراز هویت برقرار نشد.');
        return false;
      }
    },
    [applyLocalSession, refreshLocalAuthStatus]
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setLocalAuthError(null);
    try {
      // Call signInWithPopup synchronously inside the user click gesture so browsers allow popup handoff
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        // Clear any prior in-memory local session when switching to Google
        if (localTokenRef.current) {
          void fetch('/api/auth/logout', {
            method: 'POST',
            headers: { Authorization: `Bearer ${localTokenRef.current}` },
          }).catch(() => undefined);
          setLocalToken(null);
          setLocalProfile(null);
        }
        setFirebaseUser(result.user);
        await loadProfileForUser(result.user);
        setAuthReady(true);
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code ?? '';
      // Fallback: sometimes auth completes right before the popup reports closed
      if (auth.currentUser) {
        setFirebaseUser(auth.currentUser);
        await loadProfileForUser(auth.currentUser);
        setAuthReady(true);
        return;
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(formatAuthError(err));
        return;
      }
      console.warn('Google Sign-In failed:', code || err);
      setAuthError(formatAuthError(err));
    }
  }, [loadProfileForUser]);

  const logout = useCallback(async () => {
    const token = localTokenRef.current;
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Best-effort server token revocation
      }
    }
    setLocalToken(null);
    setLocalProfile(null);
    setLocalAuthError(null);

    if (auth.currentUser) {
      await signOut(auth);
    }
    inFlightProfileRef.current = null;
    setFirebaseUser(null);
    setProfile(null);
    setFirestoreOffline(false);
    setAuthError(null);
    await refreshLocalAuthStatus();
  }, [refreshLocalAuthStatus]);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadProfileForUser(firebaseUser);
    }
  }, [firebaseUser, loadProfileForUser]);

  const authMode: AuthMode = firebaseUser ? 'firebase' : localToken && localProfile ? 'local' : null;
  const isAuthenticated = authMode !== null;
  const activeProfile = authMode === 'firebase' ? profile : authMode === 'local' ? localProfile : null;

  const role: UserRole = activeProfile?.role ?? 'viewer';
  const isAdmin = role === 'admin';
  const canEdit = role === 'admin' || role === 'editor';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile: activeProfile,
        authMode,
        isAuthenticated,
        authReady,
        authError,
        firestoreOffline,
        localAuthStatus,
        localAuthError,
        role,
        canEdit,
        isAdmin,
        signInWithGoogle,
        signInWithPassword,
        setupLocalAdmin,
        refreshLocalAuthStatus,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
