import type {
  DashboardValue,
  DebugEntry,
  DualChartPoint,
  NRFlow,
  NRMessage,
  NRNode,
  NodeRuntimeStatus,
  PayloadType,
  SwitchRule,
  TableRowEntry,
} from '../types/nodered';

const GLOBAL_CONTEXT = new Map<string, unknown>();

function makeMsgId(): string {
  return Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 6);
}

function nowTime(): string {
  return new Date().toLocaleTimeString('fa-IR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function cloneMessage(msg: NRMessage): NRMessage {
  try {
    return JSON.parse(JSON.stringify(msg)) as NRMessage;
  } catch {
    return { ...msg };
  }
}

export function getByPath(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split('.').map((p) => p.trim()).filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function setByPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return;
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (cur[key] == null || typeof cur[key] !== 'object') {
      cur[key] = {};
    }
    cur = cur[key] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

export function deleteByPath(obj: Record<string, unknown>, path: string): void {
  const parts = path.split('.').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return;
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (cur[key] == null || typeof cur[key] !== 'object') return;
    cur = cur[key] as Record<string, unknown>;
  }
  delete cur[parts[parts.length - 1]];
}

export function parseTypedValue(raw: string | undefined, type: PayloadType | 'str' | 'num' | 'bool' | 'json'): unknown {
  const text = raw ?? '';
  switch (type) {
    case 'date':
      return Date.now();
    case 'num': {
      const n = Number(text);
      return Number.isNaN(n) ? 0 : n;
    }
    case 'bool':
      return text.trim().toLowerCase() === 'true' || text.trim() === '1';
    case 'json':
      try {
        return JSON.parse(text || '{}');
      } catch {
        throw new Error('ساختار JSON نامعتبر است');
      }
    case 'str':
    default:
      return text;
  }
}

function evaluateSwitchRule(actual: unknown, rule: SwitchRule): boolean {
  if (rule.t === 'else') return true;
  const target =
    rule.vt === 'num'
      ? Number(rule.v)
      : rule.vt === 'bool'
      ? rule.v.trim().toLowerCase() === 'true'
      : rule.v;

  switch (rule.t) {
    case 'eq':
      return rule.vt === 'num' ? Number(actual) === Number(target) : String(actual) === String(target);
    case 'neq':
      return rule.vt === 'num' ? Number(actual) !== Number(target) : String(actual) !== String(target);
    case 'gt':
      return Number(actual) > Number(target);
    case 'gte':
      return Number(actual) >= Number(target);
    case 'lt':
      return Number(actual) < Number(target);
    case 'lte':
      return Number(actual) <= Number(target);
    case 'cont':
      return String(actual ?? '').toLowerCase().includes(String(target ?? '').toLowerCase());
    default:
      return false;
  }
}

function renderTemplate(template: string, msg: NRMessage): string {
  return template.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_, expr: string) => {
    const val = getByPath(msg as Record<string, unknown>, expr.trim());
    if (val === undefined || val === null) return '';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  });
}

function extractNumericValue(payload: unknown): number | null {
  if (typeof payload === 'number' && Number.isFinite(payload)) return payload;
  if (typeof payload === 'string') {
    const n = Number(payload);
    if (Number.isFinite(n)) return n;
  }
  if (payload && typeof payload === 'object') {
    const rec = payload as Record<string, unknown>;
    for (const key of ['temp', 'value', 'temperature', 'count', 'level', 'score']) {
      if (typeof rec[key] === 'number' && Number.isFinite(rec[key])) {
        return rec[key] as number;
      }
    }
  }
  return null;
}

export interface ExecutionCallbacks {
  onDebug: (entry: DebugEntry) => void;
  onStatus: (nodeId: string, status: NodeRuntimeStatus) => void;
  onNodeRun?: (nodeId: string, updatedAt: number) => void;
  onPulse: (fromNodeId: string, fromPort: number, toNodeId: string) => void;
  onDashboardUpdate: (
    update: Omit<DashboardValue, 'history' | 'rows' | 'envHistory'> & {
      numericValue: number | null;
      tableRow?: TableRowEntry;
      envPoint?: DualChartPoint;
    }
  ) => void;
  registerTimer: (timerId: number) => void;
  flowContext: Map<string, unknown>;
}

const MAX_DEPTH = 24;
const SKIP_NOISE_KEYS = new Set(['id', 'hour', 'timestamp', 'time', 'port', 'index']);

function sampleGaussian(): number {
  const u1 = Math.max(1e-10, Math.random());
  const u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function sampleNoise(stdDev: number, distribution: 'uniform' | 'gaussian'): number {
  const delta = distribution === 'gaussian' ? sampleGaussian() * stdDev : (Math.random() * 2 - 1) * stdDev;
  return delta;
}

function parseTargetFields(raw?: string): Set<string> {
  const set = new Set<string>();
  if (!raw) return set;
  raw
    .split(/[,،]/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .forEach((field) => set.add(field));
  return set;
}

function applyNoiseToPayload(
  payload: unknown,
  stdDev: number,
  distribution: 'uniform' | 'gaussian',
  targetFields: Set<string>
): { payload: unknown; applied: boolean } {
  if (typeof payload === 'number' && Number.isFinite(payload)) {
    const next = Math.round((payload + sampleNoise(stdDev, distribution)) * 100) / 100;
    return { payload: next, applied: true };
  }
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const copy: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
    let applied = false;
    for (const [key, val] of Object.entries(copy)) {
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;
      const lowerKey = key.toLowerCase();
      if (targetFields.size > 0 ? !targetFields.has(lowerKey) : SKIP_NOISE_KEYS.has(lowerKey)) {
        continue;
      }
      copy[key] = Math.round((val + sampleNoise(stdDev, distribution)) * 100) / 100;
      applied = true;
    }
    return { payload: copy, applied };
  }
  return { payload, applied: false };
}

function applySpikeToPayload(payload: unknown, targetFields: Set<string>): unknown {
  const spikeVal = (val: number) => {
    const dir = Math.random() < 0.35 ? -1 : 1;
    const magnitude = Math.max(12, Math.abs(val) * 0.5 + 8 + Math.random() * 14);
    return Math.round((val + dir * magnitude) * 100) / 100;
  };
  if (typeof payload === 'number' && Number.isFinite(payload)) {
    return spikeVal(payload);
  }
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const copy: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
    for (const [key, val] of Object.entries(copy)) {
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;
      const lowerKey = key.toLowerCase();
      if (targetFields.size > 0 ? !targetFields.has(lowerKey) : SKIP_NOISE_KEYS.has(lowerKey)) {
        continue;
      }
      copy[key] = spikeVal(val);
    }
    return copy;
  }
  return payload;
}

function applyNullToPayload(payload: unknown, targetFields: Set<string>): unknown {
  if (typeof payload === 'number') return null;
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const copy: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
    for (const [key, val] of Object.entries(copy)) {
      if (typeof val !== 'number') continue;
      const lowerKey = key.toLowerCase();
      if (targetFields.size > 0 ? !targetFields.has(lowerKey) : SKIP_NOISE_KEYS.has(lowerKey)) {
        continue;
      }
      copy[key] = null;
    }
    return copy;
  }
  return null;
}

export function triggerNodeMessage(
  flow: NRFlow,
  sourceNodeId: string,
  callbacks: ExecutionCallbacks,
  overridePayload?: unknown
): void {
  const sourceNode = flow.nodes.find((n) => n.id === sourceNodeId);
  if (!sourceNode) return;
  callbacks.onNodeRun?.(sourceNode.id, Date.now());

  let payload: unknown;
  try {
    if (overridePayload !== undefined) {
      payload = overridePayload;
    } else {
      payload = parseTypedValue(sourceNode.payload, sourceNode.payloadType ?? 'json');
    }
  } catch (err) {
    callbacks.onStatus(sourceNode.id, {
      text: 'خطای JSON',
      tone: 'error',
      updatedAt: Date.now(),
    });
    callbacks.onDebug({
      id: makeMsgId(),
      timestamp: nowTime(),
      flowId: flow.id,
      nodeId: sourceNode.id,
      nodeName: sourceNode.name || sourceNode.type,
      nodeType: sourceNode.type,
      topic: sourceNode.topic || sourceNode.mqttTopic || '',
      msg: { _msgid: makeMsgId(), topic: '', payload: sourceNode.payload },
      property: 'payload',
      level: 'error',
      errorText: err instanceof Error ? err.message : 'خطا در خواندن ورودی',
    });
    return;
  }

  const topic = sourceNode.topic || sourceNode.mqttTopic || '';
  const targetFields = parseTargetFields(sourceNode.noiseFields);
  const errorRatePct = Math.max(0, Math.min(100, Number(sourceNode.errorRatePct ?? 0)));
  const errorMode = sourceNode.errorMode ?? 'drop';
  const noiseEnabled = Boolean(sourceNode.noiseEnabled);
  const noiseStdDev = Math.max(0, Math.min(100, Number(sourceNode.noiseStdDev ?? 0)));
  const noiseDistribution = sourceNode.noiseDistribution === 'uniform' ? 'uniform' : 'gaussian';

  let simulatedError: string | null = null;
  let noiseApplied = false;

  if (overridePayload === undefined && errorRatePct > 0 && Math.random() * 100 < errorRatePct) {
    simulatedError = errorMode;
    if (errorMode === 'drop') {
      callbacks.onStatus(sourceNode.id, {
        text: 'قطع بسته',
        tone: 'error',
        updatedAt: Date.now(),
      });
      callbacks.onDebug({
        id: makeMsgId(),
        timestamp: nowTime(),
        flowId: flow.id,
        nodeId: sourceNode.id,
        nodeName: sourceNode.name || sourceNode.type,
        nodeType: sourceNode.type,
        topic,
        msg: {
          _msgid: makeMsgId(),
          topic,
          payload: null,
          sensorMeta: { simulated: true, error: 'packet_drop' },
        },
        property: 'payload',
        level: 'warn',
        errorText: `خطای تصادفی شبیه‌سازی‌شده (${errorRatePct}%): بسته داده حسگر از دست رفت (Packet Drop)`,
      });
      return;
    }
    if (errorMode === 'null') {
      payload = applyNullToPayload(payload, targetFields);
    } else if (errorMode === 'spike') {
      payload = applySpikeToPayload(payload, targetFields);
    } else if (errorMode === 'corrupt') {
      payload = 'ERR_CHECKSUM_FAIL';
    }
  } else if (overridePayload === undefined && noiseEnabled && noiseStdDev > 0) {
    const result = applyNoiseToPayload(payload, noiseStdDev, noiseDistribution, targetFields);
    payload = result.payload;
    noiseApplied = result.applied;
  }

  const msg: NRMessage = {
    _msgid: makeMsgId(),
    topic,
    payload,
  };

  if (simulatedError || noiseApplied) {
    msg.sensorMeta = {
      simulated: true,
      ...(simulatedError ? { error: simulatedError } : {}),
      ...(noiseApplied
        ? { noiseApplied: true, distribution: noiseDistribution, stdDev: noiseStdDev }
        : {}),
    };
  }

  if (simulatedError === 'null') {
    callbacks.onStatus(sourceNode.id, {
      text: 'خطای null',
      tone: 'warn',
      updatedAt: Date.now(),
    });
    callbacks.onDebug({
      id: makeMsgId(),
      timestamp: nowTime(),
      flowId: flow.id,
      nodeId: sourceNode.id,
      nodeName: sourceNode.name || sourceNode.type,
      nodeType: sourceNode.type,
      topic,
      msg: cloneMessage(msg),
      property: 'payload',
      level: 'warn',
      errorText: `خطای تصادفی شبیه‌سازی‌شده (${errorRatePct}%): مقدار حسگر null ارسال شد`,
    });
  } else if (simulatedError === 'spike') {
    callbacks.onStatus(sourceNode.id, {
      text: 'جهش ناگهانی',
      tone: 'warn',
      updatedAt: Date.now(),
    });
    callbacks.onDebug({
      id: makeMsgId(),
      timestamp: nowTime(),
      flowId: flow.id,
      nodeId: sourceNode.id,
      nodeName: sourceNode.name || sourceNode.type,
      nodeType: sourceNode.type,
      topic,
      msg: cloneMessage(msg),
      property: 'payload',
      level: 'warn',
      errorText: `خطای تصادفی شبیه‌سازی‌شده (${errorRatePct}%): جهش ناگهانی (Outlier Spike) در داده حسگر`,
    });
  } else if (simulatedError === 'corrupt') {
    callbacks.onStatus(sourceNode.id, {
      text: 'داده مخدوش',
      tone: 'error',
      updatedAt: Date.now(),
    });
    callbacks.onDebug({
      id: makeMsgId(),
      timestamp: nowTime(),
      flowId: flow.id,
      nodeId: sourceNode.id,
      nodeName: sourceNode.name || sourceNode.type,
      nodeType: sourceNode.type,
      topic,
      msg: cloneMessage(msg),
      property: 'payload',
      level: 'error',
      errorText: `خطای تصادفی شبیه‌سازی‌شده (${errorRatePct}%): بسته مخدوش (ERR_CHECKSUM_FAIL) ارسال شد`,
    });
  } else {
    callbacks.onStatus(sourceNode.id, {
      text: noiseApplied ? `ارسال (±${noiseStdDev})` : 'ارسال شد',
      tone: 'ok',
      updatedAt: Date.now(),
    });
  }

  sendFromNode(flow, sourceNode, 0, msg, callbacks, 0);
}

function sendFromNode(
  flow: NRFlow,
  node: NRNode,
  portIndex: number,
  msg: NRMessage,
  callbacks: ExecutionCallbacks,
  depth: number
): void {
  if (depth > MAX_DEPTH) {
    callbacks.onDebug({
      id: makeMsgId(),
      timestamp: nowTime(),
      flowId: flow.id,
      nodeId: node.id,
      nodeName: node.name || node.type,
      nodeType: node.type,
      topic: msg.topic,
      msg,
      property: 'payload',
      level: 'warn',
      errorText: 'حلقه بیش از حد طولانی متوقف شد (Max depth reached)',
    });
    return;
  }

  const targets = node.wires?.[portIndex] ?? [];
  targets.forEach((targetId) => {
    const targetNode = flow.nodes.find((n) => n.id === targetId);
    if (!targetNode) return;
    callbacks.onPulse(node.id, portIndex, targetId);
    const cloned = cloneMessage(msg);
    const timer = window.setTimeout(() => {
      processNode(flow, targetNode, cloned, callbacks, depth + 1);
    }, 180);
    callbacks.registerTimer(timer);
  });
}

export interface StreamHelperApi {
  window: (value: number, size?: number, key?: string) => number[];
  avg: (values: number[]) => number;
  min: (values: number[]) => number;
  max: (values: number[]) => number;
  clamp: (value: number, min: number, max: number) => number;
  round: (value: number, digits?: number) => number;
  rate: (value: number, key?: string) => number;
  count: (key?: string) => number;
}

export function createStreamHelpers(
  getCtx: (k: string) => unknown,
  setCtx: (k: string, v: unknown) => void
): StreamHelperApi {
  return {
    window: (value: number, size = 5, key = '__win') => {
      const cap = Math.max(1, Math.min(200, Math.round(size)));
      const prev = getCtx(key);
      const list = Array.isArray(prev) ? prev.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)) : [];
      const next = Number.isFinite(value) ? [...list, value].slice(-cap) : list;
      setCtx(key, next);
      return next;
    },
    avg: (values: number[]) => {
      const valid = Array.isArray(values) ? values.filter((n) => typeof n === 'number' && Number.isFinite(n)) : [];
      if (valid.length === 0) return 0;
      return valid.reduce((sum, n) => sum + n, 0) / valid.length;
    },
    min: (values: number[]) => {
      const valid = Array.isArray(values) ? values.filter((n) => typeof n === 'number' && Number.isFinite(n)) : [];
      return valid.length === 0 ? 0 : Math.min(...valid);
    },
    max: (values: number[]) => {
      const valid = Array.isArray(values) ? values.filter((n) => typeof n === 'number' && Number.isFinite(n)) : [];
      return valid.length === 0 ? 0 : Math.max(...valid);
    },
    clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)),
    round: (value: number, digits = 2) => {
      if (!Number.isFinite(value)) return 0;
      const factor = Math.pow(10, Math.max(0, Math.min(6, Math.round(digits))));
      return Math.round(value * factor) / factor;
    },
    rate: (value: number, key = '__lastVal') => {
      const prev = getCtx(key);
      setCtx(key, value);
      if (typeof prev !== 'number' || !Number.isFinite(prev) || !Number.isFinite(value)) return 0;
      return value - prev;
    },
    count: (key = '__count') => {
      const prev = Number(getCtx(key) ?? 0);
      const next = Number.isFinite(prev) ? prev + 1 : 1;
      setCtx(key, next);
      return next;
    },
  };
}

function processNode(
  flow: NRFlow,
  node: NRNode,
  msg: NRMessage,
  callbacks: ExecutionCallbacks,
  depth: number
): void {
  callbacks.onNodeRun?.(node.id, Date.now());
  switch (node.type) {
    case 'debug': {
      callbacks.onStatus(node.id, {
        text: nowTime(),
        tone: 'ok',
        updatedAt: Date.now(),
      });
      callbacks.onDebug({
        id: makeMsgId(),
        timestamp: nowTime(),
        flowId: flow.id,
        nodeId: node.id,
        nodeName: node.name || 'debug',
        nodeType: 'debug',
        topic: msg.topic,
        msg,
        property: node.complete ?? 'payload',
        level: 'info',
      });
      break;
    }

    case 'function':
    case 'custom_function': {
      const isCustom = node.type === 'custom_function';
      const code = node.func ?? 'return msg;';
      const setupCode = (node.setupFunc ?? '').trim();
      const globalMap = GLOBAL_CONTEXT;
      let sentViaApi = false;

      const dispatchOutput = (out: unknown) => {
        if (!out) return;
        if (Array.isArray(out)) {
          out.forEach((portItem, idx) => {
            if (!portItem) return;
            if (Array.isArray(portItem)) {
              portItem.forEach((subMsg) => {
                if (subMsg && typeof subMsg === 'object') {
                  sendFromNode(flow, node, idx, subMsg as NRMessage, callbacks, depth);
                }
              });
            } else if (typeof portItem === 'object') {
              sendFromNode(flow, node, idx, portItem as NRMessage, callbacks, depth);
            }
          });
        } else if (typeof out === 'object') {
          sendFromNode(flow, node, 0, out as NRMessage, callbacks, depth);
        }
      };

      const nodeApi = {
        status: (info: string | { text?: string; fill?: string }) => {
          const text = typeof info === 'string' ? info : info?.text ?? '';
          const tone =
            typeof info === 'object' && info?.fill === 'red'
              ? 'error'
              : typeof info === 'object' && info?.fill === 'yellow'
              ? 'warn'
              : 'ok';
          callbacks.onStatus(node.id, { text, tone, updatedAt: Date.now() });
        },
        send: (out: unknown) => {
          sentViaApi = true;
          dispatchOutput(out);
        },
        warn: (text: unknown) => {
          callbacks.onDebug({
            id: makeMsgId(),
            timestamp: nowTime(),
            flowId: flow.id,
            nodeId: node.id,
            nodeName: node.name || node.type,
            nodeType: node.type,
            topic: msg.topic,
            msg,
            property: 'payload',
            level: 'warn',
            errorText: String(text),
          });
        },
        error: (text: unknown) => {
          callbacks.onDebug({
            id: makeMsgId(),
            timestamp: nowTime(),
            flowId: flow.id,
            nodeId: node.id,
            nodeName: node.name || node.type,
            nodeType: node.type,
            topic: msg.topic,
            msg,
            property: 'payload',
            level: 'error',
            errorText: String(text),
          });
        },
        log: (text: unknown) => {
          callbacks.onDebug({
            id: makeMsgId(),
            timestamp: nowTime(),
            flowId: flow.id,
            nodeId: node.id,
            nodeName: node.name || node.type,
            nodeType: node.type,
            topic: msg.topic,
            msg: { _msgid: msg._msgid, topic: msg.topic, payload: text },
            property: 'payload',
            level: 'info',
          });
        },
      };

      const ctxPrefix = `${flow.id}:node:${node.id}:`;
      const contextApi = {
        get: (key: string) => callbacks.flowContext.get(`${ctxPrefix}${key}`),
        set: (key: string, val: unknown) => callbacks.flowContext.set(`${ctxPrefix}${key}`, val),
      };

      const flowApi = {
        get: (key: string) => callbacks.flowContext.get(`${flow.id}:${key}`),
        set: (key: string, val: unknown) => callbacks.flowContext.set(`${flow.id}:${key}`, val),
      };

      const globalApi = {
        get: (key: string) => globalMap.get(key),
        set: (key: string, val: unknown) => globalMap.set(key, val),
      };

      const streamApi = createStreamHelpers(contextApi.get, contextApi.set);

      try {
        if (isCustom && setupCode) {
          const initFlagKey = `${ctxPrefix}__setupSignature`;
          if (callbacks.flowContext.get(initFlagKey) !== setupCode) {
            const initFn = new Function('context', 'node', 'flow', 'global', 'stream', setupCode);
            initFn(contextApi, nodeApi, flowApi, globalApi, streamApi);
            callbacks.flowContext.set(initFlagKey, setupCode);
          }
        }

        const fn = isCustom
          ? new Function('msg', 'node', 'context', 'flow', 'global', 'stream', code)
          : new Function('msg', 'node', 'flow', 'global', code);
        const result = isCustom
          ? fn(msg, nodeApi, contextApi, flowApi, globalApi, streamApi)
          : fn(msg, nodeApi, flowApi, globalApi);

        if (result !== undefined && result !== null) {
          dispatchOutput(result);
        } else if (!sentViaApi) {
          callbacks.onStatus(node.id, { text: 'بدون خروجی', tone: 'neutral', updatedAt: Date.now() });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'خطای اجرای تابع';
        callbacks.onStatus(node.id, { text: 'خطا', tone: 'error', updatedAt: Date.now() });
        callbacks.onDebug({
          id: makeMsgId(),
          timestamp: nowTime(),
          flowId: flow.id,
          nodeId: node.id,
          nodeName: node.name || node.type,
          nodeType: node.type,
          topic: msg.topic,
          msg,
          property: 'payload',
          level: 'error',
          errorText: message,
        });
      }
      break;
    }

    case 'switch': {
      const property = node.property || 'payload';
      const actual = getByPath(msg as Record<string, unknown>, property);
      const rules = node.rules ?? [];
      let matchedAny = false;
      rules.forEach((rule, index) => {
        if (rule.t === 'else' && matchedAny) return;
        if (evaluateSwitchRule(actual, rule)) {
          matchedAny = true;
          callbacks.onStatus(node.id, {
            text: `مسیر ${index + 1}`,
            tone: 'ok',
            updatedAt: Date.now(),
          });
          sendFromNode(flow, node, index, msg, callbacks, depth);
        }
      });
      if (!matchedAny) {
        callbacks.onStatus(node.id, {
          text: 'عدم تطابق',
          tone: 'neutral',
          updatedAt: Date.now(),
        });
      }
      break;
    }

    case 'change': {
      const rules = node.changeRules ?? [];
      try {
        for (const rule of rules) {
          if (!rule.p.trim()) continue;
          if (rule.t === 'delete') {
            deleteByPath(msg as Record<string, unknown>, rule.p);
          } else {
            const val = parseTypedValue(rule.to, rule.tot);
            setByPath(msg as Record<string, unknown>, rule.p, val);
          }
        }
        callbacks.onStatus(node.id, { text: `${rules.length} قانون`, tone: 'ok', updatedAt: Date.now() });
        sendFromNode(flow, node, 0, msg, callbacks, depth);
      } catch (err) {
        callbacks.onStatus(node.id, { text: 'خطا', tone: 'error', updatedAt: Date.now() });
        callbacks.onDebug({
          id: makeMsgId(),
          timestamp: nowTime(),
          flowId: flow.id,
          nodeId: node.id,
          nodeName: node.name || 'change',
          nodeType: 'change',
          topic: msg.topic,
          msg,
          property: 'payload',
          level: 'error',
          errorText: err instanceof Error ? err.message : 'خطای تغییر مقدار',
        });
      }
      break;
    }

    case 'template': {
      const rendered = renderTemplate(node.template ?? '{{payload}}', msg);
      msg.payload = rendered;
      callbacks.onStatus(node.id, { text: 'قالب‌بندی شد', tone: 'ok', updatedAt: Date.now() });
      sendFromNode(flow, node, 0, msg, callbacks, depth);
      break;
    }

    case 'delay': {
      const ms = Math.max(0, Math.min(10000, Number(node.timeoutMs ?? 500)));
      callbacks.onStatus(node.id, { text: `${ms}ms`, tone: 'warn', updatedAt: Date.now() });
      const timer = window.setTimeout(() => {
        callbacks.onStatus(node.id, { text: 'ارسال شد', tone: 'ok', updatedAt: Date.now() });
        sendFromNode(flow, node, 0, msg, callbacks, depth);
      }, ms);
      callbacks.registerTimer(timer);
      break;
    }

    case 'ui_gauge': {
      const num = extractNumericValue(msg.payload);
      const displayVal = num ?? 0;
      callbacks.onStatus(node.id, {
        text: `${displayVal}${node.unit ?? ''}`,
        tone: 'ok',
        updatedAt: Date.now(),
      });
      callbacks.onDashboardUpdate({
        nodeId: node.id,
        flowId: flow.id,
        type: 'ui_gauge',
        label: node.label || node.name || 'Gauge',
        group: node.group || 'عمومی',
        unit: node.unit ?? '',
        min: node.min ?? 0,
        max: node.max ?? 100,
        value: displayVal,
        updatedAt: nowTime(),
        numericValue: num,
      });
      break;
    }

    case 'ui_text': {
      const textVal =
        typeof msg.payload === 'object' ? JSON.stringify(msg.payload) : String(msg.payload ?? '');
      callbacks.onStatus(node.id, {
        text: textVal.slice(0, 18),
        tone: 'ok',
        updatedAt: Date.now(),
      });
      callbacks.onDashboardUpdate({
        nodeId: node.id,
        flowId: flow.id,
        type: 'ui_text',
        label: node.label || node.name || 'Text',
        group: node.group || 'عمومی',
        value: msg.payload,
        updatedAt: nowTime(),
        numericValue: null,
      });
      break;
    }

    case 'ui_switch': {
      const on = Boolean(
        typeof msg.payload === 'string'
          ? msg.payload.toLowerCase() === 'true' || msg.payload === '1' || msg.payload === 'on'
          : msg.payload
      );
      callbacks.onStatus(node.id, {
        text: on ? node.onLabel || 'روشن' : node.offLabel || 'خاموش',
        tone: on ? 'ok' : 'neutral',
        updatedAt: Date.now(),
      });
      callbacks.onDashboardUpdate({
        nodeId: node.id,
        flowId: flow.id,
        type: 'ui_switch',
        label: node.label || node.name || 'Switch',
        group: node.group || 'کنترل',
        value: on,
        updatedAt: nowTime(),
        numericValue: on ? 1 : 0,
      });
      break;
    }

    case 'ui_chart': {
      const num = extractNumericValue(msg.payload);
      if (num === null) {
        callbacks.onStatus(node.id, {
          text: 'مقدار عددی نیست',
          tone: 'warn',
          updatedAt: Date.now(),
        });
        break;
      }
      callbacks.onStatus(node.id, {
        text: `${num}${node.unit ?? ''}`,
        tone: 'ok',
        updatedAt: Date.now(),
      });
      callbacks.onDashboardUpdate({
        nodeId: node.id,
        flowId: flow.id,
        type: 'ui_chart',
        label: node.label || node.name || 'Chart',
        group: node.group || 'عمومی',
        unit: node.unit ?? '',
        maxPoints: node.maxPoints ?? 20,
        chartColor: node.chartColor ?? '#0D9488',
        value: num,
        updatedAt: nowTime(),
        numericValue: num,
      });
      break;
    }

    case 'ui_table': {
      const time = nowTime();
      const normalizedData: Record<string, unknown> =
        msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload)
          ? (msg.payload as Record<string, unknown>)
          : { value: msg.payload };

      const row: TableRowEntry = {
        id: makeMsgId(),
        time,
        topic: msg.topic || '',
        data: normalizedData,
      };

      callbacks.onStatus(node.id, {
        text: `ثبت شد (${time})`,
        tone: 'ok',
        updatedAt: Date.now(),
      });
      callbacks.onDashboardUpdate({
        nodeId: node.id,
        flowId: flow.id,
        type: 'ui_table',
        label: node.label || node.name || 'Table',
        group: node.group || 'عمومی',
        maxRows: node.maxRows ?? 30,
        value: msg.payload,
        updatedAt: time,
        numericValue: null,
        tableRow: row,
      });
      break;
    }

    case 'ui_env_chart': {
      const rec =
        msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload)
          ? (msg.payload as Record<string, unknown>)
          : null;
      const rawTemp = rec ? (rec.temp ?? rec.temperature) : extractNumericValue(msg.payload);
      const rawHum = rec ? (rec.humidity ?? rec.hum) : undefined;
      const temp = Number(rawTemp);
      const humidity = Number(rawHum);

      if (!Number.isFinite(temp) && !Number.isFinite(humidity)) {
        callbacks.onStatus(node.id, {
          text: 'داده دما/رطوبت یافت نشد',
          tone: 'warn',
          updatedAt: Date.now(),
        });
        break;
      }

      const safeTemp = Number.isFinite(temp) ? Number(temp.toFixed(1)) : 0;
      const safeHum = Number.isFinite(humidity) ? Number(humidity.toFixed(1)) : 0;
      const time = nowTime();

      callbacks.onStatus(node.id, {
        text: `${safeTemp}°C · ${safeHum}%`,
        tone: 'ok',
        updatedAt: Date.now(),
      });
      callbacks.onDashboardUpdate({
        nodeId: node.id,
        flowId: flow.id,
        type: 'ui_env_chart',
        label: node.label || node.name || 'دما و رطوبت',
        group: node.group || 'پایش محیط',
        maxPoints: node.maxPoints ?? 24,
        value: { temp: safeTemp, humidity: safeHum },
        updatedAt: time,
        numericValue: null,
        envPoint: { time, temp: safeTemp, humidity: safeHum },
      });
      break;
    }

    default:
      sendFromNode(flow, node, 0, msg, callbacks, depth);
  }
}
