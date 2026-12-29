import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Search, X } from 'lucide-react';
import { DASHBOARD_CATEGORIES, DASHBOARD_LIMITS } from '../services/firestoreService';
import type { DashboardConfig, NRFlow, NRNode } from '../types/nodered';

export interface WidgetReference {
  flow: NRFlow;
  node: NRNode;
}

const WIDGET_TYPE_LABELS: Record<string, string> = {
  ui_gauge: 'عقربه (Gauge)',
  ui_chart: 'نمودار خطی',
  ui_env_chart: 'دما و رطوبت',
  ui_table: 'جدول زنده',
  ui_text: 'نمایش متن',
  ui_switch: 'کلید وضعیت',
};

interface DashboardManagerModalProps {
  mode: 'create' | 'edit';
  initial?: DashboardConfig | null;
  availableWidgets: WidgetReference[];
  saving?: boolean;
  onClose: () => void;
  onSave: (draft: {
    id: string;
    title: string;
    description: string;
    category: string;
    widgetIds: string[];
    isDefault: boolean;
  }) => Promise<void>;
}

export const DashboardManagerModal: React.FC<DashboardManagerModalProps> = ({
  mode,
  initial,
  availableWidgets,
  saving = false,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'عمومی');
  const [isDefault, setIsDefault] = useState(Boolean(initial?.isDefault));
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    (initial?.widgetIds ?? []).filter((id) => availableWidgets.some((w) => w.node.id === id))
  );
  const [widgetSearch, setWidgetSearch] = useState('');
  const [flowFilter, setFlowFilter] = useState<string>('all');
  const [formError, setFormError] = useState<string | null>(null);

  const flowOptions = useMemo(() => {
    const map = new Map<string, string>();
    availableWidgets.forEach(({ flow }) => {
      if (!map.has(flow.id)) map.set(flow.id, flow.label);
    });
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [availableWidgets]);

  const widgetById = useMemo(() => {
    const map = new Map<string, WidgetReference>();
    availableWidgets.forEach((w) => map.set(w.node.id, w));
    return map;
  }, [availableWidgets]);

  const filteredWidgets = useMemo(() => {
    const q = widgetSearch.trim().toLowerCase();
    return availableWidgets.filter(({ flow, node }) => {
      if (flowFilter !== 'all' && flow.id !== flowFilter) return false;
      if (!q) return true;
      const haystack = `${node.label ?? ''} ${node.name ?? ''} ${node.group ?? ''} ${node.type} ${flow.label}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [availableWidgets, widgetSearch, flowFilter]);

  function toggleWidget(nodeId: string) {
    setSelectedIds((prev) => {
      if (prev.includes(nodeId)) {
        return prev.filter((id) => id !== nodeId);
      }
      if (prev.length >= DASHBOARD_LIMITS.WIDGET_IDS_MAX) {
        setFormError(`حداکثر ${DASHBOARD_LIMITS.WIDGET_IDS_MAX} ویجت در هر داشبورد مجاز است.`);
        return prev;
      }
      setFormError(null);
      return [...prev, nodeId];
    });
  }

  function moveWidget(nodeId: string, dir: -1 | 1) {
    setSelectedIds((prev) => {
      const idx = prev.indexOf(nodeId);
      if (idx === -1) return prev;
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  }

  function selectAllFiltered() {
    setSelectedIds((prev) => {
      const next = [...prev];
      for (const { node } of filteredWidgets) {
        if (!next.includes(node.id) && next.length < DASHBOARD_LIMITS.WIDGET_IDS_MAX) {
          next.push(node.id);
        }
      }
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('لطفاً عنوان داشبورد را وارد کنید.');
      return;
    }
    if (cleanTitle.length > DASHBOARD_LIMITS.TITLE_MAX) {
      setFormError(`عنوان داشبورد نباید بیشتر از ${DASHBOARD_LIMITS.TITLE_MAX} کاراکتر باشد.`);
      return;
    }
    setFormError(null);

    const id =
      mode === 'edit' && initial
        ? initial.id
        : `dash-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 6)}`;

    await onSave({
      id,
      title: cleanTitle,
      description: description.trim().slice(0, DASHBOARD_LIMITS.DESCRIPTION_MAX),
      category: category.trim().slice(0, DASHBOARD_LIMITS.CATEGORY_MAX) || 'عمومی',
      widgetIds: selectedIds.slice(0, DASHBOARD_LIMITS.WIDGET_IDS_MAX),
      isDefault,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#181B20]/45 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dashboard-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-[720px] max-h-[90vh] bg-white border border-[#E2E5EB] rounded-lg shadow-xl flex flex-col overflow-hidden nr-fade-in"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E5EB] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="dashboard-modal-title" className="text-base font-bold text-[#181B20]">
              {mode === 'create' ? 'ساخت داشبورد جدید' : 'ویرایش و مدیریت داشبورد'}
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              اطلاعات اصلی را مشخص کنید و ویجت‌های مورد نظر را انتخاب و مرتب نمایید.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="بستن"
            className="p-1.5 text-[#6B7280] hover:text-[#181B20] hover:bg-[#F3F4F6] rounded-md cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {formError && (
            <div className="px-3 py-2 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
              {formError}
            </div>
          )}

          {/* Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="dash-title" className="block text-xs font-medium text-[#374151] mb-1">
                عنوان داشبورد
              </label>
              <input
                id="dash-title"
                type="text"
                maxLength={DASHBOARD_LIMITS.TITLE_MAX}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: پایش اتاق سرور"
                className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#181B20] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#991B1B]"
                autoFocus
              />
            </div>

            <div>
              <label htmlFor="dash-category" className="block text-xs font-medium text-[#374151] mb-1">
                دسته‌بندی
              </label>
              <input
                id="dash-category"
                type="text"
                list="dashboard-category-options"
                maxLength={DASHBOARD_LIMITS.CATEGORY_MAX}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="انتخاب یا تایپ دسته"
                className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#181B20] focus:outline-none focus:border-[#991B1B]"
              />
              <datalist id="dashboard-category-options">
                {DASHBOARD_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>

            <div className="flex items-end pb-1.5">
              <label className="flex items-center gap-2 text-xs text-[#374151] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="accent-[#991B1B] w-4 h-4"
                />
                <span>تنظیم به‌عنوان داشبورد پیش‌فرض</span>
              </label>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="dash-desc" className="block text-xs font-medium text-[#374151] mb-1">
                توضیحات کوتاه
              </label>
              <textarea
                id="dash-desc"
                rows={2}
                maxLength={DASHBOARD_LIMITS.DESCRIPTION_MAX}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="این داشبورد چه داده‌هایی را نمایش می‌دهد؟"
                className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#181B20] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#991B1B] resize-none"
              />
            </div>
          </div>

          {/* Selected widgets ordering */}
          {selectedIds.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-[#E2E5EB]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#181B20]">
                  ترتیب نمایش ویجت‌های انتخاب‌شده ({selectedIds.length})
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-[#6B7280] hover:text-[#991B1B] cursor-pointer"
                >
                  حذف همه
                </button>
              </div>
              <div className="divide-y divide-[#EEF0F3] border border-[#E2E5EB] rounded-md max-h-40 overflow-y-auto">
                {selectedIds.map((id, idx) => {
                  const ref = widgetById.get(id);
                  if (!ref) return null;
                  return (
                    <div
                      key={id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-white hover:bg-[#FAFAFB]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-[11px] text-[#9CA3AF] w-5 shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="font-medium text-[#181B20] truncate">
                          {ref.node.label || ref.node.name}
                        </span>
                        <span aria-hidden="true" className="text-[#D1D5DB]">
                          ·
                        </span>
                        <span className="text-[11px] text-[#6B7280] truncate">
                          {ref.flow.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveWidget(id, -1)}
                          disabled={idx === 0}
                          title="انتقال به بالا"
                          className="p-1 text-[#6B7280] hover:text-[#181B20] disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveWidget(id, 1)}
                          disabled={idx === selectedIds.length - 1}
                          title="انتقال به پایین"
                          className="p-1 text-[#6B7280] hover:text-[#181B20] disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleWidget(id)}
                          title="حذف از این داشبورد"
                          className="p-1 text-[#6B7280] hover:text-[#DC2626] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Available widgets picker */}
          <div className="space-y-2.5 pt-3 border-t border-[#E2E5EB]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#181B20]">
                انتخاب ویجت از جریان‌ها
              </span>
              {filteredWidgets.length > 0 && (
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="text-[11px] font-medium text-[#991B1B] hover:underline cursor-pointer"
                >
                  افزودن همه موارد نمایش‌داده‌شده
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={widgetSearch}
                  onChange={(e) => setWidgetSearch(e.target.value)}
                  placeholder="جستجو در نام ویجت یا گروه..."
                  className="w-full pr-8 pl-3 py-1.5 text-xs bg-[#F7F8FA] border border-[#E2E5EB] rounded-md text-[#181B20] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#991B1B]"
                />
              </div>
              <select
                value={flowFilter}
                onChange={(e) => setFlowFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E5EB] rounded-md text-[#181B20] focus:outline-none focus:border-[#991B1B]"
              >
                <option value="all">همه جریان‌ها</option>
                {flowOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {availableWidgets.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#6B7280] bg-[#FAFAFB] border border-dashed border-[#D1D5DB] rounded-md">
                هنوز هیچ نود نمایشگری در جریان‌های بوم ساخته نشده است.
              </div>
            ) : filteredWidgets.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#6B7280] bg-[#FAFAFB] border border-[#E2E5EB] rounded-md">
                ویجتی مطابق با جستجوی شما پیدا نشد.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pl-0.5">
                {filteredWidgets.map(({ flow, node }) => {
                  const selected = selectedIds.includes(node.id);
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => toggleWidget(node.id)}
                      className={`text-right px-3 py-2.5 rounded-md border transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                        selected
                          ? 'border-[#991B1B] bg-[#FEF2F2]/40'
                          : 'border-[#E2E5EB] bg-white hover:bg-[#FAFAFB]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#181B20] truncate">
                          {node.label || node.name}
                        </div>
                        <div className="text-[11px] text-[#6B7280] mt-0.5 truncate">
                          <span>{WIDGET_TYPE_LABELS[node.type] ?? node.type}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{flow.label}</span>
                        </div>
                      </div>
                      <span
                        className={`w-4 h-4 mt-0.5 rounded border flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#991B1B] border-[#991B1B] text-white'
                            : 'border-[#D1D5DB] bg-white'
                        }`}
                        aria-hidden="true"
                      >
                        {selected && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E2E5EB] bg-[#FAFAFB] flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-[#6B7280] font-mono tabular-nums">
            {selectedIds.length} ویجت انتخاب شده
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-[#374151] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F9FAFB] cursor-pointer disabled:opacity-50"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#991B1B] hover:bg-[#7F1D1D] rounded-md cursor-pointer disabled:opacity-60"
            >
              {saving ? 'در حال ذخیره...' : mode === 'create' ? 'ایجاد داشبورد' : 'ذخیره تغییرات'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
