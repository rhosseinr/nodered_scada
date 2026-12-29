import React from 'react';
import {
  BookOpen,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  PanelRightClose,
  PanelRightOpen,
  ShieldCheck,
  UploadCloud,
  Workflow,
  X,
} from 'lucide-react';

export type AppView = 'editor' | 'dashboard' | 'testing' | 'access' | 'guide';

interface AppSidebarProps {
  view: AppView;
  onSelectView: (view: AppView) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  canEdit: boolean;
  isDirty: boolean;
  deploying: boolean;
  onDeploy: () => void;
  userName: string;
  roleLabel: string;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'editor', label: 'بوم جریان', icon: Workflow },
  { id: 'dashboard', label: 'داشبوردها', icon: LayoutDashboard },
  { id: 'testing', label: 'تست جریان', icon: FlaskConical },
  { id: 'access', label: 'دسترسی', icon: ShieldCheck },
  { id: 'guide', label: 'راهنما', icon: BookOpen },
];

export const AppSidebar: React.FC<AppSidebarProps> = ({
  view,
  onSelectView,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  canEdit,
  isDirty,
  deploying,
  onDeploy,
  userName,
  roleLabel,
  onLogout,
}) => {
  function renderContent(isCompact: boolean, isMobileDrawer: boolean) {
    return (
      <>
        {/* Brand header */}
        <div
          className={`h-14 shrink-0 flex items-center border-b border-[#2A2F38] ${
            isCompact ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          {!isCompact && (
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                onSelectView('editor');
                if (isMobileDrawer) onCloseMobile();
              }}
              dir="ltr"
              className="text-sm font-bold tracking-tight whitespace-nowrap shrink-0 text-white hover:text-[#F3F4F6]"
            >
              Node-RED Studio
            </a>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="بستن منو"
              className="p-1.5 text-[#9CA3AF] hover:text-white hover:bg-[#262B34] rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={isCompact ? 'باز کردن سایدبار' : 'جمع کردن سایدبار'}
              aria-label={isCompact ? 'باز کردن سایدبار' : 'جمع کردن سایدبار'}
              className="p-1.5 text-[#9CA3AF] hover:text-white hover:bg-[#262B34] rounded-md cursor-pointer shrink-0"
            >
              {isCompact ? (
                <PanelRightOpen className="w-4 h-4" />
              ) : (
                <PanelRightClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Navigation links */}
        <nav
          aria-label="منوی اصلی"
          className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectView(item.id);
                  if (isMobileDrawer) onCloseMobile();
                }}
                title={isCompact ? item.label : undefined}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isCompact ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                } ${
                  active
                    ? 'bg-[#262B34] text-white'
                    : 'text-[#9CA3AF] hover:bg-[#222730] hover:text-white'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#EF4444]' : 'text-[#9CA3AF]'
                  }`}
                />
                {!isCompact && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Bottom action & user account */}
        <div className="shrink-0 border-t border-[#2A2F38] p-3 space-y-3">
          {canEdit && (
            <button
              type="button"
              disabled={deploying}
              onClick={onDeploy}
              title={
                isCompact
                  ? deploying
                    ? 'در حال ذخیره...'
                    : isDirty
                    ? 'دیپلوی تغییرات'
                    : 'دیپلوی'
                  : undefined
              }
              aria-label={isDirty ? 'دیپلوی تغییرات' : 'دیپلوی'}
              className={`w-full flex items-center justify-center gap-2 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                isCompact ? 'p-2.5' : 'px-3.5 py-2.5'
              } ${
                isDirty
                  ? 'bg-[#B91C1C] hover:bg-[#991B1B] text-white'
                  : 'bg-[#2D333D] hover:bg-[#3B4250] text-[#E5E7EB]'
              }`}
            >
              <UploadCloud className="w-4 h-4 shrink-0" />
              {!isCompact && (
                <span>
                  {deploying ? 'در حال ذخیره...' : isDirty ? 'دیپلوی تغییرات' : 'دیپلوی'}
                </span>
              )}
            </button>
          )}

          {isCompact ? (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={onLogout}
                title={`خروج (${userName})`}
                aria-label="خروج از حساب"
                className="p-2 text-[#9CA3AF] hover:text-white hover:bg-[#262B34] rounded-md cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2A2F38]">
              <div className="min-w-0">
                <div className="text-xs font-medium text-white truncate">{userName}</div>
                <div className="text-[11px] text-[#9CA3AF] truncate">{roleLabel}</div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="خروج از حساب"
                aria-label="خروج از حساب"
                className="p-1.5 text-[#9CA3AF] hover:text-white hover:bg-[#262B34] rounded-md cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#181B20] text-white border-l border-[#2A2F38] ${
          collapsed ? 'w-[64px]' : 'w-[228px]'
        }`}
      >
        {renderContent(collapsed, false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/45 lg:hidden"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            aria-label="منوی ناوبری"
            className="fixed inset-y-0 right-0 z-50 w-[256px] max-w-[82vw] bg-[#181B20] text-white border-l border-[#2A2F38] flex flex-col lg:hidden shadow-xl"
          >
            {renderContent(false, true)}
          </aside>
        </>
      )}
    </>
  );
};
