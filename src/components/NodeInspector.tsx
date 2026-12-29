import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Download,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { NODE_CATALOG } from '../data/nodeCatalog';
import {
  isSensorSourceNode,
  type ChangeRule,
  type DebugEntry,
  type NoiseDistribution,
  type NRNode,
  type NodeRuntimeStats,
  type PayloadType,
  type SensorErrorMode,
  type SwitchRule,
} from '../types/nodered';
import { FunctionEditor } from './FunctionEditor';

interface NodeInspectorProps {
  selectedNode: NRNode | null;
  nodeStats?: NodeRuntimeStats | null;
  activeTab: 'debug' | 'props';
  debugEntries: DebugEntry[];
  readOnly?: boolean;
  onChangeTab: (tab: 'debug' | 'props') => void;
  onUpdateNode: (nodeId: string, patch: Partial<NRNode>) => void;
  onDeleteNode: (nodeId: string) => void;
  onTriggerNode: (nodeId: string) => void;
  onClearDebug: () => void;
  onResetNodeStats?: (nodeId: string) => void;
}

const SWITCH_OPS: Array<{ value: SwitchRule['t']; label: string }> = [
  { value: 'eq', label: '==' },
  { value: 'neq', label: '!=' },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '>=' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '<=' },
  { value: 'cont', label: 'شامل' },
  { value: 'else', label: 'در غیر این صورت' },
];

export const NodeInspector: React.FC<NodeInspectorProps> = ({
  selectedNode,
  nodeStats = null,
  activeTab,
  debugEntries,
  readOnly = false,
  onChangeTab,
  onUpdateNode,
  onDeleteNode,
  onTriggerNode,
  onClearDebug,
  onResetNodeStats,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [filterNodeOnly, setFilterNodeOnly] = useState(false);

  const visibleEntries =
    filterNodeOnly && selectedNode
      ? debugEntries.filter((e) => e.nodeId === selectedNode.id)
      : debugEntries;

  function safeFormatValue(data: unknown): string {
    if (typeof data === 'string') return data;
    try {
      return JSON.stringify(data, null, 2);
    } catch {
      return String(data);
    }
  }

  function copyJson(id: string, data: unknown) {
    const text = safeFormatValue(data);
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1200);
  }

  function downloadDebugLog() {
    if (visibleEntries.length === 0) return;

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(
      now.getHours()
    )}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;

    const isFiltered = Boolean(filterNodeOnly && selectedNode);
    const headerLines = [
      'Node-RED Studio - گزارش پیام‌های دیباگ',
      `زمان خروجی: ${now.toLocaleString('fa-IR')}`,
      `تعداد پیام‌ها: ${visibleEntries.length}`,
      isFiltered && selectedNode
        ? `فیلتر نود: ${selectedNode.name || NODE_CATALOG[selectedNode.type].labelFa} (${selectedNode.id})`
        : 'فیلتر نود: همه نودها',
      '='.repeat(60),
      '',
    ];

    const bodyLines = visibleEntries.map((entry) => {
      const levelLabel = entry.level.toUpperCase();
      const displayData = entry.property === 'full' ? entry.msg : entry.msg.payload;
      const lines = [
        `[${entry.timestamp}] [${levelLabel}] ${entry.nodeName} (${entry.nodeType} | id: ${entry.nodeId})`,
      ];
      if (entry.topic) {
        lines.push(`topic: ${entry.topic}`);
      }
      if (entry.errorText) {
        lines.push(`error: ${entry.errorText}`);
      } else {
        lines.push(safeFormatValue(displayData));
      }
      lines.push('-'.repeat(60));
      return lines.join('\n');
    });

    const content = `\uFEFF${headerLines.join('\n')}${bodyLines.join('\n')}\n`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const safeNodeSuffix =
      isFiltered && selectedNode
        ? `-${selectedNode.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32)}`
        : '';
    const link = document.createElement('a');
    link.href = url;
    link.download = `nodered-debug${safeNodeSuffix}-${stamp}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 1400);
  }

  function addSwitchRule(node: NRNode) {
    const nextRules: SwitchRule[] = [
      ...(node.rules ?? []),
      { id: `r-${Date.now()}`, t: 'eq', v: '', vt: 'str' },
    ];
    const nextWires = [...(node.wires ?? [])];
    while (nextWires.length < nextRules.length) nextWires.push([]);
    onUpdateNode(node.id, { rules: nextRules, wires: nextWires });
  }

  function updateSwitchRule(node: NRNode, idx: number, patch: Partial<SwitchRule>) {
    const nextRules = (node.rules ?? []).map((r, i) => (i === idx ? { ...r, ...patch } : r));
    onUpdateNode(node.id, { rules: nextRules });
  }

  function removeSwitchRule(node: NRNode, idx: number) {
    if ((node.rules?.length ?? 0) <= 1) return;
    const nextRules = (node.rules ?? []).filter((_, i) => i !== idx);
    const nextWires = (node.wires ?? []).filter((_, i) => i !== idx);
    onUpdateNode(node.id, { rules: nextRules, wires: nextWires });
  }

  function addChangeRule(node: NRNode) {
    const nextRules: ChangeRule[] = [
      ...(node.changeRules ?? []),
      { id: `c-${Date.now()}`, t: 'set', p: 'payload', to: '', tot: 'str' },
    ];
    onUpdateNode(node.id, { changeRules: nextRules });
  }

  function updateChangeRule(node: NRNode, idx: number, patch: Partial<ChangeRule>) {
    const nextRules = (node.changeRules ?? []).map((r, i) => (i === idx ? { ...r, ...patch } : r));
    onUpdateNode(node.id, { changeRules: nextRules });
  }

  function removeChangeRule(node: NRNode, idx: number) {
    const nextRules = (node.changeRules ?? []).filter((_, i) => i !== idx);
    onUpdateNode(node.id, { changeRules: nextRules });
  }

  return (
    <aside className="w-full lg:w-[348px] shrink-0 bg-white border-r border-[#E2E5EB] flex flex-col min-h-0">
      {/* Segmented header tabs */}
      <div className="flex items-center border-b border-[#E2E5EB] bg-[#FAFAFB] px-2 pt-2 gap-1">
        <button
          type="button"
          onClick={() => onChangeTab('debug')}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'debug'
              ? 'border-[#991B1B] text-[#991B1B] bg-white'
              : 'border-transparent text-[#6B7280] hover:text-[#181B20]'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>دیباگ</span>
          {debugEntries.length > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-[#6B7280]">
              ({debugEntries.length})
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('props')}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-t-md border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'props'
              ? 'border-[#991B1B] text-[#991B1B] bg-white'
              : 'border-transparent text-[#6B7280] hover:text-[#181B20]'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>تنظیمات نود</span>
        </button>
      </div>

      {/* Debug tab */}
      {activeTab === 'debug' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 py-2 border-b border-[#E2E5EB] flex items-center justify-between gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-[#4B5563] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={filterNodeOnly}
                onChange={(e) => setFilterNodeOnly(e.target.checked)}
                disabled={!selectedNode}
                className="accent-[#991B1B]"
              />
              <span>فقط نود انتخاب‌شده</span>
            </label>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={downloadDebugLog}
                disabled={visibleEntries.length === 0}
                title="دانلود پیام‌های دیباگ به‌صورت فایل متنی (.txt)"
                className="text-xs text-[#6B7280] hover:text-[#181B20] disabled:opacity-40 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                {downloaded ? (
                  <Check className="w-3.5 h-3.5 text-[#15803D]" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{downloaded ? 'ذخیره شد' : 'دانلود'}</span>
              </button>

              <button
                type="button"
                onClick={onClearDebug}
                disabled={debugEntries.length === 0}
                className="text-xs text-[#6B7280] hover:text-[#991B1B] disabled:opacity-40 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>پاک کردن</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#EEF0F3]">
            {visibleEntries.length === 0 ? (
              <div className="p-6 text-center">
                <div className="text-xs font-medium text-[#374151] mb-1">
                  هنوز پیامی ثبت نشده است
                </div>
                <div className="text-[11px] leading-relaxed text-[#6B7280]">
                  روی دکمه ارسال کنار نودهای ورودی روی بوم کلیک کنید تا خروجی لحظه‌ای این‌جا نمایش داده شود.
                </div>
              </div>
            ) : (
              visibleEntries.map((entry) => {
                const displayData = entry.property === 'full' ? entry.msg : entry.msg.payload;
                return (
                  <div
                    key={entry.id}
                    className={`p-3 nr-fade-in ${
                      entry.level === 'error'
                        ? 'bg-[#FEF2F2]/60'
                        : entry.level === 'warn'
                        ? 'bg-[#FFFBEB]/60'
                        : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280] mb-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {entry.level === 'error' && (
                          <XCircle className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                        )}
                        {entry.level === 'warn' && (
                          <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                        )}
                        <span className="font-semibold text-[#181B20] truncate">
                          {entry.nodeName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums shrink-0">{entry.timestamp}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyJson(entry.id, entry.errorText ?? displayData)}
                        className="text-[#6B7280] hover:text-[#181B20] p-1 rounded cursor-pointer shrink-0"
                        title="کپی JSON"
                      >
                        {copiedId === entry.id ? (
                          <Check className="w-3.5 h-3.5 text-[#15803D]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {entry.topic && (
                      <div className="text-[10px] font-mono text-[#6B7280] mb-1.5 truncate" dir="ltr">
                        topic: {entry.topic}
                      </div>
                    )}

                    {entry.errorText ? (
                      <div className="text-xs text-[#991B1B] font-medium leading-relaxed">
                        {entry.errorText}
                      </div>
                    ) : (
                      <pre
                        dir="ltr"
                        className="text-[11px] font-mono leading-relaxed text-[#1E293B] bg-[#F7F8FA] border border-[#E5E7EB] rounded-md p-2 overflow-x-auto max-h-48 whitespace-pre-wrap break-all"
                      >
                        {typeof displayData === 'string'
                          ? displayData
                          : JSON.stringify(displayData, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Node Properties tab */}
      {activeTab === 'props' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {!selectedNode ? (
            <div className="py-10 text-center">
              <div className="text-xs font-medium text-[#374151] mb-1">
                هیچ نودی انتخاب نشده است
              </div>
              <div className="text-[11px] text-[#6B7280] leading-relaxed">
                روی هر نود در بوم جریان کلیک کنید تا نام، کد جاوااسکریپت، شرط‌ها یا داده ورودی آن را ویرایش کنید.
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E5EB]">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#181B20] truncate">
                    {NODE_CATALOG[selectedNode.type].labelFa}
                  </div>
                  <div dir="ltr" className="text-[10px] font-mono text-[#6B7280] text-right">
                    {NODE_CATALOG[selectedNode.type].label} · id: {selectedNode.id}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isSensorSourceNode(selectedNode) && (
                    <button
                      type="button"
                      onClick={() => onTriggerNode(selectedNode.id)}
                      className="px-2.5 py-1.5 text-[11px] font-medium bg-[#991B1B] text-white rounded-md hover:bg-[#7F1D1D] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3 h-3" />
                      <span>اجرا</span>
                    </button>
                  )}
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => onDeleteNode(selectedNode.id)}
                      title="حذف نود"
                      className="p-1.5 text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Runtime stats */}
              <div className="bg-[#FAFAFB] border border-[#E2E5EB] rounded-md p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#374151]">
                    آمار اجرای نود
                  </span>
                  {onResetNodeStats && (nodeStats?.runCount ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => onResetNodeStats(selectedNode.id)}
                      title="بازنشانی آمار این نود"
                      className="text-[10px] text-[#6B7280] hover:text-[#991B1B] flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>صفر کردن</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-white border border-[#E2E5EB] rounded px-2.5 py-2">
                    <div className="flex items-center gap-1 text-[10px] text-[#6B7280] mb-0.5">
                      <Activity className="w-3 h-3 text-[#991B1B]" />
                      <span>تعداد اجرا</span>
                    </div>
                    <div className="text-xs font-semibold font-mono tabular-nums text-[#181B20]">
                      {(nodeStats?.runCount ?? 0).toLocaleString('fa-IR')}
                      <span className="text-[10px] font-normal text-[#6B7280] mr-1">بار</span>
                    </div>
                  </div>

                  <div className="bg-white border border-[#E2E5EB] rounded px-2.5 py-2">
                    <div className="flex items-center gap-1 text-[10px] text-[#6B7280] mb-0.5">
                      <Clock className="w-3 h-3 text-[#1D4ED8]" />
                      <span>آخرین به‌روزرسانی</span>
                    </div>
                    <div
                      dir={nodeStats?.lastUpdatedAt ? 'ltr' : 'rtl'}
                      title={
                        nodeStats?.lastUpdatedAt
                          ? new Date(nodeStats.lastUpdatedAt).toLocaleString('fa-IR')
                          : undefined
                      }
                      className="text-xs font-semibold font-mono tabular-nums text-[#181B20] truncate text-right"
                    >
                      {nodeStats?.lastUpdatedAt
                        ? new Date(nodeStats.lastUpdatedAt).toLocaleTimeString('fa-IR', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {readOnly && (
                <div className="p-2.5 text-[11px] bg-[#FAFAFB] border border-[#E2E5EB] rounded-md text-[#6B7280] leading-relaxed">
                  نقش شما «بیننده» است. تنظیمات نود فقط برای مشاهده نمایش داده می‌شوند.
                </div>
              )}

              <fieldset disabled={readOnly} className="space-y-4 disabled:opacity-80">

              {/* Name */}
              <div>
                <label className="block text-[11px] font-medium text-[#374151] mb-1">
                  نام نمایشی نود
                </label>
                <input
                  type="text"
                  value={selectedNode.name}
                  onChange={(e) => onUpdateNode(selectedNode.id, { name: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                />
              </div>

              {/* Inject fields */}
              {selectedNode.type === 'inject' && (
                <>
                  <div>
                    <label className="block text-[11px] font-medium text-[#374151] mb-1">
                      موضوع پیام (msg.topic)
                    </label>
                    <input
                      dir="ltr"
                      type="text"
                      value={selectedNode.topic ?? ''}
                      onChange={(e) => onUpdateNode(selectedNode.id, { topic: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#374151] mb-1">
                      نوع داده (payloadType)
                    </label>
                    <select
                      value={selectedNode.payloadType ?? 'json'}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, { payloadType: e.target.value as PayloadType })
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    >
                      <option value="json">JSON</option>
                      <option value="str">متن (String)</option>
                      <option value="num">عدد (Number)</option>
                      <option value="bool">منطقی (Boolean)</option>
                      <option value="date">زمان فعلی (Timestamp)</option>
                    </select>
                  </div>

                  {selectedNode.payloadType !== 'date' && (
                    <div>
                      <label className="block text-[11px] font-medium text-[#374151] mb-1">
                        مقدار msg.payload
                      </label>
                      <textarea
                        dir="ltr"
                        rows={6}
                        value={selectedNode.payload ?? ''}
                        onChange={(e) => onUpdateNode(selectedNode.id, { payload: e.target.value })}
                        className="w-full px-2.5 py-2 text-xs font-mono bg-[#F9FAFB] border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B] resize-y"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-[#374151] mb-1">
                      ارسال خودکار دوره‌ای (ثانیه — ۰ یعنی دستی)
                    </label>
                    <input
                      dir="ltr"
                      type="number"
                      min={0}
                      max={60}
                      value={selectedNode.repeatSec ?? 0}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          repeatSec: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>
                </>
              )}

              {/* MQTT In & IoT Sensor Simulator */}
              {(selectedNode.type === 'mqtt_in' || selectedNode.type === 'sensor_sim') && (
                <>
                  <div>
                    <label className="block text-[11px] font-medium text-[#374151] mb-1">
                      آدرس Broker
                    </label>
                    <input
                      dir="ltr"
                      type="text"
                      value={selectedNode.broker ?? ''}
                      onChange={(e) => onUpdateNode(selectedNode.id, { broker: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#374151] mb-1">
                      Topic مشترک‌شده
                    </label>
                    <input
                      dir="ltr"
                      type="text"
                      value={selectedNode.mqttTopic ?? ''}
                      onChange={(e) => onUpdateNode(selectedNode.id, { mqttTopic: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#374151] mb-1">
                      نمونه داده پایه سنسور (JSON)
                    </label>
                    <textarea
                      dir="ltr"
                      rows={5}
                      value={selectedNode.payload ?? ''}
                      onChange={(e) => onUpdateNode(selectedNode.id, { payload: e.target.value })}
                      className="w-full px-2.5 py-2 text-xs font-mono bg-[#F9FAFB] border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#374151] mb-1">
                      ارسال خودکار دوره‌ای (ثانیه — ۰ یعنی دستی)
                    </label>
                    <input
                      dir="ltr"
                      type="number"
                      min={0}
                      max={60}
                      value={selectedNode.repeatSec ?? 0}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          repeatSec: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>
                </>
              )}

              {/* Sensor Noise & Random Error Simulation Parameters */}
              {isSensorSourceNode(selectedNode) && (
                <div className="pt-3.5 border-t border-[#E2E5EB] space-y-3.5">
                  <div>
                    <div className="text-xs font-semibold text-[#181B20]">
                      شبیه‌سازی نویز و خطای تصادفی
                    </div>
                    <p className="text-[11px] text-[#6B7280] mt-0.5 leading-relaxed">
                      برای آزمودن تاب‌آوری جریان، نوسان عددی و خطای تصادفی حسگر را روی هر ارسال اعمال کنید.
                    </p>
                  </div>

                  {/* Noise toggle */}
                  <div className="space-y-2.5 bg-[#FAFAFB] border border-[#E2E5EB] rounded-md p-3">
                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="text-[11px] font-semibold text-[#374151]">
                        اعمال نویز روی مقادیر عددی
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.noiseEnabled)}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            noiseEnabled: e.target.checked,
                            noiseStdDev: selectedNode.noiseStdDev ?? 0.8,
                            noiseDistribution: selectedNode.noiseDistribution ?? 'gaussian',
                          })
                        }
                        className="accent-[#991B1B] w-4 h-4"
                      />
                    </label>

                    {selectedNode.noiseEnabled && (
                      <div className="space-y-2.5 pt-1">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-[#6B7280] mb-1">
                              دامنه نویز (±)
                            </label>
                            <input
                              dir="ltr"
                              type="number"
                              min={0}
                              max={100}
                              step={0.1}
                              value={selectedNode.noiseStdDev ?? 0.8}
                              onChange={(e) =>
                                onUpdateNode(selectedNode.id, {
                                  noiseStdDev: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                                })
                              }
                              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-[#6B7280] mb-1">
                              توزیع نویز
                            </label>
                            <select
                              value={selectedNode.noiseDistribution ?? 'gaussian'}
                              onChange={(e) =>
                                onUpdateNode(selectedNode.id, {
                                  noiseDistribution: e.target.value as NoiseDistribution,
                                })
                              }
                              className="w-full px-2 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                            >
                              <option value="gaussian">گوسی (طبیعی)</option>
                              <option value="uniform">یکنواخت (Uniform)</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] text-[#6B7280] mb-1">
                            فیلدهای هدف (با کاما — خالی یعنی همه اعداد)
                          </label>
                          <input
                            dir="ltr"
                            type="text"
                            value={selectedNode.noiseFields ?? ''}
                            onChange={(e) =>
                              onUpdateNode(selectedNode.id, { noiseFields: e.target.value })
                            }
                            placeholder="temp, humidity"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Random Error controls */}
                  <div className="space-y-2.5 bg-[#FAFAFB] border border-[#E2E5EB] rounded-md p-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="sensor-error-rate" className="font-semibold text-[#374151]">
                        احتمال خطای تصادفی
                      </label>
                      <span dir="ltr" className="font-mono tabular-nums font-semibold text-[#991B1B]">
                        {selectedNode.errorRatePct ?? 0}%
                      </span>
                    </div>

                    <input
                      id="sensor-error-rate"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={selectedNode.errorRatePct ?? 0}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          errorRatePct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full accent-[#991B1B] cursor-pointer"
                    />

                    {(selectedNode.errorRatePct ?? 0) > 0 && (
                      <div>
                        <label className="block text-[10px] text-[#6B7280] mb-1">
                          نوع خطای شبیه‌سازی‌شده
                        </label>
                        <select
                          value={selectedNode.errorMode ?? 'drop'}
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, {
                              errorMode: e.target.value as SensorErrorMode,
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                        >
                          <option value="drop">قطع بسته (Packet Drop — بدون ارسال)</option>
                          <option value="spike">جهش ناگهانی (Outlier Spike)</option>
                          <option value="null">خوانش خالی (null)</option>
                          <option value="corrupt">داده مخدوش (ERR_CHECKSUM_FAIL)</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Function & Custom Function JS editor */}
              {(selectedNode.type === 'function' || selectedNode.type === 'custom_function') && (
                <FunctionEditor
                  key={selectedNode.id}
                  node={selectedNode}
                  readOnly={readOnly}
                  onUpdateNode={onUpdateNode}
                />
              )}

              {/* Switch rules */}
              {selectedNode.type === 'switch' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#374151] mb-1">
                      فیلد مورد بررسی روی msg
                    </label>
                    <input
                      dir="ltr"
                      type="text"
                      value={selectedNode.property ?? 'payload'}
                      onChange={(e) => onUpdateNode(selectedNode.id, { property: e.target.value })}
                      placeholder="payload.temp"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[#374151]">شرط‌ها (هر ردیف = یک پورت خروجی)</span>
                      <button
                        type="button"
                        onClick={() => addSwitchRule(selectedNode)}
                        className="text-[11px] font-medium text-[#991B1B] hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>افزودن</span>
                      </button>
                    </div>
                    {(selectedNode.rules ?? []).map((rule, idx) => (
                      <div key={rule.id} className="flex items-center gap-1.5 bg-[#F7F8FA] p-1.5 rounded-md border border-[#E2E5EB]">
                        <span className="text-[10px] font-mono text-[#6B7280] w-4 text-center shrink-0">
                          {idx + 1}
                        </span>
                        <select
                          value={rule.t}
                          onChange={(e) =>
                            updateSwitchRule(selectedNode, idx, {
                              t: e.target.value as SwitchRule['t'],
                            })
                          }
                          className="text-[11px] bg-white border border-[#D1D5DB] rounded px-1.5 py-1 focus:outline-none"
                        >
                          {SWITCH_OPS.map((op) => (
                            <option key={op.value} value={op.value}>
                              {op.label}
                            </option>
                          ))}
                        </select>
                        {rule.t !== 'else' && (
                          <input
                            dir="ltr"
                            type="text"
                            value={rule.v}
                            onChange={(e) =>
                              updateSwitchRule(selectedNode, idx, {
                                v: e.target.value,
                                vt: e.target.value !== '' && !Number.isNaN(Number(e.target.value)) ? 'num' : 'str',
                              })
                            }
                            placeholder="مقدار"
                            className="flex-1 min-w-0 text-[11px] font-mono bg-white border border-[#D1D5DB] rounded px-1.5 py-1 focus:outline-none"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => removeSwitchRule(selectedNode, idx)}
                          disabled={(selectedNode.rules?.length ?? 0) <= 1}
                          className="p-1 text-[#9CA3AF] hover:text-[#DC2626] disabled:opacity-30 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Change rules */}
              {selectedNode.type === 'change' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#374151]">قوانین تغییر پیام</span>
                    <button
                      type="button"
                      onClick={() => addChangeRule(selectedNode)}
                      className="text-[11px] font-medium text-[#991B1B] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>افزودن</span>
                    </button>
                  </div>
                  {(selectedNode.changeRules ?? []).map((rule, idx) => (
                    <div key={rule.id} className="space-y-1.5 p-2 bg-[#F7F8FA] rounded-md border border-[#E2E5EB]">
                      <div className="flex items-center gap-1.5">
                        <select
                          value={rule.t}
                          onChange={(e) =>
                            updateChangeRule(selectedNode, idx, { t: e.target.value as 'set' | 'delete' })
                          }
                          className="text-[11px] bg-white border border-[#D1D5DB] rounded px-1.5 py-1"
                        >
                          <option value="set">تنظیم (Set)</option>
                          <option value="delete">حذف (Delete)</option>
                        </select>
                        <input
                          dir="ltr"
                          type="text"
                          value={rule.p}
                          onChange={(e) => updateChangeRule(selectedNode, idx, { p: e.target.value })}
                          placeholder="payload یا topic"
                          className="flex-1 min-w-0 text-[11px] font-mono bg-white border border-[#D1D5DB] rounded px-1.5 py-1"
                        />
                        <button
                          type="button"
                          onClick={() => removeChangeRule(selectedNode, idx)}
                          className="p-1 text-[#9CA3AF] hover:text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      {rule.t === 'set' && (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={rule.tot}
                            onChange={(e) =>
                              updateChangeRule(selectedNode, idx, {
                                tot: e.target.value as ChangeRule['tot'],
                              })
                            }
                            className="text-[11px] bg-white border border-[#D1D5DB] rounded px-1.5 py-1"
                          >
                            <option value="str">String</option>
                            <option value="num">Number</option>
                            <option value="bool">Boolean</option>
                            <option value="json">JSON</option>
                          </select>
                          <input
                            dir="ltr"
                            type="text"
                            value={rule.to}
                            onChange={(e) => updateChangeRule(selectedNode, idx, { to: e.target.value })}
                            placeholder="مقدار جدید"
                            className="flex-1 min-w-0 text-[11px] font-mono bg-white border border-[#D1D5DB] rounded px-1.5 py-1"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Template */}
              {selectedNode.type === 'template' && (
                <div>
                  <label className="block text-[11px] font-medium text-[#374151] mb-1">
                    قالب خروجی (Mustache)
                  </label>
                  <textarea
                    rows={5}
                    value={selectedNode.template ?? ''}
                    onChange={(e) => onUpdateNode(selectedNode.id, { template: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs bg-[#F9FAFB] border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                  />
                  <div className="text-[11px] text-[#6B7280] mt-1">
                    مثال: <code dir="ltr" className="font-mono">{'{{payload.temp}}'}</code> یا{' '}
                    <code dir="ltr" className="font-mono">{'{{topic}}'}</code>
                  </div>
                </div>
              )}

              {/* Delay */}
              {selectedNode.type === 'delay' && (
                <div>
                  <label className="block text-[11px] font-medium text-[#374151] mb-1">
                    مدت تأخیر (میلی‌ثانیه)
                  </label>
                  <input
                    dir="ltr"
                    type="number"
                    min={0}
                    max={10000}
                    step={100}
                    value={selectedNode.timeoutMs ?? 500}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        timeoutMs: Math.max(0, Math.min(10000, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                  />
                </div>
              )}

              {/* Debug */}
              {selectedNode.type === 'debug' && (
                <div>
                  <label className="block text-[11px] font-medium text-[#374151] mb-1">
                    نمایش خروجی
                  </label>
                  <select
                    value={selectedNode.complete ?? 'payload'}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        complete: e.target.value as 'payload' | 'full',
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                  >
                    <option value="payload">فقط msg.payload</option>
                    <option value="full">کل شیء msg</option>
                  </select>
                </div>
              )}

              {/* Dashboard widgets */}
              {(selectedNode.type === 'ui_gauge' ||
                selectedNode.type === 'ui_text' ||
                selectedNode.type === 'ui_switch' ||
                selectedNode.type === 'ui_chart' ||
                selectedNode.type === 'ui_env_chart' ||
                selectedNode.type === 'ui_table') && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#374151] mb-1">
                      عنوان ویجت در داشبورد
                    </label>
                    <input
                      type="text"
                      value={selectedNode.label ?? ''}
                      onChange={(e) => onUpdateNode(selectedNode.id, { label: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#374151] mb-1">
                      گروه داشبورد
                    </label>
                    <input
                      type="text"
                      value={selectedNode.group ?? ''}
                      onChange={(e) => onUpdateNode(selectedNode.id, { group: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    />
                  </div>
                  {selectedNode.type === 'ui_gauge' && (
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] text-[#6B7280] mb-1">حداقل</label>
                        <input
                          dir="ltr"
                          type="number"
                          value={selectedNode.min ?? 0}
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, { min: Number(e.target.value) || 0 })
                          }
                          className="w-full px-2 py-1 text-xs font-mono border border-[#D1D5DB] rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#6B7280] mb-1">حداکثر</label>
                        <input
                          dir="ltr"
                          type="number"
                          value={selectedNode.max ?? 100}
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, { max: Number(e.target.value) || 100 })
                          }
                          className="w-full px-2 py-1 text-xs font-mono border border-[#D1D5DB] rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#6B7280] mb-1">واحد</label>
                        <input
                          dir="ltr"
                          type="text"
                          value={selectedNode.unit ?? ''}
                          onChange={(e) => onUpdateNode(selectedNode.id, { unit: e.target.value })}
                          className="w-full px-2 py-1 text-xs font-mono border border-[#D1D5DB] rounded"
                        />
                      </div>
                    </div>
                  )}
                  {selectedNode.type === 'ui_chart' && (
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] text-[#6B7280] mb-1">واحد</label>
                        <input
                          dir="ltr"
                          type="text"
                          value={selectedNode.unit ?? ''}
                          onChange={(e) => onUpdateNode(selectedNode.id, { unit: e.target.value })}
                          className="w-full px-2 py-1 text-xs font-mono border border-[#D1D5DB] rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#6B7280] mb-1">تعداد نقاط</label>
                        <input
                          dir="ltr"
                          type="number"
                          min={5}
                          max={60}
                          value={selectedNode.maxPoints ?? 20}
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, {
                              maxPoints: Math.max(5, Math.min(60, Number(e.target.value) || 20)),
                            })
                          }
                          className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-[#D1D5DB] rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#6B7280] mb-1">رنگ خط</label>
                        <input
                          type="color"
                          value={selectedNode.chartColor ?? '#0D9488'}
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, { chartColor: e.target.value })
                          }
                          className="w-full h-[26px] border border-[#D1D5DB] rounded cursor-pointer bg-white p-0.5"
                        />
                      </div>
                    </div>
                  )}
                  {selectedNode.type === 'ui_env_chart' && (
                    <div>
                      <label className="block text-[10px] text-[#6B7280] mb-1">
                        حداکثر تعداد نقاط روی نمودار دما و رطوبت
                      </label>
                      <input
                        dir="ltr"
                        type="number"
                        min={5}
                        max={60}
                        value={selectedNode.maxPoints ?? 24}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            maxPoints: Math.max(5, Math.min(60, Number(e.target.value) || 24)),
                          })
                        }
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-[#D1D5DB] rounded"
                      />
                    </div>
                  )}
                  {selectedNode.type === 'ui_table' && (
                    <div>
                      <label className="block text-[10px] text-[#6B7280] mb-1">
                        حداکثر تعداد ردیف‌های جدول
                      </label>
                      <input
                        dir="ltr"
                        type="number"
                        min={5}
                        max={200}
                        value={selectedNode.maxRows ?? 30}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            maxRows: Math.max(5, Math.min(200, Number(e.target.value) || 30)),
                          })
                        }
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-[#D1D5DB] rounded"
                      />
                    </div>
                  )}
                </div>
              )}
              </fieldset>
            </>
          )}
        </div>
      )}
    </aside>
  );
};
