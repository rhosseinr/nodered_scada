import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, User, Wrench } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export const LoginScreen: React.FC = () => {
  const {
    signInWithGoogle,
    signInWithPassword,
    setupLocalAdmin,
    localAuthStatus,
    localAuthError,
    authError,
  } = useAuth();

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittingPassword, setSubmittingPassword] = useState(false);
  const [signingInGoogle, setSigningInGoogle] = useState(false);

  const isSetupMode = localAuthStatus.loaded && localAuthStatus.needsSetup;

  async function handleGoogleLogin() {
    setFormError(null);
    setSigningInGoogle(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningInGoogle(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const trimmedUser = username.trim();
    if (!trimmedUser) {
      setFormError('لطفاً نام کاربری را وارد کنید.');
      return;
    }
    if (!password) {
      setFormError('لطفاً رمز عبور را وارد کنید.');
      return;
    }
    if (isSetupMode && password !== confirmPassword) {
      setFormError('رمز عبور و تکرار آن یکسان نیستند.');
      return;
    }

    setSubmittingPassword(true);
    try {
      const ok = isSetupMode
        ? await setupLocalAdmin(trimmedUser, password)
        : await signInWithPassword(trimmedUser, password);
      if (ok) {
        setPassword('');
        setConfirmPassword('');
      }
    } finally {
      setSubmittingPassword(false);
    }
  }

  const displayedLocalError = formError || localAuthError;

  return (
    <div className="min-h-screen bg-[#F4F5F7] flex flex-col">
      <header className="h-14 bg-[#181B20] text-white px-6 flex items-center justify-between border-b border-[#2A2F38]">
        <span dir="ltr" className="text-base font-bold tracking-tight whitespace-nowrap shrink-0">
          Node-RED Studio
        </span>
        <span className="text-xs text-[#9CA3AF] whitespace-nowrap shrink-0">
          ورود به فضای کاری
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-[920px] grid grid-cols-1 lg:grid-cols-2 bg-white border border-[#E2E5EB] rounded-lg overflow-hidden items-stretch">
          {/* Sign-in panel */}
          <div className="p-8 sm:p-10 flex flex-col justify-center space-y-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                <Lock className="w-3.5 h-3.5 text-[#991B1B]" />
                <span>احراز هویت و کنترل دسترسی</span>
              </div>
              <h1
                className="text-2xl font-bold text-[#181B20] tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                {isSetupMode ? 'تنظیم اولیه حساب مدیر' : 'ورود به محیط طراحی جریان‌ها'}
              </h1>
              <p className="text-sm text-[#4B5563] leading-relaxed">
                {isSetupMode
                  ? 'برای فعال‌سازی ورود با نام کاربری و رمز عبور، اطلاعات حساب مدیر را یک بار تعریف کنید. این اطلاعات روی سرور هش و قفل می‌شود.'
                  : 'با نام کاربری و رمز عبور یا با حساب گوگل خود وارد شوید.'}
              </p>
            </div>

            {displayedLocalError && (
              <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] leading-relaxed">
                {displayedLocalError}
              </div>
            )}

            {localAuthStatus.source !== 'error' && (
              <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="login-username" className="block text-xs font-medium text-[#374151]">
                    نام کاربری
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#9CA3AF] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-username"
                      type="text"
                      dir="ltr"
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="admin"
                      disabled={submittingPassword}
                      className="w-full pr-9 pl-3 py-2.5 text-sm font-mono bg-white border border-[#D1D5DB] rounded-md text-[#181B20] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#991B1B] disabled:bg-[#F3F4F6] text-left"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="login-password" className="block text-xs font-medium text-[#374151]">
                    رمز عبور
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#9CA3AF] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      disabled={submittingPassword}
                      className="w-full pr-9 pl-10 py-2.5 text-sm font-mono bg-white border border-[#D1D5DB] rounded-md text-[#181B20] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#991B1B] disabled:bg-[#F3F4F6] text-left"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
                      className="p-1 text-[#6B7280] hover:text-[#181B20] absolute left-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isSetupMode && (
                  <div className="space-y-1.5">
                    <label htmlFor="login-confirm-password" className="block text-xs font-medium text-[#374151]">
                      تکرار رمز عبور
                    </label>
                    <input
                      id="login-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••"
                      disabled={submittingPassword}
                      className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-[#D1D5DB] rounded-md text-[#181B20] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#991B1B] disabled:bg-[#F3F4F6] text-left"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingPassword || !localAuthStatus.loaded}
                  className="w-full px-5 py-2.5 bg-[#991B1B] hover:bg-[#7F1D1D] disabled:opacity-60 text-white text-sm font-medium rounded-md transition-colors cursor-pointer disabled:cursor-wait"
                >
                  {submittingPassword
                    ? isSetupMode
                      ? 'در حال ثبت حساب مدیر...'
                      : 'در حال بررسی...'
                    : isSetupMode
                    ? 'ثبت حساب مدیر و ورود'
                    : 'ورود با نام کاربری و رمز عبور'}
                </button>
              </form>
            )}

            <div className="relative flex items-center py-1">
              <div className="flex-1 border-t border-[#E5E7EB]" />
              <span className="px-3 text-[11px] text-[#6B7280]">یا</span>
              <div className="flex-1 border-t border-[#E5E7EB]" />
            </div>

            {authError && (
              <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] leading-relaxed space-y-2">
                <div>{authError}</div>
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block font-semibold underline hover:text-[#7F1D1D]"
                >
                  باز کردن اپلیکیشن در تب جدید برای ورود بدون محدودیت iframe
                </a>
              </div>
            )}

            <button
              type="button"
              disabled={signingInGoogle}
              onClick={() => void handleGoogleLogin()}
              className="w-full px-5 py-2.5 bg-[#181B20] hover:bg-[#272B33] disabled:opacity-60 text-white text-sm font-medium rounded-md flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:cursor-wait"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
              <span>{signingInGoogle ? 'در حال اتصال به گوگل...' : 'ورود با حساب گوگل'}</span>
            </button>

            <div className="text-[11px] text-[#6B7280] leading-relaxed border-t border-[#F1F3F5] pt-3">
              {isSetupMode
                ? 'برای استفاده عمومی یا انتشار، پیشنهاد می‌شود متغیرهای ADMIN_USERNAME و ADMIN_PASSWORD را در تنظیمات Secrets مقداردهی کنید.'
                : 'برای همگام‌سازی ابری جریان‌ها و مدیریت کاربران در دیتابیس، با حساب گوگل وارد شوید.'}
            </div>
          </div>

          {/* Roles overview side */}
          <div className="bg-[#FAFAFB] border-t lg:border-t-0 lg:border-r border-[#E2E5EB] p-8 sm:p-10 flex flex-col justify-center space-y-6">
            <h2 className="text-sm font-semibold text-[#181B20]">سطوح دسترسی در فضای کاری</h2>

            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <span className="w-8 h-8 shrink-0 rounded-md bg-white border border-[#E2E5EB] flex items-center justify-center text-[#991B1B]">
                  <ShieldCheck className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-[#181B20]">مدیر (Admin)</div>
                  <p className="text-xs text-[#6B7280] mt-0.5 leading-relaxed">
                    دسترسی کامل به ویرایش و حذف تمام جریان‌ها، مدیریت کاربران و تعیین نقش‌های دسترسی.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <span className="w-8 h-8 shrink-0 rounded-md bg-white border border-[#E2E5EB] flex items-center justify-center text-[#1D4ED8]">
                  <Wrench className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-[#181B20]">ویرایشگر (Editor)</div>
                  <p className="text-xs text-[#6B7280] mt-0.5 leading-relaxed">
                    ساخت جریان جدید، افزودن و اتصال نودها، ویرایش کد جاوااسکریپت و دیپلوی روی دیتابیس.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <span className="w-8 h-8 shrink-0 rounded-md bg-white border border-[#E2E5EB] flex items-center justify-center text-[#4B5563]">
                  <Eye className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-[#181B20]">بیننده (Viewer)</div>
                  <p className="text-xs text-[#6B7280] mt-0.5 leading-relaxed">
                    مشاهده جریان‌ها، اجرای تست و بررسی داشبورد بدون امکان تغییر یا حذف داده‌ها.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
