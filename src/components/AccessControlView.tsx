import React, { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, Shield, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  listAllUsersForAdmin,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  updateUserRole,
  type UserRole,
  type WorkspaceUser,
} from '../services/firestoreService';

const PERMISSION_MATRIX: Array<{
  action: string;
  admin: boolean;
  editor: boolean;
  viewer: boolean;
}> = [
  { action: 'مشاهده جریان‌ها، راهنما و داشبورد', admin: true, editor: true, viewer: true },
  { action: 'اجرای تست جریان (Inject) و مشاهده دیباگ', admin: true, editor: true, viewer: true },
  { action: 'افزودن، ویرایش و اتصال نودها', admin: true, editor: true, viewer: false },
  { action: 'ساخت جریان جدید و دیپلوی در دیتابیس', admin: true, editor: true, viewer: false },
  { action: 'ورودی / خروجی JSON جریان‌ها', admin: true, editor: true, viewer: false },
  { action: 'ساخت، ویرایش و چینش ویجت‌های داشبورد', admin: true, editor: true, viewer: false },
  { action: 'حذف جریان‌ها و داشبوردهای ساخته‌شده توسط خود', admin: true, editor: true, viewer: false },
  { action: 'حذف جریان‌ها و داشبوردهای سایر کاربران', admin: true, editor: false, viewer: false },
  { action: 'مدیریت کاربران و تغییر سطح دسترسی', admin: true, editor: false, viewer: false },
];

export const AccessControlView: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const { profile, authMode, firestoreOffline, isAdmin, refreshProfile } = useAuth();
  const isFirebaseAdmin = isAdmin && authMode === 'firebase' && !firestoreOffline;
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingUid, setSavingUid] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    if (!isFirebaseAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const list = await listAllUsersForAdmin();
      setUsers(list);
    } catch {
      setError('دریافت فهرست کاربران با خطا مواجه شد.');
    } finally {
      setLoading(false);
    }
  }, [isFirebaseAdmin]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  async function handleRoleChange(target: WorkspaceUser, nextRole: UserRole) {
    if (target.role === nextRole) return;
    if (target.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && nextRole !== 'admin') {
      onNotify('امکان تغییر نقش مدیر اصلی سیستم وجود ندارد');
      return;
    }

    setSavingUid(target.uid);
    try {
      await updateUserRole(target.uid, nextRole);
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u))
      );
      if (target.uid === profile?.uid) {
        await refreshProfile();
      }
      onNotify(`سطح دسترسی ${target.displayName} به «${ROLE_LABELS[nextRole]}» تغییر کرد`);
    } catch {
      onNotify('ذخیره تغییر سطح دسترسی انجام نشد');
    } finally {
      setSavingUid(null);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#F4F5F7]">
      <div className="max-w-[1040px] mx-auto px-6 py-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E5EB] pb-5">
          <div>
            <h1 className="text-2xl font-bold text-[#181B20] tracking-tight">
              کاربران و سطح دسترسی
            </h1>
            <p className="text-sm text-[#4B5563] mt-1">
              نقش فعلی شما: <strong className="text-[#181B20]">{ROLE_LABELS[profile?.role ?? 'viewer']}</strong>
              <span aria-hidden="true"> · </span>
              <span>{ROLE_DESCRIPTIONS[profile?.role ?? 'viewer']}</span>
            </p>
          </div>
          {isFirebaseAdmin && (
            <button
              type="button"
              onClick={() => void fetchUsers()}
              disabled={loading}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D1D5DB] text-[#181B20] rounded-md hover:bg-[#F9FAFB] flex items-center gap-1.5 cursor-pointer self-start whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>به‌روزرسانی لیست</span>
            </button>
          )}
        </div>

        {/* Admin user directory */}
        {isFirebaseAdmin ? (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-[#181B20] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#991B1B]" />
              <span>مدیریت کاربران ثبت‌شده</span>
            </h2>

            {error && (
              <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            <div className="bg-white border border-[#E2E5EB] rounded-lg overflow-x-auto">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E5EB] bg-[#FAFAFB] text-[#6B7280]">
                    <th className="py-3 px-4 font-medium">نام کاربر</th>
                    <th className="py-3 px-4 font-medium">ایمیل</th>
                    <th className="py-3 px-4 font-medium">نقش فعلی</th>
                    <th className="py-3 px-4 font-medium">تغییر دسترسی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF0F3]">
                  {loading && users.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-[#6B7280]">
                        در حال دریافت لیست کاربران...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-[#6B7280]">
                        هنوز کاربری ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const isPrimaryAdmin =
                        u.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
                      return (
                        <tr key={u.uid} className="hover:bg-[#FAFAFB]">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              {u.photoURL ? (
                                <img
                                  src={u.photoURL}
                                  alt={u.displayName}
                                  referrerPolicy="no-referrer"
                                  className="w-7 h-7 rounded-full object-cover shrink-0 border border-[#E2E5EB]"
                                />
                              ) : (
                                <span className="w-7 h-7 rounded-full bg-[#F3F4F6] text-[#374151] text-[11px] font-semibold flex items-center justify-center shrink-0">
                                  {u.displayName.slice(0, 1)}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-[#181B20] truncate">
                                  {u.displayName}
                                  {u.uid === profile?.uid && (
                                    <span className="text-[11px] font-normal text-[#6B7280] mr-1.5">
                                      (شما)
                                    </span>
                                  )}
                                </div>
                                <div dir="ltr" className="text-[10px] font-mono text-[#9CA3AF] truncate text-right">
                                  {u.uid.slice(0, 14)}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td dir="ltr" className="py-3 px-4 font-mono text-[#4B5563] text-right">
                            {u.email || '—'}
                          </td>
                          <td className="py-3 px-4 text-[#181B20] font-medium whitespace-nowrap">
                            {ROLE_LABELS[u.role]}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={u.role}
                              disabled={isPrimaryAdmin || savingUid === u.uid}
                              onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                              className="px-2.5 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#181B20] disabled:bg-[#F3F4F6] disabled:text-[#9CA3AF] focus:outline-none focus:border-[#991B1B]"
                            >
                              <option value="admin">مدیر (Admin)</option>
                              <option value="editor">ویرایشگر (Editor)</option>
                              <option value="viewer">بیننده (Viewer)</option>
                            </select>
                            {isPrimaryAdmin && (
                              <span className="mr-2 text-[10px] text-[#6B7280]">مدیر اصلی</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : authMode === 'firebase' && firestoreOffline ? (
          <section className="bg-white border border-[#E2E5EB] rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-[#181B20] mb-1">
                دیتابیس ابری در حال حاضر در دسترس نیست
              </div>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                مدیریت لیست کاربران نیازمند اتصال به Firestore است. محیط کاری در حالت آفلاین فعال است و می‌توانید پس از بررسی اتصال دوباره تلاش کنید.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="px-3.5 py-2 text-xs font-medium bg-[#181B20] hover:bg-[#272B33] text-white rounded-md cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              تلاش مجدد برای اتصال
            </button>
          </section>
        ) : authMode === 'local' ? (
          <section className="bg-white border border-[#E2E5EB] rounded-lg p-6">
            <div className="text-sm font-semibold text-[#181B20] mb-1">
              ورود با حساب مدیر محلی ({profile?.displayName || 'admin'})
            </div>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              شما با دسترسی کامل مدیر در نشست فعلی وارد شده‌اید. برای مشاهده و تغییر نقش کاربران ثبت‌شده در دیتابیس ابری، از طریق حساب گوگل وارد شوید.
            </p>
          </section>
        ) : (
          <section className="bg-white border border-[#E2E5EB] rounded-lg p-6">
            <div className="text-sm font-semibold text-[#181B20] mb-1">
              مدیریت کاربران مخصوص مدیران است
            </div>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              حساب شما در حال حاضر با نقش «{ROLE_LABELS[profile?.role ?? 'viewer']}» فعال است. برای دریافت دسترسی ویرایشگر یا مدیر، با مدیر سیستم تماس بگیرید.
            </p>
          </section>
        )}

        {/* Permissions matrix */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-[#181B20]">ماتریس مجوزها</h2>
          <div className="bg-white border border-[#E2E5EB] rounded-lg overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E5EB] bg-[#FAFAFB] text-[#6B7280]">
                  <th className="py-3 px-4 font-medium">عملیات</th>
                  <th className="py-3 px-4 font-medium text-center">مدیر</th>
                  <th className="py-3 px-4 font-medium text-center">ویرایشگر</th>
                  <th className="py-3 px-4 font-medium text-center">بیننده</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0F3]">
                {PERMISSION_MATRIX.map((row) => (
                  <tr key={row.action} className="hover:bg-[#FAFAFB]">
                    <td className="py-2.5 px-4 text-[#181B20]">{row.action}</td>
                    {([row.admin, row.editor, row.viewer] as const).map((allowed, idx) => (
                      <td key={idx} className="py-2.5 px-4 text-center">
                        {allowed ? (
                          <Check className="w-4 h-4 text-[#15803D] inline-block" aria-label="مجاز" />
                        ) : (
                          <X className="w-4 h-4 text-[#9CA3AF] inline-block" aria-label="غیرمجاز" />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
