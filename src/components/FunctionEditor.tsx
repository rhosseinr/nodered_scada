import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Play, RotateCcw } from 'lucide-react';
import { createStreamHelpers } from '../engine/flowEngine';
import type { NRNode } from '../types/nodered';

interface FunctionPreset {
  id: string;
  label: string;
  outputs: number;
  setupCode?: string;
  code: string;
}

const FUNCTION_PRESETS: FunctionPreset[] = [
  {
    id: 'temp-convert',
    label: 'تبدیل دما (°C → °F)',
    outputs: 1,
    code: `const temp = Number(msg.payload?.temp ?? 0);
const fahrenheit = Number(((temp * 9) / 5 + 32).toFixed(1));

msg.payload = {
  ...msg.payload,
  temp,
  fahrenheit,
  status: temp > 30 ? 'هشدار دما' : 'نرمال'
};

node.status({ text: temp + '°C / ' + fahrenheit + '°F' });
return msg;`,
  },
  {
    id: 'moving-avg',
    label: 'میانگین متحرک (flow)',
    outputs: 1,
    code: `// نگهداری ۵ مقدار آخر در حافظه flow
const val = Number(msg.payload?.temp ?? msg.payload);
const history = flow.get('avgWindow') || [];
history.push(val);
if (history.length > 5) history.shift();
flow.set('avgWindow', history);

const avg = Number(
  (history.reduce((sum, n) => sum + n, 0) / history.length).toFixed(2)
);

msg.payload = {
  ...(typeof msg.payload === 'object' ? msg.payload : { value: val }),
  movingAvg: avg,
  samples: history.length
};

node.status({ text: 'avg: ' + avg });
return msg;`,
  },
  {
    id: 'noise-filter',
    label: 'فیلتر نویز سنسور',
    outputs: 1,
    code: `// نادیده گرفتن داده‌های غیرعادی خارج از بازه -20 تا 80
const temp = Number(msg.payload?.temp ?? msg.payload);
if (Number.isNaN(temp) || temp < -20 || temp > 80) {
  node.warn('داده نامعتبر فیلتر شد: ' + temp);
  node.status({ text: 'نویز حذف شد', fill: 'yellow' });
  return null;
}

msg.payload = {
  ...msg.payload,
  temp,
  validated: true
};
node.status({ text: 'معتبر: ' + temp + '°C' });
return msg;`,
  },
  {
    id: 'dual-output',
    label: 'دو خروجی (هشدار / عادی)',
    outputs: 2,
    code: `// پورت ۱: هشدار دما | پورت ۲: وضعیت نرمال
const temp = Number(msg.payload?.temp ?? 0);

if (temp > 30) {
  node.status({ text: 'هشدار: ' + temp + '°C', fill: 'red' });
  msg.payload = { ...msg.payload, status: 'هشدار دما', severity: 'high' };
  return [msg, null];
}

node.status({ text: 'نرمال: ' + temp + '°C' });
msg.payload = { ...msg.payload, status: 'نرمال', severity: 'low' };
return [null, msg];`,
  },
];

const STREAM_PRESETS: FunctionPreset[] = [
  {
    id: 'stream-ewma',
    label: 'نرم‌سازی EWMA',
    outputs: 1,
    setupCode: `// ضریب هموارسازی بین 0 و 1
context.set('alpha', 0.35);
context.set('ema', null);`,
    code: `const raw = Number(msg.payload?.temp ?? msg.payload);
if (!Number.isFinite(raw)) {
  node.warn('مقدار غیرعددی نادیده گرفته شد');
  return null;
}

const alpha = context.get('alpha') ?? 0.35;
const prev = context.get('ema');
const next = prev === null || prev === undefined ? raw : alpha * raw + (1 - alpha) * prev;
context.set('ema', next);

const n = stream.count();
msg.payload = {
  ...(typeof msg.payload === 'object' && msg.payload ? msg.payload : { value: raw }),
  smoothed: stream.round(next, 2),
  sample: n
};
node.status({ text: 'EMA ' + stream.round(next, 1) });
return msg;`,
  },
  {
    id: 'stream-outlier',
    label: 'حذف جهش ناگهانی',
    outputs: 2,
    setupCode: `// پورت ۱: داده سالم | پورت ۲: داده پرش‌دار
context.set('maxJump', 8);`,
    code: `const raw = Number(msg.payload?.temp ?? msg.payload);
if (!Number.isFinite(raw)) {
  node.status({ text: 'خطای null', fill: 'yellow' });
  return [null, msg];
}

const maxJump = context.get('maxJump') ?? 8;
const last = context.get('lastGood');
if (typeof last === 'number' && Math.abs(raw - last) > maxJump) {
  node.warn('جهش ناگهانی شناسایی شد: ' + raw + ' (قبلی: ' + last + ')');
  node.status({ text: 'Outlier: ' + raw, fill: 'red' });
  msg.payload = { ...msg.payload, outlier: true, prev: last };
  return [null, msg];
}

context.set('lastGood', raw);
node.status({ text: 'سالم: ' + raw });
return [msg, null];`,
  },
  {
    id: 'stream-batch',
    label: 'تجمیع بازه‌ای (Batch)',
    outputs: 1,
    setupCode: `context.set('batchSize', 3);
context.set('buffer', []);`,
    code: `const val = Number(msg.payload?.temp ?? msg.payload);
if (!Number.isFinite(val)) return null;

const size = context.get('batchSize') ?? 3;
const buf = [...(context.get('buffer') || []), val];

if (buf.length < size) {
  context.set('buffer', buf);
  node.status({ text: 'بافر ' + buf.length + '/' + size });
  return null;
}

context.set('buffer', []);
msg.payload = {
  count: buf.length,
  avg: stream.round(stream.avg(buf), 2),
  min: stream.min(buf),
  max: stream.max(buf),
  values: buf
};
node.status({ text: 'Batch avg ' + msg.payload.avg, fill: 'green' });
return msg;`,
  },
  {
    id: 'stream-enrich',
    label: 'غنی‌سازی پیام',
    outputs: 1,
    setupCode: `context.set('offset', -0.5);`,
    code: `const raw = Number(msg.payload?.temp ?? 0);
const offset = context.get('offset') ?? 0;
const calibrated = stream.round(raw + offset, 2);
const win = stream.window(calibrated, 6);

msg.payload = {
  ...(typeof msg.payload === 'object' && msg.payload ? msg.payload : {}),
  rawTemp: raw,
  temp: calibrated,
  minWindow: stream.min(win),
  maxWindow: stream.max(win),
  delta: stream.round(stream.rate(calibrated), 2)
};
node.status({ text: 'cal ' + calibrated + '°C' });
return msg;`,
  },
];

const DEFAULT_TEST_PAYLOAD = JSON.stringify(
  { room: 'اتاق سرور', temp: 33.4, humidity: 58 },
  null,
  2
);

interface FunctionEditorProps {
  node: NRNode;
  readOnly?: boolean;
  onUpdateNode: (nodeId: string, patch: Partial<NRNode>) => void;
}

interface TestResult {
  ok: boolean;
  outputs: Array<{ port: number; msg: unknown }>;
  logs: string[];
  error?: string;
}

export const FunctionEditor: React.FC<FunctionEditorProps> = ({
  node,
  readOnly = false,
  onUpdateNode,
}) => {
  const isCustom = node.type === 'custom_function';
  const [editorTab, setEditorTab] = useState<'message' | 'setup'>('message');
  const [sampleInput, setSampleInput] = useState(DEFAULT_TEST_PAYLOAD);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  // Stateful sandbox refs so sequential inline tests exercise context & stream helpers
  const sandboxCtxRef = useRef<Map<string, unknown>>(new Map());
  const sandboxFlowRef = useRef<Map<string, unknown>>(new Map());
  const sandboxGlobalRef = useRef<Map<string, unknown>>(new Map());
  const sandboxSetupSigRef = useRef<string | null>(null);

  const code = node.func ?? 'return msg;';
  const setupCode = node.setupFunc ?? '';
  const outputCount = Math.max(1, Math.min(4, node.outputs ?? 1));
  const activePresets = isCustom ? STREAM_PRESETS : FUNCTION_PRESETS;

  const activeTab = isCustom ? editorTab : 'message';
  const activeCode = activeTab === 'setup' ? setupCode : code;

  const syntaxStatus = useMemo(() => {
    try {
      if (activeTab === 'setup') {
        new Function('context', 'node', 'flow', 'global', 'stream', setupCode);
      } else if (isCustom) {
        new Function('msg', 'node', 'context', 'flow', 'global', 'stream', code);
      } else {
        new Function('msg', 'node', 'flow', 'global', code);
      }
      return { valid: true, message: 'سینتکس معتبر' };
    } catch (err) {
      return {
        valid: false,
        message: err instanceof Error ? err.message : 'خطای نحوی',
      };
    }
  }, [activeTab, isCustom, code, setupCode]);

  function handleOutputsChange(nextCount: number) {
    const clamped = Math.max(1, Math.min(4, nextCount));
    const wires = [...(node.wires ?? [])];
    while (wires.length < clamped) wires.push([]);
    onUpdateNode(node.id, {
      outputs: clamped,
      wires: wires.slice(0, clamped),
    });
  }

  function applyPreset(preset: FunctionPreset) {
    const wires = [...(node.wires ?? [])];
    while (wires.length < preset.outputs) wires.push([]);
    const patch: Partial<NRNode> = {
      func: preset.code,
      outputs: preset.outputs,
      wires: wires.slice(0, preset.outputs),
    };
    if (isCustom && preset.setupCode !== undefined) {
      patch.setupFunc = preset.setupCode;
    }
    onUpdateNode(node.id, patch);
    resetSandbox();
  }

  function resetSandbox() {
    sandboxCtxRef.current.clear();
    sandboxFlowRef.current.clear();
    sandboxGlobalRef.current.clear();
    sandboxSetupSigRef.current = null;
    setTestResult(null);
  }

  function handleTabIndent(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Tab' || readOnly) return;
    e.preventDefault();
    const target = e.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const next = activeCode.slice(0, start) + '  ' + activeCode.slice(end);
    onUpdateNode(node.id, activeTab === 'setup' ? { setupFunc: next } : { func: next });
    window.requestAnimationFrame(() => {
      target.selectionStart = target.selectionEnd = start + 2;
    });
  }

  function runInlineTest() {
    let parsedPayload: unknown;
    try {
      parsedPayload = JSON.parse(sampleInput || '{}');
    } catch {
      setTestResult({
        ok: false,
        outputs: [],
        logs: [],
        error: 'داده تست JSON نامعتبر است.',
      });
      return;
    }

    const logs: string[] = [];
    const outputs: Array<{ port: number; msg: unknown }> = [];

    const collectOutput = (out: unknown) => {
      if (!out) return;
      if (Array.isArray(out)) {
        out.forEach((item, idx) => {
          if (!item) return;
          if (Array.isArray(item)) {
            item.forEach((sub) => {
              if (sub) outputs.push({ port: idx + 1, msg: sub });
            });
          } else {
            outputs.push({ port: idx + 1, msg: item });
          }
        });
      } else {
        outputs.push({ port: 1, msg: out });
      }
    };

    const msgObj = {
      _msgid: 'test-' + Date.now().toString(16),
      topic: 'sensor/test',
      payload: parsedPayload,
    };

    const mockNode = {
      status: (s: string | { text?: string }) =>
        logs.push(`status: ${typeof s === 'string' ? s : s?.text ?? ''}`),
      warn: (t: unknown) => logs.push(`warn: ${String(t)}`),
      error: (t: unknown) => logs.push(`error: ${String(t)}`),
      log: (t: unknown) => logs.push(`log: ${String(t)}`),
      send: (out: unknown) => collectOutput(out),
    };

    const contextApi = {
      get: (k: string) => sandboxCtxRef.current.get(k),
      set: (k: string, v: unknown) => sandboxCtxRef.current.set(k, v),
    };
    const flowApi = {
      get: (k: string) => sandboxFlowRef.current.get(k),
      set: (k: string, v: unknown) => sandboxFlowRef.current.set(k, v),
    };
    const globalApi = {
      get: (k: string) => sandboxGlobalRef.current.get(k),
      set: (k: string, v: unknown) => sandboxGlobalRef.current.set(k, v),
    };
    const streamApi = createStreamHelpers(contextApi.get, contextApi.set);

    try {
      if (isCustom && setupCode.trim() && sandboxSetupSigRef.current !== setupCode) {
        const initFn = new Function('context', 'node', 'flow', 'global', 'stream', setupCode);
        initFn(contextApi, mockNode, flowApi, globalApi, streamApi);
        sandboxSetupSigRef.current = setupCode;
        logs.push('on start: initialized');
      }

      const fn = isCustom
        ? new Function('msg', 'node', 'context', 'flow', 'global', 'stream', code)
        : new Function('msg', 'node', 'flow', 'global', code);
      const res = isCustom
        ? fn(msgObj, mockNode, contextApi, flowApi, globalApi, streamApi)
        : fn(msgObj, mockNode, flowApi, globalApi);

      if (res !== undefined && res !== null) {
        collectOutput(res);
      }
      setTestResult({ ok: true, outputs, logs });
    } catch (err) {
      setTestResult({
        ok: false,
        outputs: [],
        logs,
        error: err instanceof Error ? err.message : 'خطای اجرای تابع',
      });
    }
  }

  return (
    <div className="space-y-3.5">
      {/* Output port count selector */}
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] font-medium text-[#374151]">تعداد پورت‌های خروجی</label>
        <div className="flex items-center gap-1 bg-[#F4F5F7] p-0.5 rounded-md">
          {[1, 2, 3, 4].map((cnt) => (
            <button
              key={cnt}
              type="button"
              disabled={readOnly}
              onClick={() => handleOutputsChange(cnt)}
              className={`w-7 py-1 text-[11px] font-mono tabular-nums rounded transition-colors cursor-pointer disabled:cursor-not-allowed ${
                outputCount === cnt
                  ? 'bg-white text-[#181B20] font-semibold shadow-xs'
                  : 'text-[#6B7280] hover:text-[#181B20]'
              }`}
            >
              {cnt}
            </button>
          ))}
        </div>
      </div>

      {/* Presets */}
      {!readOnly && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[#374151]">
            {isCustom ? 'الگوهای آماده دستکاری جریان' : 'الگوهای آماده پردازش سنسور'}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activePresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className="px-2 py-1 text-[10px] font-medium bg-[#F7F8FA] hover:bg-[#EAECEF] border border-[#E2E5EB] rounded text-[#374151] transition-colors cursor-pointer whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Lifecycle tabs for custom_function */}
      {isCustom && (
        <div className="flex items-center gap-1 p-0.5 bg-[#F4F5F7] rounded-md text-[11px]">
          <button
            type="button"
            onClick={() => setEditorTab('message')}
            className={`flex-1 py-1.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'message'
                ? 'bg-white text-[#181B20] font-semibold shadow-xs'
                : 'text-[#6B7280] hover:text-[#181B20]'
            }`}
          >
            هر پیام (On Message)
          </button>
          <button
            type="button"
            onClick={() => setEditorTab('setup')}
            className={`flex-1 py-1.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'setup'
                ? 'bg-white text-[#181B20] font-semibold shadow-xs'
                : 'text-[#6B7280] hover:text-[#181B20]'
            }`}
          >
            شروع (On Start)
          </button>
        </div>
      )}

      {/* Code editor */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-[11px] font-medium text-[#374151]">
            {activeTab === 'setup' ? 'کد مقداردهی اولیه (JavaScript)' : 'کد JavaScript'}
          </label>
          <span
            className={`text-[10px] flex items-center gap-1 ${
              syntaxStatus.valid ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            {syntaxStatus.valid ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <AlertCircle className="w-3 h-3" />
            )}
            <span className="truncate max-w-[160px]" dir="ltr">
              {syntaxStatus.valid ? 'OK' : syntaxStatus.message}
            </span>
          </span>
        </div>

        <textarea
          dir="ltr"
          rows={activeTab === 'setup' ? 7 : 11}
          spellCheck={false}
          value={activeCode}
          onKeyDown={handleTabIndent}
          onChange={(e) =>
            onUpdateNode(
              node.id,
              activeTab === 'setup' ? { setupFunc: e.target.value } : { func: e.target.value }
            )
          }
          className={`w-full px-3 py-2.5 text-[11px] font-mono leading-relaxed bg-[#181B20] text-[#E5E7EB] border rounded-md focus:outline-none resize-y ${
            syntaxStatus.valid ? 'border-[#374151] focus:border-[#991B1B]' : 'border-[#DC2626]'
          }`}
        />

        <div className="text-[10px] text-[#6B7280] mt-1.5 leading-relaxed">
          متغیرهای در دسترس:{' '}
          <code dir="ltr" className="font-mono text-[#181B20]">
            {isCustom
              ? activeTab === 'setup'
                ? 'context, flow, global, node, stream'
                : 'msg, context, flow, global, node, stream (window/avg/min/max/rate/count/round/clamp)'
              : 'msg, node.send, node.status, node.warn, flow, global'}
          </code>
        </div>
      </div>

      {/* Inline dry-run tester */}
      <div className="pt-3 border-t border-[#E2E5EB] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[#374151]">
            {isCustom ? 'تست پیوسته روی نمونه پیام' : 'تست سریع روی نمونه پیام'}
          </span>
          <div className="flex items-center gap-1.5">
            {testResult && (
              <button
                type="button"
                onClick={resetSandbox}
                className="p-1 text-[#6B7280] hover:text-[#181B20] rounded cursor-pointer"
                title={isCustom ? 'پاک کردن حافظه تست و خروجی' : 'پاک کردن نتیجه تست'}
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={runInlineTest}
              className="px-2.5 py-1 text-[11px] font-medium bg-[#181B20] hover:bg-[#2A2F38] text-white rounded flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3 h-3" />
              <span>اجرای تست</span>
            </button>
          </div>
        </div>

        <textarea
          dir="ltr"
          rows={3}
          value={sampleInput}
          onChange={(e) => setSampleInput(e.target.value)}
          className="w-full px-2.5 py-1.5 text-[11px] font-mono bg-[#F7F8FA] border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
          aria-label="نمونه ورودی JSON برای تست تابع"
        />

        {testResult && (
          <div
            className={`p-2.5 rounded-md border text-[11px] space-y-1.5 ${
              testResult.ok
                ? 'bg-[#F0FDF4]/60 border-[#BBF7D0]'
                : 'bg-[#FEF2F2] border-[#FECACA]'
            }`}
          >
            {testResult.error ? (
              <div dir="ltr" className="font-mono text-[#B91C1C] break-words">
                {testResult.error}
              </div>
            ) : testResult.outputs.length === 0 ? (
              <div className="text-[#4B5563]">خروجی ارسال نشد (return null).</div>
            ) : (
              testResult.outputs.map((out, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="text-[10px] font-semibold text-[#15803D]">
                    پورت خروجی {out.port}
                  </div>
                  <pre
                    dir="ltr"
                    className="text-[10px] font-mono bg-white border border-[#E5E7EB] rounded p-2 overflow-x-auto max-h-36 whitespace-pre-wrap break-all text-[#181B20]"
                  >
                    {JSON.stringify((out.msg as { payload?: unknown })?.payload ?? out.msg, null, 2)}
                  </pre>
                </div>
              ))
            )}

            {testResult.logs.length > 0 && (
              <div dir="ltr" className="text-[10px] font-mono text-[#4B5563] border-t border-black/10 pt-1.5 space-y-0.5">
                {testResult.logs.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
