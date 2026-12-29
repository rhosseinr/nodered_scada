import React, { useMemo, useState } from 'react';
import { Braces, FlaskConical, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import type { StoredFlow } from '../services/firestoreService';
import { isDashboardWidgetNode, isSensorSourceNode } from '../types/nodered';

interface FlowsTableViewProps {
  flows: StoredFlow[];
  activeFlowId: string;
  dirtyFlowIds: Set<string>;
  flowsLoading: boolean;
  canEdit: boolean;
  canDeleteFlow: (flow: StoredFlow) => boolean;
  onOpenFlow: (flowId: string) => void;
  onTestFlow: (flowId: string) => void;
  onExportFlow: (flowId: string) => void;
  onImportJson: () => void;
  onCreateFlow: () => void;
  onResetSamples: () => void;
  onDeleteFlow: (flow: StoredFlow) => Promise<void>;
}

type FlowFilter = 'all' | 'dirty' | 'widgets';

function countWires(flow: StoredFlow): number {
  let total = 0;
  for (const node of flow.nodes) {
    for (const portTargets of node.wires ?? []) {
      total += portTargets.length;
    }
  }
  return total;
}

export const FlowsTableView: React.FC<FlowsTableViewProps> = ({
  flows,
  activeFlowId,
  dirtyFlowIds,
  flowsLoading,
  canEdit,
  canDeleteFlow,
  onOpenFlow,
  onTestFlow,
  onExportFlow,
  onImportJson,
  onCreateFlow,
  onResetSamples,
  onDeleteFlow,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FlowFilter>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const flowMetrics = useMemo(() => {
    const map = new Map<
      string,
      { nodeCount: number; sourceCount: number; wireCount: number; widgetCount: number }
    >();
    for (const flow of flows) {
      map.set(flow.id, {
        nodeCount: flow.nodes.length,
        sourceCount: flow.nodes.filter(isSensorSourceNode).length,
        wireCount: countWires(flow),
        widgetCount: flow.nodes.filter(isDashboardWidgetNode).length,
      });
    }
    return map;
  }, [flows]);

  const dirtyCount = useMemo(
    () => flows.filter((f) => dirtyFlowIds.has(f.id)).length,
    [flows, dirtyFlowIds]
  );

  const withWidgetsCount = useMemo(
    () => flows.filter((f) => (flowMetrics.get(f.id)?.widgetCount ?? 0) > 0).length,
    [flows, flowMetrics]
  );

  const filteredFlows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return flows.filter((flow) => {
      if (filter === 'dirty' && !dirtyFlowIds.has(flow.id)) return false;
      if (filter === 'widgets' && (flowMetrics.get(flow.id)?.widgetCount ?? 0) === 0) return false;
      if (!q) return true;
      return (
        flow.label.toLowerCase().includes(q) ||
        (flow.description || '').toLowerCase().includes(q) ||
        flow.id.toLowerCase().includes(q)
      );
    });
  }, [flows, filter, search, dirtyFlowIds, flowMetrics]);

  async function handleConfirmDelete(flow: StoredFlow) {
    setDeletingId(flow.id);
    try {
      await onDeleteFlow(flow);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#F4F5F7]">
      <div className="max-w-[1160px] mx-auto px-6 py-8 space-y-6">
        {/* Directory header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2E5EB] pb-5">
          <div>
            <h1
              className="text-2xl font-bold text-[#181B20] tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              بوم جریان‌ها
            </h1>
            <p className="text-sm text-[#4B5563] mt-1">
              لیست جریان‌های فضای کاری را ببینید، برای ویرایش روی بوم باز کنید یا جریان جدید بسازید.
            </p>
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2.5 self-start shrink-0">
              <button
                type="button"
                onClick={onResetSamples}
                className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D1D5DB] rounded-md text-[#374151] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                title="بازگردانی نمونه‌های پیش‌فرض"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>بازگردانی</span>
              </button>
              <button
                type="button"
                onClick={onImportJson}
                className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D1D5DB] rounded-md text-[#181B20] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
              >
                <Braces className="w-3.5 h-3.5" />
                <span>ورودی JSON</span>
              </button>
              <button
                type="button"
                onClick={onCreateFlow}
                className="px-4 py-2 text-xs font-semibold bg-[#991B1B] hover:bg-[#7F1D1D] text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>جریان جدید</span>
              </button>
            </div>
          )}
        </div>

        {/* Search & segmented filter bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-80 shrink-0">
            <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو در نام، توضیحات یا شناسه جریان..."
              className="w-full pr-9 pl-8 py-2 text-xs bg-white border border-[#E2E5EB] rounded-md text-[#181B20] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#991B1B]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="پاک کردن جستجو"
                className="p-0.5 text-[#9CA3AF] hover:text-[#181B20] absolute left-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#E9ECEF]/70 rounded-md self-start sm:self-auto shrink-0 overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: `همه (${flows.length})` },
                { id: 'widgets', label: `دارای ویجت (${withWidgetsCount})` },
                ...(dirtyCount > 0
                  ? [{ id: 'dirty' as const, label: `ذخیره‌نشده (${dirtyCount})` }]
                  : []),
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-3 py-1.5 text-xs rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filter === opt.id
                    ? 'bg-white text-[#181B20] font-semibold shadow-xs'
                    : 'text-[#6B7280] hover:text-[#181B20]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table states */}
        {flowsLoading && flows.length === 0 ? (
          <div className="bg-white border border-[#E2E5EB] rounded-lg overflow-hidden">
            <div className="divide-y divide-[#EEF0F3]">
              {[1, 2, 3, 4].map((row) => (
                <div key={row} className="px-4 py-3.5 flex items-center gap-6 animate-pulse">
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-44 bg-[#E5E7EB] rounded" />
                    <div className="h-3 w-72 bg-[#F3F4F6] rounded" />
                  </div>
                  <div className="h-3.5 w-10 bg-[#E5E7EB] rounded" />
                  <div className="h-3.5 w-10 bg-[#E5E7EB] rounded" />
                  <div className="h-3.5 w-16 bg-[#E5E7EB] rounded" />
                </div>
              ))}
            </div>
          </div>
        ) : flows.length === 0 ? (
          <div className="bg-white border border-[#E2E5EB] rounded-lg p-12 text-center space-y-3">
            <div className="text-sm font-semibold text-[#181B20]">
              هنوز هیچ جریانی تعریف نشده است
            </div>
            <p className="text-xs text-[#6B7280] max-w-md mx-auto">
              اولین بوم جریان خود را بسازید یا یک فایل JSON آماده را بارگذاری کنید.
            </p>
            {canEdit && (
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onCreateFlow}
                  className="px-4 py-2 text-xs font-semibold bg-[#991B1B] text-white rounded-md hover:bg-[#7F1D1D] cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>ساخت اولین جریان</span>
                </button>
              </div>
            )}
          </div>
        ) : filteredFlows.length === 0 ? (
          <div className="bg-white border border-[#E2E5EB] rounded-lg p-10 text-center space-y-2">
            <div className="text-sm font-semibold text-[#181B20]">
              جریانی مطابق با جستجو یا فیلتر پیدا نشد
            </div>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilter('all');
              }}
              className="text-xs font-medium text-[#991B1B] hover:underline cursor-pointer"
            >
              پاک کردن فیلترها
            </button>
          </div>
        ) : (
          <div className="bg-white border border-[#E2E5EB] rounded-lg overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAFAFB] border-b border-[#E2E5EB] text-[#6B7280]">
                  <th className="py-3 px-4 font-medium whitespace-nowrap">عنوان جریان</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-center">نودها</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-center">ورودی‌ها</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-center">اتصالات</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-center">ویجت‌ها</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">وضعیت</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap text-left">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0F3]">
                {filteredFlows.map((flow) => {
                  const metrics = flowMetrics.get(flow.id) ?? {
                    nodeCount: 0,
                    sourceCount: 0,
                    wireCount: 0,
                    widgetCount: 0,
                  };
                  const isDirty = dirtyFlowIds.has(flow.id);
                  const isActive = flow.id === activeFlowId;
                  const canDel = flows.length > 1 && canDeleteFlow(flow);
                  const isConfirming = confirmDeleteId === flow.id;
                  const isBusy = deletingId === flow.id;

                  return (
                    <tr key={flow.id} className="hover:bg-[#FAFAFB] transition-colors">
                      <td className="py-3 px-4 min-w-[240px]">
                        <button
                          type="button"
                          onClick={() => onOpenFlow(flow.id)}
                          className="font-semibold text-[#181B20] hover:text-[#991B1B] cursor-pointer text-right block focus-visible:outline-none focus-visible:underline"
                        >
                          {flow.label}
                          {isActive && (
                            <span className="text-[11px] font-normal text-[#6B7280] mr-2">
                              (آخرین انتخاب)
                            </span>
                          )}
                        </button>
                        {flow.description && (
                          <div className="text-[11px] text-[#6B7280] mt-0.5 truncate max-w-[380px]">
                            {flow.description}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#181B20] text-center whitespace-nowrap">
                        {metrics.nodeCount}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#4B5563] text-center whitespace-nowrap">
                        {metrics.sourceCount}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#4B5563] text-center whitespace-nowrap">
                        {metrics.wireCount}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#4B5563] text-center whitespace-nowrap">
                        {metrics.widgetCount}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isDirty ? (
                          <span className="text-[#991B1B] font-medium">تغییرات ذخیره‌نشده</span>
                        ) : flow.ownerId ? (
                          <span className="text-[#16A34A]">ذخیره‌شده</span>
                        ) : (
                          <span className="text-[#6B7280]">نمونه اولیه</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-left">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleConfirmDelete(flow)}
                              className="px-2.5 py-1 text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? '...' : 'تأیید حذف'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs text-[#4B5563] hover:bg-[#F3F4F6] rounded cursor-pointer"
                            >
                              انصراف
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenFlow(flow.id)}
                              className="px-2.5 py-1 text-xs font-medium text-[#181B20] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded cursor-pointer whitespace-nowrap"
                            >
                              باز کردن بوم
                            </button>
                            <button
                              type="button"
                              onClick={() => onTestFlow(flow.id)}
                              title="تست خودکار این جریان"
                              aria-label={`تست ${flow.label}`}
                              className="p-1.5 text-[#6B7280] hover:text-[#181B20] hover:bg-[#F3F4F6] rounded cursor-pointer"
                            >
                              <FlaskConical className="w-3.5 h-3.5" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => onExportFlow(flow.id)}
                                title="خروجی JSON"
                                aria-label={`خروجی JSON ${flow.label}`}
                                className="p-1.5 text-[#6B7280] hover:text-[#181B20] hover:bg-[#F3F4F6] rounded cursor-pointer"
                              >
                                <Braces className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDel && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(flow.id)}
                                title="حذف جریان"
                                aria-label={`حذف ${flow.label}`}
                                className="p-1.5 text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
