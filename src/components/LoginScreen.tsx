import React, { useState } from 'react';
import { Eye, Lock, ShieldCheck, Wrench } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export const LoginScreen: React.FC = () => {
  const { signInWithGoogle, authError } = useAuth();
  const [signingIn, setSigningIn] = useState(false);

  async function handleLogin() {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  }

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
          <div className="p-8 sm:p-10 flex flex-col justify-center space-y-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                <Lock className="w-3.5 h-3.5 text-[#991B1B]" />
                <span>احراز هویت و کنترل دسترسی</span>
              </div>
              <h1
                className="text-2xl font-bold text-[#181B20] tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                ورود به محیط طراحی جریان‌ها
              </h1>
              <p className="text-sm text-[#4B5563] leading-relaxed">
                برای مشاهده، اجرا و مدیریت جریان‌های Node-RED با حساب گوگل خود وارد شوید. نقش هر کاربر پس از ورود بر اساس سطح دسترسی تعریف‌شده اعمال می‌شود.
              </p>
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
              disabled={signingIn}
              onClick={handleLogin}
              className="w-full px-5 py-3 bg-[#181B20] hover:bg-[#272B33] disabled:opacity-60 text-white text-sm font-medium rounded-md flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:cursor-wait"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
              <span>{signingIn ? 'در حال اتصال به گوگل...' : 'ورود با حساب گوگل'}</span>
            </button>

            <div className="text-[11px] text-[#6B7280] leading-relaxed border-t border-[#F1F3F5] pt-4">
              کاربران جدید به‌صورت پیش‌فرض با نقش <strong className="text-[#374151]">بیننده (Viewer)</strong> وارد می‌شوند. ارتقای سطح دسترسی به ویرایشگر یا مدیر تنها توسط مدیر سیستم انجام می‌شود.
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
