import { getByPath, parseTypedValue, triggerNodeMessage } from './flowEngine';
import {
  isDashboardWidgetNode,
  isSensorSourceNode,
  type DebugEntry,
  type NRFlow,
  type NRMessage,
  type NRNode,
} from '../types/nodered';

export type AssertionOperator = 'none' | 'contains' | 'eq' | 'gt' | 'lt' | 'exists';

export interface FlowAssertionConfig {
  operator: AssertionOperator;
  path: string;
  expected: string;
}

export interface FlowTestOptions {
  flow: NRFlow;
  sourceNodeId: string;
  /** Specific output node ID, or 'all' to verify every reachable output node */
  targetNodeId: string | 'all';
  /** Optional custom JSON/text payload overriding the input node value */
  customPayloadRaw?: string;
  /** When true, bypasses simulated sensor noise and random packet drops */
  deterministic?: boolean;
  /** Optional assertion verified against delivered output message(s) */
  assertion?: FlowAssertionConfig;
  signal?: AbortSignal;
}

export interface TestCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface OutputDeliveryRecord {
  nodeId: string;
  nodeName: string;
  nodeType: string;
  delivered: boolean;
  count: number;
  lastPayload?: unknown;
  lastMessage?: NRMessage;
  deliveredAtMs?: number;
}

export interface FlowTestResult {
  id: string;
  flowId: string;
  flowLabel: string;
  sourceNodeId: string;
  sourceNodeName: string;
  targetMode: string | 'all';
  status: 'pass' | 'warn' | 'fail';
  startedAt: number;
  durationMs: number;
  pathVisited: Array<{ id: string; name: string; type: string }>;
  outputs: OutputDeliveryRecord[];
  checks: TestCheckItem[];
  errors: string[];
  warnings: string[];
  totalMessagesDelivered: number;
}

export function isFlowOutputNode(node: NRNode): boolean {
  return node.type === 'debug' || isDashboardWidgetNode(node);
}

export function getFlowInputNodes(flow: NRFlow): NRNode[] {
  return flow.nodes.filter((n) => isSensorSourceNode(n));
}

export function getFlowOutputNodes(flow: NRFlow): NRNode[] {
  return flow.nodes.filter((n) => isFlowOutputNode(n));
}

export function getReachableNodeIds(flow: NRFlow, startNodeId: string): Set<string> {
  const nodeMap = new Map(flow.nodes.map((n) => [n.id, n]));
  const visited = new Set<string>();
  const queue: string[] = [startNodeId];
  visited.add(startNodeId);

  while (queue.length > 0) {
    const curId = queue.shift()!;
    const node = nodeMap.get(curId);
    if (!node) continue;
    for (const targets of node.wires ?? []) {
      for (const nextId of targets) {
        if (!visited.has(nextId) && nodeMap.has(nextId)) {
          visited.add(nextId);
          queue.push(nextId);
        }
      }
    }
  }
  return visited;
}

function estimateMaxDelayMs(flow: NRFlow, reachableIds: Set<string>): number {
  let totalDelay = 0;
  let maxDepthHops = 0;
  for (const node of flow.nodes) {
    if (!reachableIds.has(node.id)) continue;
    maxDepthHops += 1;
    if (node.type === 'delay') {
      totalDelay += Math.max(0, Math.min(10000, Number(node.timeoutMs ?? 500)));
    }
  }
  const hopBudget = Math.min(maxDepthHops, 12) * 260;
  return Math.max(900, Math.min(12000, totalDelay + hopBudget + 500));
}

function safeFormatShort(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return value.length > 80 ? `${value.slice(0, 80)}…` : value;
  try {
    const json = JSON.stringify(value);
    return json.length > 80 ? `${json.slice(0, 80)}…` : json;
  } catch {
    return String(value);
  }
}

function evaluateAssertion(
  records: OutputDeliveryRecord[],
  assertion: FlowAssertionConfig
): TestCheckItem | null {
  if (assertion.operator === 'none') return null;

  const delivered = records.filter((r) => r.delivered);
  if (delivered.length === 0) {
    return {
      id: 'assertion',
      label: 'بررسی شرط محتوای خروجی',
      status: 'fail',
      detail: 'هیچ پیامی به نود خروجی نرسید تا مقدار آن بررسی شود.',
    };
  }

  const path = assertion.path.trim() || 'payload';
  const expectedRaw = assertion.expected.trim();

  for (const rec of delivered) {
    const container: Record<string, unknown> = rec.lastMessage
      ? (rec.lastMessage as Record<string, unknown>)
      : { payload: rec.lastPayload };
    const actual = getByPath(container, path);

    switch (assertion.operator) {
      case 'exists':
        if (actual !== undefined && actual !== null) {
          return {
            id: 'assertion',
            label: 'بررسی شرط محتوای خروجی',
            status: 'pass',
            detail: `فیلد «${path}» در «${rec.nodeName}» وجود دارد (${safeFormatShort(actual)}).`,
          };
        }
        break;
      case 'contains': {
        const text = typeof actual === 'string' ? actual : safeFormatShort(actual);
        if (text.toLowerCase().includes(expectedRaw.toLowerCase())) {
          return {
            id: 'assertion',
            label: 'بررسی شرط محتوای خروجی',
            status: 'pass',
            detail: `مقدار «${path}» شامل «${expectedRaw}» است (${safeFormatShort(actual)}).`,
          };
        }
        break;
      }
      case 'eq': {
        const numActual = Number(actual);
        const numExp = Number(expectedRaw);
        const matches =
          expectedRaw !== '' && Number.isFinite(numActual) && Number.isFinite(numExp)
            ? numActual === numExp
            : String(actual) === expectedRaw;
        if (matches) {
          return {
            id: 'assertion',
            label: 'بررسی شرط محتوای خروجی',
            status: 'pass',
            detail: `مقدار «${path}» برابر با «${expectedRaw}» است.`,
          };
        }
        break;
      }
      case 'gt': {
        if (Number(actual) > Number(expectedRaw)) {
          return {
            id: 'assertion',
            label: 'بررسی شرط محتوای خروجی',
            status: 'pass',
            detail: `مقدار «${path}» (${String(actual)}) بزرگ‌تر از ${expectedRaw} است.`,
          };
        }
        break;
      }
      case 'lt': {
        if (Number(actual) < Number(expectedRaw)) {
          return {
            id: 'assertion',
            label: 'بررسی شرط محتوای خروجی',
            status: 'pass',
            detail: `مقدار «${path}» (${String(actual)}) کوچک‌تر از ${expectedRaw} است.`,
          };
        }
        break;
      }
    }
  }

  return {
    id: 'assertion',
    label: 'بررسی شرط محتوای خروجی',
    status: 'fail',
    detail: `شرط (${path} ${assertion.operator} ${expectedRaw || ''}) روی خروجی‌های دریافت‌شده برقرار نشد.`,
  };
}

function parseCustomPayload(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    if (trimmed === 'true') return true;
    if (trimmed === 'false') return false;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum)) return asNum;
    return raw;
  }
}

export function runFlowTest(options: FlowTestOptions): Promise<FlowTestResult> {
  const {
    flow,
    sourceNodeId,
    targetNodeId,
    customPayloadRaw,
    deterministic = true,
    assertion,
    signal,
  } = options;

  const startedAt = Date.now();
  const nodeMap = new Map(flow.nodes.map((n) => [n.id, n]));
  const sourceNode = nodeMap.get(sourceNodeId);
  const runId = `test-${startedAt.toString(36)}-${Math.random().toString(16).slice(2, 6)}`;

  if (!sourceNode) {
    return Promise.resolve({
      id: runId,
      flowId: flow.id,
      flowLabel: flow.label,
      sourceNodeId,
      sourceNodeName: 'نامشخص',
      targetMode: targetNodeId,
      status: 'fail',
      startedAt,
      durationMs: 0,
      pathVisited: [],
      outputs: [],
      checks: [
        {
          id: 'input-exists',
          label: 'وجود نود ورودی',
          status: 'fail',
          detail: 'نود ورودی انتخاب‌شده در این جریان پیدا نشد.',
        },
      ],
      errors: ['نود ورودی معتبر نیست.'],
      warnings: [],
      totalMessagesDelivered: 0,
    });
  }

  const reachableIds = getReachableNodeIds(flow, sourceNode.id);
  const allOutputs = getFlowOutputNodes(flow);
  const expectedOutputNodes: NRNode[] =
    targetNodeId === 'all'
      ? allOutputs.filter((n) => reachableIds.has(n.id))
      : nodeMap.get(targetNodeId)
      ? [nodeMap.get(targetNodeId)!]
      : [];

  // Resolve override payload for deterministic runs
  let overridePayload: unknown = undefined;
  let inputParseError: string | null = null;

  if (customPayloadRaw !== undefined && customPayloadRaw.trim().length > 0) {
    overridePayload = parseCustomPayload(customPayloadRaw);
  } else if (deterministic) {
    try {
      overridePayload = parseTypedValue(sourceNode.payload, sourceNode.payloadType ?? 'json');
    } catch (err) {
      inputParseError = err instanceof Error ? err.message : 'ساختار داده ورودی نامعتبر است';
    }
  }

  if (inputParseError) {
    return Promise.resolve({
      id: runId,
      flowId: flow.id,
      flowLabel: flow.label,
      sourceNodeId: sourceNode.id,
      sourceNodeName: sourceNode.name || sourceNode.type,
      targetMode: targetNodeId,
      status: 'fail',
      startedAt,
      durationMs: Date.now() - startedAt,
      pathVisited: [{ id: sourceNode.id, name: sourceNode.name || sourceNode.type, type: sourceNode.type }],
      outputs: expectedOutputNodes.map((n) => ({
        nodeId: n.id,
        nodeName: n.name || n.label || n.type,
        nodeType: n.type,
        delivered: false,
        count: 0,
      })),
      checks: [
        {
          id: 'input-parse',
          label: 'اعتبارسنجی داده ورودی',
          status: 'fail',
          detail: inputParseError,
        },
      ],
      errors: [inputParseError],
      warnings: [],
      totalMessagesDelivered: 0,
    });
  }

  return new Promise<FlowTestResult>((resolve) => {
    const timers: number[] = [];
    const visitedOrder: Array<{ id: string; name: string; type: string }> = [];
    const visitedSet = new Set<string>();
    const deliveries = new Map<string, OutputDeliveryRecord>();
    const errors: string[] = [];
    const warnings: string[] = [];
    let totalMessagesDelivered = 0;
    let lastActivityAt = Date.now();
    let settled = false;

    for (const outNode of expectedOutputNodes) {
      deliveries.set(outNode.id, {
        nodeId: outNode.id,
        nodeName: outNode.name || outNode.label || outNode.type,
        nodeType: outNode.type,
        delivered: false,
        count: 0,
      });
    }

    const recordVisit = (nodeId: string) => {
      if (visitedSet.has(nodeId)) return;
      const node = nodeMap.get(nodeId);
      if (!node) return;
      visitedSet.add(nodeId);
      visitedOrder.push({
        id: node.id,
        name: node.name || node.label || node.type,
        type: node.type,
      });
    };

    const recordDelivery = (nodeId: string, payload: unknown, message?: NRMessage) => {
      const node = nodeMap.get(nodeId);
      if (!node) return;
      totalMessagesDelivered += 1;
      const prev = deliveries.get(nodeId);
      deliveries.set(nodeId, {
        nodeId,
        nodeName: node.name || node.label || node.type,
        nodeType: node.type,
        delivered: true,
        count: (prev?.count ?? 0) + 1,
        lastPayload: payload,
        lastMessage: message ?? prev?.lastMessage,
        deliveredAtMs: Date.now() - startedAt,
      });
    };

    const cleanup = () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.length = 0;
      window.clearInterval(pollId);
      if (signal) {
        signal.removeEventListener('abort', handleAbort);
      }
    };

    const finish = (aborted = false) => {
      if (settled) return;
      settled = true;
      cleanup();

      const durationMs = Date.now() - startedAt;
      const outputRecords = Array.from(deliveries.values());
      const expectedRecords =
        expectedOutputNodes.length > 0
          ? expectedOutputNodes.map((n) => deliveries.get(n.id)!).filter(Boolean)
          : outputRecords;

      const deliveredCount = expectedRecords.filter((r) => r.delivered).length;
      const expectedCount = expectedRecords.length;

      const checks: TestCheckItem[] = [];

      checks.push({
        id: 'input-parse',
        label: 'اعتبارسنجی داده ورودی',
        status: 'pass',
        detail: `پیام از نود «${sourceNode.name || sourceNode.type}» با موفقیت آماده ارسال شد.`,
      });

      const staticallyConnected =
        expectedOutputNodes.length > 0 &&
        expectedOutputNodes.some((n) => reachableIds.has(n.id));
      checks.push({
        id: 'graph-path',
        label: 'اتصال مسیر در گراف جریان',
        status: staticallyConnected ? 'pass' : 'fail',
        detail:
          expectedOutputNodes.length === 0
            ? 'هیچ نود خروجی (debug یا ویجت داشبورد) به این ورودی متصل نیست.'
            : staticallyConnected
            ? `${expectedOutputNodes.filter((n) => reachableIds.has(n.id)).length} نود خروجی از طریق سیم‌کشی قابل دسترسی است.`
            : 'بین نود ورودی و خروجی انتخاب‌شده اتصالی وجود ندارد.',
      });

      if (aborted) {
        warnings.push('اجرای تست پیش از تکمیل متوقف شد.');
      }

      checks.push({
        id: 'delivery',
        label: 'تحویل پیام به نود خروجی',
        status:
          expectedCount === 0
            ? 'fail'
            : deliveredCount === expectedCount
            ? 'pass'
            : deliveredCount > 0
            ? 'warn'
            : 'fail',
        detail:
          expectedCount === 0
            ? 'خروجی مورد انتظاری برای بررسی وجود ندارد.'
            : `${deliveredCount} از ${expectedCount} نود خروجی پیام را دریافت کردند.`,
      });

      checks.push({
        id: 'runtime-errors',
        label: 'عدم بروز خطای زمان اجرا',
        status: errors.length === 0 ? 'pass' : 'fail',
        detail:
          errors.length === 0
            ? 'هیچ خطای اجرایی در مسیر گزارش نشد.'
            : `${errors.length} خطا در حین اجرا ثبت شد.`,
      });

      if (assertion) {
        const assertionResult = evaluateAssertion(expectedRecords, assertion);
        if (assertionResult) checks.push(assertionResult);
      }

      const hasFail = checks.some((c) => c.status === 'fail');
      const hasWarn = checks.some((c) => c.status === 'warn') || warnings.length > 0;
      const finalStatus: FlowTestResult['status'] = hasFail
        ? 'fail'
        : hasWarn
        ? 'warn'
        : 'pass';

      resolve({
        id: runId,
        flowId: flow.id,
        flowLabel: flow.label,
        sourceNodeId: sourceNode.id,
        sourceNodeName: sourceNode.name || sourceNode.type,
        targetMode: targetNodeId,
        status: finalStatus,
        startedAt,
        durationMs,
        pathVisited: visitedOrder,
        outputs: outputRecords,
        checks,
        errors,
        warnings,
        totalMessagesDelivered,
      });
    };

    const handleAbort = () => finish(true);
    if (signal) {
      if (signal.aborted) {
        finish(true);
        return;
      }
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    const maxWaitMs = estimateMaxDelayMs(flow, reachableIds);
    const hasDelayNode = flow.nodes.some((n) => reachableIds.has(n.id) && n.type === 'delay');
    const quietWindowMs = hasDelayNode ? 650 : 420;

    const pollId = window.setInterval(() => {
      const now = Date.now();
      const elapsed = now - startedAt;
      const idle = now - lastActivityAt;

      const allExpectedReached =
        expectedOutputNodes.length > 0 &&
        expectedOutputNodes.every((n) => deliveries.get(n.id)?.delivered);

      if (allExpectedReached && idle >= 300) {
        finish(false);
        return;
      }
      if (idle >= quietWindowMs && elapsed >= 380 && !hasDelayNode) {
        finish(false);
        return;
      }
      if (idle >= quietWindowMs && elapsed >= maxWaitMs - 200) {
        finish(false);
        return;
      }
      if (elapsed >= maxWaitMs) {
        finish(false);
      }
    }, 80);

    triggerNodeMessage(
      flow,
      sourceNode.id,
      {
        flowContext: new Map<string, unknown>(),
        registerTimer: (timerId) => {
          timers.push(timerId);
          lastActivityAt = Date.now();
        },
        onNodeRun: (nId) => {
          lastActivityAt = Date.now();
          recordVisit(nId);
        },
        onPulse: (fromId, _port, toId) => {
          lastActivityAt = Date.now();
          recordVisit(fromId);
          recordVisit(toId);
        },
        onStatus: () => {
          lastActivityAt = Date.now();
        },
        onDebug: (entry: DebugEntry) => {
          lastActivityAt = Date.now();
          recordVisit(entry.nodeId);
          if (entry.level === 'error') {
            errors.push(`${entry.nodeName}: ${entry.errorText || 'خطای نامشخص'}`);
          } else if (entry.level === 'warn' && entry.errorText) {
            warnings.push(`${entry.nodeName}: ${entry.errorText}`);
          }
          if (entry.nodeType === 'debug' && entry.level === 'info') {
            const payload = entry.property === 'full' ? entry.msg : entry.msg.payload;
            recordDelivery(entry.nodeId, payload, entry.msg);
          }
        },
        onDashboardUpdate: (update) => {
          lastActivityAt = Date.now();
          recordVisit(update.nodeId);
          recordDelivery(update.nodeId, update.value, {
            _msgid: `dash-${update.nodeId}`,
            topic: '',
            payload: update.value,
          });
        },
      },
      overridePayload
    );
  });
}

export async function runAllFlowTests(
  flows: NRFlow[],
  signal?: AbortSignal
): Promise<FlowTestResult[]> {
  const results: FlowTestResult[] = [];
  for (const flow of flows) {
    if (signal?.aborted) break;
    const inputs = getFlowInputNodes(flow);
    if (inputs.length === 0) {
      results.push({
        id: `test-empty-${flow.id}-${Date.now().toString(36)}`,
        flowId: flow.id,
        flowLabel: flow.label,
        sourceNodeId: '',
        sourceNodeName: '—',
        targetMode: 'all',
        status: 'fail',
        startedAt: Date.now(),
        durationMs: 0,
        pathVisited: [],
        outputs: [],
        checks: [
          {
            id: 'no-input',
            label: 'وجود نود ورودی',
            status: 'fail',
            detail: 'هیچ نود ورودی (inject، mqtt_in یا sensor_sim) در این جریان تعریف نشده است.',
          },
        ],
        errors: ['نود ورودی در این جریان وجود ندارد.'],
        warnings: [],
        totalMessagesDelivered: 0,
      });
      continue;
    }

    const res = await runFlowTest({
      flow,
      sourceNodeId: inputs[0].id,
      targetNodeId: 'all',
      deterministic: true,
      signal,
    });
    results.push(res);
  }
  return results;
}
