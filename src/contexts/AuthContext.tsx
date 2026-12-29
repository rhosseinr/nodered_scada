import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  ensureUserProfile,
  type UserRole,
  type WorkspaceUser,
} from '../services/firestoreService';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: WorkspaceUser | null;
  authReady: boolean;
  authError: string | null;
  role: UserRole;
  canEdit: boolean;
  isAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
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
  const [profile, setProfile] = useState<WorkspaceUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const inFlightProfileRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);

  const loadProfileForUser = useCallback(async (user: User | null) => {
    if (!user) {
      inFlightProfileRef.current = null;
      setProfile(null);
      setAuthError(null);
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
      setAuthError('ایمیل این حساب تأیید نشده است (email_verified=false)؛ دسترسی نوشتن محدود است.');
      return;
    }

    if (inFlightProfileRef.current?.uid === user.uid) {
      await inFlightProfileRef.current.promise;
      return;
    }

    const promise = (async () => {
      try {
        const wsUser = await ensureUserProfile(user);
        setProfile(wsUser);
        setAuthError(null);
      } catch (err) {
        console.error('Failed to initialize workspace profile:', err);
        setAuthError('ورود انجام شد، اما دریافت اطلاعات سطح دسترسی از دیتابیس با خطا مواجه شد.');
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

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      // Call signInWithPopup synchronously inside the user click gesture so browsers allow popup handoff
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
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
    await signOut(auth);
    inFlightProfileRef.current = null;
    setFirebaseUser(null);
    setProfile(null);
    setAuthError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadProfileForUser(firebaseUser);
    }
  }, [firebaseUser, loadProfileForUser]);

  const role: UserRole = profile?.role ?? 'viewer';
  const isAdmin = role === 'admin';
  const canEdit = role === 'admin' || role === 'editor';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        authError,
        role,
        canEdit,
        isAdmin,
        signInWithGoogle,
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
