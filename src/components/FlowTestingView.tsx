import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FlaskConical,
  Layers,
  Loader2,
  Play,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  getFlowInputNodes,
  getFlowOutputNodes,
  getReachableNodeIds,
  runAllFlowTests,
  runFlowTest,
  type AssertionOperator,
  type FlowTestResult,
} from '../engine/flowTester';
import type { NRFlow } from '../types/nodered';

interface FlowTestingViewProps {
  flows: NRFlow[];
  activeFlowId: string;
  onOpenFlow: (flowId: string) => void;
  onNotify: (msg: string) => void;
}

const ASSERTION_OPTIONS: Array<{ value: AssertionOperator; label: string }> = [
  { value: 'none', label: 'بدون شرط محتوا (فقط بررسی رسیدن پیام)' },
  { value: 'exists', label: 'وجود فیلد (Exists)' },
  { value: 'contains', label: 'شامل متن (Contains)' },
  { value: 'eq', label: 'برابر با (Equals)' },
  { value: 'gt', label: 'بزرگ‌تر از (>)' },
  { value: 'lt', label: 'کوچک‌تر از (<)' },
];

function safePretty(data: unknown): string {
  if (typeof data === 'string') return data;
  try {
    return JSON.stringify(data, null, 2);
  } catch {
    return String(data);
  }
}

export const FlowTestingView: React.FC<FlowTestingViewProps> = ({
  flows,
  activeFlowId,
  onOpenFlow,
  onNotify,
}) => {
  const [selectedFlowId, setSelectedFlowId] = useState<string>(activeFlowId || flows[0]?.id || '');
  const [sourceNodeId, setSourceNodeId] = useState<string>('');
  const [targetNodeId, setTargetNodeId] = useState<string>('all');
  const [customPayload, setCustomPayload] = useState<string>('');
  const [deterministic, setDeterministic] = useState<boolean>(true);
  const [assertionOp, setAssertionOp] = useState<AssertionOperator>('none');
  const [assertionPath, setAssertionPath] = useState<string>('payload');
  const [assertionExpected, setAssertionExpected] = useState<string>('');

  const [running, setRunning] = useState<boolean>(false);
  const [runningMode, setRunningMode] = useState<'single' | 'all' | null>(null);
  const [results, setResults] = useState<FlowTestResult[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const selectedFlow = useMemo(
    () => flows.find((f) => f.id === selectedFlowId) ?? flows[0] ?? null,
    [flows, selectedFlowId]
  );

  const inputNodes = useMemo(
    () => (selectedFlow ? getFlowInputNodes(selectedFlow) : []),
    [selectedFlow]
  );

  const outputNodes = useMemo(
    () => (selectedFlow ? getFlowOutputNodes(selectedFlow) : []),
    [selectedFlow]
  );

  const reachableIds = useMemo(
    () =>
      selectedFlow && sourceNodeId
        ? getReachableNodeIds(selectedFlow, sourceNodeId)
        : new Set<string>(),
    [selectedFlow, sourceNodeId]
  );

  // Keep selected input & target valid when switching flows
  useEffect(() => {
    if (!selectedFlow) return;
    if (!flows.some((f) => f.id === selectedFlowId)) {
      setSelectedFlowId(selectedFlow.id);
    }
    const nextInput = inputNodes.some((n) => n.id === sourceNodeId)
      ? sourceNodeId
      : inputNodes[0]?.id ?? '';
    if (nextInput !== sourceNodeId) {
      setSourceNodeId(nextInput);
    }
    if (targetNodeId !== 'all' && !outputNodes.some((n) => n.id === targetNodeId)) {
      setTargetNodeId('all');
    }
  }, [flows, selectedFlow, selectedFlowId, inputNodes, outputNodes, sourceNodeId, targetNodeId]);

  const selectedInputNode = useMemo(
    () => inputNodes.find((n) => n.id === sourceNodeId) ?? null,
    [inputNodes, sourceNodeId]
  );

  const summary = useMemo(() => {
    const total = results.length;
    const passed = results.filter((r) => r.status === 'pass').length;
    const warned = results.filter((r) => r.status === 'warn').length;
    const failed = results.filter((r) => r.status === 'fail').length;
    const avgMs =
      total > 0 ? Math.round(results.reduce((acc, r) => acc + r.durationMs, 0) / total) : 0;
    return { total, passed, warned, failed, avgMs };
  }, [results]);

  async function handleRunSingleTest() {
    if (!selectedFlow || !sourceNodeId || running) {
      if (!sourceNodeId) onNotify('این جریان هیچ نود ورودی برای تست ندارد');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setRunningMode('single');
    try {
      const result = await runFlowTest({
        flow: selectedFlow,
        sourceNodeId,
        targetNodeId,
        customPayloadRaw: customPayload,
        deterministic,
        assertion:
          assertionOp !== 'none'
            ? {
                operator: assertionOp,
                path: assertionPath,
                expected: assertionExpected,
              }
            : undefined,
        signal: controller.signal,
      });
      setResults((prev) => [result, ...prev].slice(0, 30));
      setExpandedId(result.id);
      if (result.status === 'pass') {
        onNotify(`تست «${selectedFlow.label}» با موفقیت انجام شد`);
      } else if (result.status === 'warn') {
        onNotify(`تست «${selectedFlow.label}» با هشدار به پایان رسید`);
      } else {
        onNotify(`تست «${selectedFlow.label}» ناموفق بود`);
      }
    } finally {
      setRunning(false);
      setRunningMode(null);
    }
  }

  async function handleRunAllTests() {
    if (flows.length === 0 || running) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setRunningMode('all');
    try {
      const batchResults = await runAllFlowTests(flows, controller.signal);
      setResults((prev) => [...batchResults.reverse(), ...prev].slice(0, 40));
      if (batchResults.length > 0) {
        setExpandedId(batchResults[0].id);
      }
      const passedCount = batchResults.filter((r) => r.status === 'pass').length;
      onNotify(`تست ${batchResults.length} جریان انجام شد (${passedCount} موفق)`);
    } finally {
      setRunning(false);
      setRunningMode(null);
    }
  }

  const reachableOutputCount = outputNodes.filter((n) => reachableIds.has(n.id)).length;

  return (
    <div className="flex-1 overflow-y-auto bg-[#F4F5F7]">
      <div className="max-w-[1080px] mx-auto px-5 sm:px-6 py-7 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E5EB] pb-5">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-[#181B20] tracking-tight flex items-center gap-2.5">
              <FlaskConical className="w-6 h-6 text-[#991B1B]" />
              <span>تست خودکار جریان (Flow Testing)</span>
            </h1>
            <p className="text-sm text-[#4B5563]">
              پیام را در محیط ایزوله از نود ورودی ارسال کنید و صحت رسیدن آن به نودهای خروجی را بدون تغییر در وضعیت بوم بسنجید.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={running || flows.length === 0}
              onClick={() => void handleRunAllTests()}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D1D5DB] text-[#181B20] rounded-md hover:bg-[#F9FAFB] disabled:opacity-50 flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              {running && runningMode === 'all' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Layers className="w-3.5 h-3.5" />
              )}
              <span>تست همه جریان‌ها</span>
            </button>

            <button
              type="button"
              disabled={running || !selectedFlow || !sourceNodeId}
              onClick={() => void handleRunSingleTest()}
              className="px-4 py-2 text-xs font-semibold bg-[#991B1B] hover:bg-[#7F1D1D] text-white rounded-md disabled:opacity-50 flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              {running && runningMode === 'single' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>{running && runningMode === 'single' ? 'در حال اجرا...' : 'اجرای تست'}</span>
            </button>
          </div>
        </div>

        {/* Configuration panel */}
        <section className="bg-white border border-[#E2E5EB] rounded-lg p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Source / target selection */}
          <div className="space-y-4">
            <div className="text-xs font-semibold text-[#181B20]">انتخاب مسیر تست</div>

            <div className="space-y-3">
              <div>
                <label htmlFor="ft-flow" className="block text-[11px] font-medium text-[#374151] mb-1">
                  جریان مورد بررسی
                </label>
                <select
                  id="ft-flow"
                  value={selectedFlow?.id ?? ''}
                  onChange={(e) => setSelectedFlowId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#181B20] focus:outline-none focus:border-[#991B1B]"
                >
                  {flows.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label} ({f.nodes.length} نود)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ft-source" className="block text-[11px] font-medium text-[#374151] mb-1">
                    نود ورودی
                  </label>
                  <select
                    id="ft-source"
                    value={sourceNodeId}
                    onChange={(e) => setSourceNodeId(e.target.value)}
                    disabled={inputNodes.length === 0}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#181B20] disabled:bg-[#F3F4F6] focus:outline-none focus:border-[#991B1B]"
                  >
                    {inputNodes.length === 0 ? (
                      <option value="">نود ورودی یافت نشد</option>
                    ) : (
                      inputNodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name || n.type} ({n.type})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="ft-target" className="block text-[11px] font-medium text-[#374151] mb-1">
                    نود خروجی مورد انتظار
                  </label>
                  <select
                    id="ft-target"
                    value={targetNodeId}
                    onChange={(e) => setTargetNodeId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#181B20] focus:outline-none focus:border-[#991B1B]"
                  >
                    <option value="all">
                      همه خروجی‌های متصل ({reachableOutputCount})
                    </option>
                    {outputNodes.map((n) => {
                      const connected = reachableIds.has(n.id);
                      return (
                        <option key={n.id} value={n.id}>
                          {n.name || n.label || n.type} ({connected ? 'متصل' : 'غیرمتصل'})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs text-[#4B5563] cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={deterministic}
                  onChange={(e) => setDeterministic(e.target.checked)}
                  className="accent-[#991B1B] mt-0.5"
                />
                <span>
                  <strong className="text-[#181B20]">حالت قطعی (Deterministic)</strong> — نادیده‌گرفتن نویز و خطای تصادفی حسگر در طول تست برای بررسی پایدار مسیر.
                </span>
              </label>
            </div>
          </div>

          {/* Payload override & assertion */}
          <div className="space-y-4 lg:border-r lg:border-[#EEF0F3] lg:pr-6">
            <div className="text-xs font-semibold text-[#181B20]">داده ورودی و شرط بررسی (اختیاری)</div>

            <div>
              <label htmlFor="ft-payload" className="block text-[11px] font-medium text-[#374151] mb-1">
                داده تست سفارشی (JSON یا متن — خالی یعنی استفاده از داده فعلی نود ورودی)
              </label>
              <textarea
                id="ft-payload"
                dir="ltr"
                rows={3}
                value={customPayload}
                onChange={(e) => setCustomPayload(e.target.value)}
                placeholder={selectedInputNode?.payload || '{"temp": 28, "humidity": 45}'}
                className="w-full px-3 py-2 text-xs font-mono bg-[#F9FAFB] border border-[#D1D5DB] rounded-md text-[#181B20] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#991B1B]"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="ft-assert-op" className="block text-[11px] font-medium text-[#374151]">
                شرط بررسی محتوای خروجی
              </label>
              <select
                id="ft-assert-op"
                value={assertionOp}
                onChange={(e) => setAssertionOp(e.target.value as AssertionOperator)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#181B20] focus:outline-none focus:border-[#991B1B]"
              >
                {ASSERTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {assertionOp !== 'none' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <input
                    dir="ltr"
                    type="text"
                    value={assertionPath}
                    onChange={(e) => setAssertionPath(e.target.value)}
                    placeholder="payload.temp"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                  />
                  {assertionOp !== 'exists' && (
                    <input
                      dir="ltr"
                      type="text"
                      value={assertionExpected}
                      onChange={(e) => setAssertionExpected(e.target.value)}
                      placeholder="مقدار مورد انتظار"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Summary KPI strip */}
        {results.length > 0 && (
          <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-white border border-[#E2E5EB] rounded-lg px-4 py-3">
              <div className="text-[11px] text-[#6B7280]">کل تست‌ها</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#181B20] mt-0.5">
                {summary.total.toLocaleString('fa-IR')}
              </div>
            </div>
            <div className="bg-white border border-[#E2E5EB] rounded-lg px-4 py-3">
              <div className="text-[11px] text-[#15803D]">موفق</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#15803D] mt-0.5">
                {summary.passed.toLocaleString('fa-IR')}
              </div>
            </div>
            <div className="bg-white border border-[#E2E5EB] rounded-lg px-4 py-3">
              <div className="text-[11px] text-[#D97706]">هشدار</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#D97706] mt-0.5">
                {summary.warned.toLocaleString('fa-IR')}
              </div>
            </div>
            <div className="bg-white border border-[#E2E5EB] rounded-lg px-4 py-3">
              <div className="text-[11px] text-[#DC2626]">ناموفق</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#DC2626] mt-0.5">
                {summary.failed.toLocaleString('fa-IR')}
              </div>
            </div>
            <div className="bg-white border border-[#E2E5EB] rounded-lg px-4 py-3 col-span-2 sm:col-span-1">
              <div className="text-[11px] text-[#6B7280]">میانگین زمان</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#181B20] mt-0.5" dir="ltr">
                {summary.avgMs} ms
              </div>
            </div>
          </section>
        )}

        {/* Results list */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#181B20]">نتایج اجرای تست‌ها</h2>
            {results.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setResults([]);
                  setExpandedId(null);
                }}
                className="text-xs text-[#6B7280] hover:text-[#991B1B] flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>پاک کردن تاریخچه</span>
              </button>
            )}
          </div>

          {results.length === 0 ? (
            <div className="bg-white border border-[#E2E5EB] rounded-lg p-10 text-center space-y-2">
              <FlaskConical className="w-7 h-7 text-[#9CA3AF] mx-auto" />
              <div className="text-sm font-medium text-[#181B20]">
                هنوز تستی اجرا نشده است
              </div>
              <p className="text-xs text-[#6B7280] max-w-md mx-auto leading-relaxed">
                روی «اجرای تست» کلیک کنید تا پیام آزمایشی از نود ورودی عبور کرده و رسیدن آن به خروجی بررسی شود، یا با «تست همه جریان‌ها» تمام تب‌های جریان را یکجا بیازمایید.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {results.map((res) => {
                const isExpanded = expandedId === res.id;
                const borderTone =
                  res.status === 'pass'
                    ? 'border-r-4 border-r-[#15803D]'
                    : res.status === 'warn'
                    ? 'border-r-4 border-r-[#D97706]'
                    : 'border-r-4 border-r-[#DC2626]';
                const statusText =
                  res.status === 'pass' ? 'موفق' : res.status === 'warn' ? 'هشدار' : 'ناموفق';
                const statusColor =
                  res.status === 'pass'
                    ? 'text-[#15803D]'
                    : res.status === 'warn'
                    ? 'text-[#D97706]'
                    : 'text-[#DC2626]';

                return (
                  <article
                    key={res.id}
                    className={`bg-white border border-[#E2E5EB] rounded-lg overflow-hidden ${borderTone}`}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : res.id)}
                      className="w-full px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFAFB] transition-colors cursor-pointer text-right"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {res.status === 'pass' && (
                          <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0" />
                        )}
                        {res.status === 'warn' && (
                          <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0" />
                        )}
                        {res.status === 'fail' && (
                          <XCircle className="w-5 h-5 text-[#DC2626] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-[#181B20]">
                              {res.flowLabel}
                            </span>
                            <span className={`text-xs font-semibold ${statusColor}`}>
                              · {statusText}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#6B7280] mt-0.5 truncate">
                            ورودی: <strong className="text-[#374151]">{res.sourceNodeName}</strong>
                            <span aria-hidden="true"> · </span>
                            تحویل‌شده:{' '}
                            <span className="font-mono tabular-nums text-[#374151]">
                              {res.outputs.filter((o) => o.delivered).length}/{res.outputs.length}
                            </span>{' '}
                            نود خروجی
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 text-[11px] text-[#6B7280] shrink-0">
                        <span className="flex items-center gap-1 font-mono tabular-nums" dir="ltr">
                          <Clock className="w-3.5 h-3.5" />
                          {res.durationMs} ms
                        </span>
                        <span className="font-mono tabular-nums">
                          {new Date(res.startedAt).toLocaleTimeString('fa-IR', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-[#6B7280]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#6B7280]" />
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-[#EEF0F3] px-4 py-4 space-y-4 bg-[#FAFAFB]/60">
                        {/* Assertions checklist */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#181B20]">
                              بررسی‌های انجام‌شده
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenFlow(res.flowId)}
                              className="text-[11px] font-medium text-[#991B1B] hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>نمایش روی بوم</span>
                            </button>
                          </div>

                          <div className="divide-y divide-[#EEF0F3] bg-white border border-[#E2E5EB] rounded-md">
                            {res.checks.map((chk) => (
                              <div
                                key={chk.id}
                                className="px-3 py-2 flex items-start justify-between gap-3 text-xs"
                              >
                                <div className="flex items-start gap-2 min-w-0">
                                  {chk.status === 'pass' && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0 mt-0.5" />
                                  )}
                                  {chk.status === 'warn' && (
                                    <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                                  )}
                                  {chk.status === 'fail' && (
                                    <XCircle className="w-3.5 h-3.5 text-[#DC2626] shrink-0 mt-0.5" />
                                  )}
                                  <span className="font-medium text-[#181B20] whitespace-nowrap">
                                    {chk.label}
                                  </span>
                                </div>
                                <span className="text-[11px] text-[#4B5563] text-left">
                                  {chk.detail}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Traversed path */}
                        {res.pathVisited.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-[#181B20]">
                              مسیر طی‌شده توسط پیام
                            </div>
                            <div className="flex items-center flex-wrap gap-1.5 text-[11px] bg-white border border-[#E2E5EB] rounded-md px-3 py-2">
                              {res.pathVisited.map((step, idx) => (
                                <React.Fragment key={`${res.id}-${step.id}`}>
                                  {idx > 0 && (
                                    <ArrowLeft className="w-3 h-3 text-[#9CA3AF] shrink-0" />
                                  )}
                                  <span className="font-medium text-[#181B20]">
                                    {step.name}
                                    <span className="text-[#9CA3AF] font-mono mr-1">
                                      ({step.type})
                                    </span>
                                  </span>
                                </React.Fragment>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Output payloads */}
                        {res.outputs.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-[#181B20]">
                              وضعیت نودهای خروجی
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {res.outputs.map((out) => (
                                <div
                                  key={out.nodeId}
                                  className="bg-white border border-[#E2E5EB] rounded-md p-3 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="font-semibold text-[#181B20] truncate">
                                      {out.nodeName}
                                      <span className="font-mono text-[10px] text-[#6B7280] mr-1">
                                        ({out.nodeType})
                                      </span>
                                    </span>
                                    <span
                                      className={`text-[11px] font-medium shrink-0 ${
                                        out.delivered ? 'text-[#15803D]' : 'text-[#DC2626]'
                                      }`}
                                    >
                                      {out.delivered
                                        ? `رسیده (${out.count}×)`
                                        : 'دریافت نشده'}
                                    </span>
                                  </div>

                                  {out.delivered && (
                                    <pre
                                      dir="ltr"
                                      className="text-[11px] font-mono bg-[#F7F8FA] border border-[#E5E7EB] rounded p-2 max-h-32 overflow-auto whitespace-pre-wrap break-all text-[#1E293B]"
                                    >
                                      {safePretty(out.lastPayload)}
                                    </pre>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Errors / Warnings */}
                        {(res.errors.length > 0 || res.warnings.length > 0) && (
                          <div className="space-y-1.5">
                            {res.errors.map((err, i) => (
                              <div
                                key={`err-${i}`}
                                className="p-2.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
                              >
                                {err}
                              </div>
                            ))}
                            {res.warnings.map((warn, i) => (
                              <div
                                key={`warn-${i}`}
                                className="p-2.5 rounded-md bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]"
                              >
                                {warn}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
