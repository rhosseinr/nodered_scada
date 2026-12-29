import type { FlowExportItem, NRFlow, NRNode, NRNodeType } from '../types/nodered';
import { NODE_CATALOG } from '../data/nodeCatalog';

const TYPE_MAP_FROM_REAL: Record<string, NRNodeType> = {
  inject: 'inject',
  debug: 'debug',
  function: 'function',
  'custom fn': 'custom_function',
  custom_function: 'custom_function',
  switch: 'switch',
  change: 'change',
  template: 'template',
  delay: 'delay',
  'mqtt in': 'mqtt_in',
  mqtt_in: 'mqtt_in',
  'sensor sim': 'sensor_sim',
  sensor_sim: 'sensor_sim',
  ui_gauge: 'ui_gauge',
  ui_text: 'ui_text',
  ui_switch: 'ui_switch',
  ui_chart: 'ui_chart',
  ui_table: 'ui_table',
  ui_env_chart: 'ui_env_chart',
};

const TYPE_MAP_TO_REAL: Record<NRNodeType, string> = {
  inject: 'inject',
  debug: 'debug',
  function: 'function',
  custom_function: 'custom fn',
  switch: 'switch',
  change: 'change',
  template: 'template',
  delay: 'delay',
  mqtt_in: 'mqtt in',
  sensor_sim: 'sensor sim',
  ui_gauge: 'ui_gauge',
  ui_text: 'ui_text',
  ui_switch: 'ui_switch',
  ui_chart: 'ui_chart',
  ui_table: 'ui_table',
  ui_env_chart: 'ui_env_chart',
};

export function exportFlowToNodeRedJson(flow: NRFlow): string {
  const tabItem: FlowExportItem = {
    id: flow.id,
    type: 'tab',
    label: flow.label,
    disabled: false,
    info: flow.description,
  };

  const nodeItems: FlowExportItem[] = flow.nodes.map((n) => {
    const base: FlowExportItem = {
      id: n.id,
      type: TYPE_MAP_TO_REAL[n.type] ?? n.type,
      z: flow.id,
      name: n.name,
      x: Math.round(n.x + 80),
      y: Math.round(n.y + 24),
      wires: n.wires,
    };

    if (n.type === 'inject') {
      base.payload = n.payload ?? '';
      base.payloadType = n.payloadType ?? 'json';
      base.topic = n.topic ?? '';
      base.repeat = n.repeatSec ? String(n.repeatSec) : '';
      if (n.noiseEnabled !== undefined) base.noiseEnabled = n.noiseEnabled;
      if (n.noiseStdDev !== undefined) base.noiseStdDev = n.noiseStdDev;
      if (n.noiseDistribution) base.noiseDistribution = n.noiseDistribution;
      if (n.noiseFields !== undefined) base.noiseFields = n.noiseFields;
      if (n.errorRatePct !== undefined) base.errorRatePct = n.errorRatePct;
      if (n.errorMode) base.errorMode = n.errorMode;
    } else if (n.type === 'mqtt_in' || n.type === 'sensor_sim') {
      base.topic = n.mqttTopic ?? '';
      base.broker = n.broker ?? '';
      base.payload = n.payload ?? '';
      if (n.repeatSec) base.repeat = String(n.repeatSec);
      if (n.noiseEnabled !== undefined) base.noiseEnabled = n.noiseEnabled;
      if (n.noiseStdDev !== undefined) base.noiseStdDev = n.noiseStdDev;
      if (n.noiseDistribution) base.noiseDistribution = n.noiseDistribution;
      if (n.noiseFields !== undefined) base.noiseFields = n.noiseFields;
      if (n.errorRatePct !== undefined) base.errorRatePct = n.errorRatePct;
      if (n.errorMode) base.errorMode = n.errorMode;
    } else if (n.type === 'function' || n.type === 'custom_function') {
      base.func = n.func ?? '';
      base.outputs = n.outputs ?? 1;
      if (n.type === 'custom_function' && n.setupFunc !== undefined) {
        base.setupFunc = n.setupFunc;
      }
    } else if (n.type === 'switch') {
      base.property = n.property ?? 'payload';
      base.propertyType = 'msg';
      base.rules = (n.rules ?? []).map((r) => ({ t: r.t, v: r.v, vt: r.vt }));
    } else if (n.type === 'change') {
      base.rules = (n.changeRules ?? []).map((r) => ({
        t: r.t,
        p: r.p,
        pt: 'msg',
        to: r.to,
        tot: r.tot,
      }));
    } else if (n.type === 'template') {
      base.template = n.template ?? '';
      base.field = 'payload';
      base.fieldType = 'msg';
    } else if (n.type === 'delay') {
      base.timeout = String((n.timeoutMs ?? 500) / 1000);
      base.timeoutUnits = 'milliseconds';
      base.timeoutMs = n.timeoutMs ?? 500;
    } else if (n.type === 'debug') {
      base.complete = n.complete === 'full' ? 'true' : 'payload';
      base.targetType = n.complete === 'full' ? 'full' : 'msg';
    } else if (n.type === 'ui_gauge') {
      base.label = n.label ?? n.name;
      base.units = n.unit ?? '';
      base.min = n.min ?? 0;
      base.max = n.max ?? 100;
      base.group = n.group ?? 'عمومی';
    } else if (n.type === 'ui_text') {
      base.label = n.label ?? n.name;
      base.group = n.group ?? 'عمومی';
    } else if (n.type === 'ui_switch') {
      base.label = n.label ?? n.name;
      base.onvalue = n.onLabel ?? 'روشن';
      base.offvalue = n.offLabel ?? 'خاموش';
      base.group = n.group ?? 'کنترل';
    } else if (n.type === 'ui_chart') {
      base.label = n.label ?? n.name;
      base.units = n.unit ?? '';
      base.group = n.group ?? 'عمومی';
      base.maxPoints = n.maxPoints ?? 20;
      base.colors = [n.chartColor ?? '#0D9488'];
    } else if (n.type === 'ui_table') {
      base.label = n.label ?? n.name;
      base.group = n.group ?? 'عمومی';
      base.maxRows = n.maxRows ?? 30;
    } else if (n.type === 'ui_env_chart') {
      base.label = n.label ?? n.name;
      base.group = n.group ?? 'پایش محیط';
      base.maxPoints = n.maxPoints ?? 24;
    }

    return base;
  });

  return JSON.stringify([tabItem, ...nodeItems], null, 2);
}

export function importNodeRedJson(jsonText: string): { flow?: NRFlow; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { error: 'فرمت JSON معتبر نیست. لطفاً آرایه‌ای از نودهای Node-RED وارد کنید.' };
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { error: 'خروجی JSON باید یک آرایه غیرخالی از نودها باشد.' };
  }

  const items = parsed as FlowExportItem[];
  const tab = items.find((i) => i.type === 'tab');
  const flowId = tab?.id || `flow-${Date.now().toString(36)}`;
  const rawNodes = items.filter((i) => i.type !== 'tab' && typeof i.type === 'string');

  if (rawNodes.length === 0) {
    return { error: 'هیچ نود قابل اجرا در این JSON پیدا نشد.' };
  }

  const nodes: NRNode[] = rawNodes.map((raw, idx) => {
    const mappedType = TYPE_MAP_FROM_REAL[raw.type] ?? 'function';
    const def = NODE_CATALOG[mappedType];
    const x = typeof raw.x === 'number' ? Math.max(20, raw.x - 80) : 60 + (idx % 4) * 230;
    const y = typeof raw.y === 'number' ? Math.max(20, raw.y - 24) : 80 + Math.floor(idx / 4) * 110;
    const node = def.createDefault(flowId, x, y, raw.id || `n-${Date.now()}-${idx}`);

    node.name = typeof raw.name === 'string' && raw.name.trim() ? raw.name : def.labelFa;
    node.wires = Array.isArray(raw.wires)
      ? raw.wires.map((portWires) => (Array.isArray(portWires) ? portWires.map(String) : []))
      : node.wires;

    if (mappedType === 'inject') {
      if (raw.payload !== undefined) node.payload = String(raw.payload);
      if (raw.payloadType === 'json' || raw.payloadType === 'str' || raw.payloadType === 'num' || raw.payloadType === 'bool' || raw.payloadType === 'date') {
        node.payloadType = raw.payloadType;
      }
      if (typeof raw.topic === 'string') node.topic = raw.topic;
      if (typeof raw.noiseEnabled === 'boolean') node.noiseEnabled = raw.noiseEnabled;
      if (typeof raw.noiseStdDev === 'number') node.noiseStdDev = Math.max(0, Math.min(100, raw.noiseStdDev));
      if (raw.noiseDistribution === 'uniform' || raw.noiseDistribution === 'gaussian') {
        node.noiseDistribution = raw.noiseDistribution;
      }
      if (typeof raw.noiseFields === 'string') node.noiseFields = raw.noiseFields;
      if (typeof raw.errorRatePct === 'number') node.errorRatePct = Math.max(0, Math.min(100, raw.errorRatePct));
      if (raw.errorMode === 'drop' || raw.errorMode === 'null' || raw.errorMode === 'spike' || raw.errorMode === 'corrupt') {
        node.errorMode = raw.errorMode;
      }
    } else if (mappedType === 'mqtt_in' || mappedType === 'sensor_sim') {
      if (typeof raw.topic === 'string') node.mqttTopic = raw.topic;
      if (typeof raw.broker === 'string') node.broker = raw.broker;
      if (raw.payload !== undefined) node.payload = String(raw.payload);
      if (raw.repeat !== undefined && !Number.isNaN(Number(raw.repeat))) {
        node.repeatSec = Math.max(0, Math.min(60, Number(raw.repeat)));
      }
      if (typeof raw.noiseEnabled === 'boolean') node.noiseEnabled = raw.noiseEnabled;
      if (typeof raw.noiseStdDev === 'number') node.noiseStdDev = Math.max(0, Math.min(100, raw.noiseStdDev));
      if (raw.noiseDistribution === 'uniform' || raw.noiseDistribution === 'gaussian') {
        node.noiseDistribution = raw.noiseDistribution;
      }
      if (typeof raw.noiseFields === 'string') node.noiseFields = raw.noiseFields;
      if (typeof raw.errorRatePct === 'number') node.errorRatePct = Math.max(0, Math.min(100, raw.errorRatePct));
      if (raw.errorMode === 'drop' || raw.errorMode === 'null' || raw.errorMode === 'spike' || raw.errorMode === 'corrupt') {
        node.errorMode = raw.errorMode;
      }
    } else if (mappedType === 'function' || mappedType === 'custom_function') {
      if (typeof raw.func === 'string') node.func = raw.func;
      if (typeof raw.outputs === 'number' && !Number.isNaN(raw.outputs)) {
        node.outputs = Math.max(1, Math.min(4, Math.round(raw.outputs)));
      }
      if (mappedType === 'custom_function' && typeof raw.setupFunc === 'string') {
        node.setupFunc = raw.setupFunc;
      }
    } else if (mappedType === 'switch') {
      if (typeof raw.property === 'string') node.property = raw.property;
      if (Array.isArray(raw.rules)) {
        node.rules = raw.rules.map((r, rIdx) => {
          const rec = r as Record<string, unknown>;
          return {
            id: `r-${rIdx}`,
            t: (['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'cont', 'else'].includes(String(rec.t))
              ? String(rec.t)
              : 'eq') as 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'cont' | 'else',
            v: rec.v !== undefined ? String(rec.v) : '',
            vt: (['str', 'num', 'bool'].includes(String(rec.vt)) ? String(rec.vt) : 'str') as
              | 'str'
              | 'num'
              | 'bool',
          };
        });
      }
    } else if (mappedType === 'change' && Array.isArray(raw.rules)) {
      node.changeRules = raw.rules.map((r, cIdx) => {
        const rec = r as Record<string, unknown>;
        return {
          id: `c-${cIdx}`,
          t: rec.t === 'delete' ? 'delete' : 'set',
          p: String(rec.p ?? 'payload'),
          to: String(rec.to ?? ''),
          tot: (['str', 'num', 'bool', 'json'].includes(String(rec.tot)) ? String(rec.tot) : 'str') as
            | 'str'
            | 'num'
            | 'bool'
            | 'json',
        };
      });
    } else if (mappedType === 'template' && typeof raw.template === 'string') {
      node.template = raw.template;
    } else if (mappedType === 'delay') {
      if (typeof raw.timeoutMs === 'number') node.timeoutMs = raw.timeoutMs;
      else if (raw.timeout !== undefined) {
        const n = Number(raw.timeout);
        if (!Number.isNaN(n)) node.timeoutMs = n < 20 ? n * 1000 : n;
      }
    } else if (mappedType === 'debug') {
      node.complete = raw.complete === 'true' || raw.targetType === 'full' ? 'full' : 'payload';
    } else if (mappedType === 'ui_gauge') {
      if (typeof raw.label === 'string') node.label = raw.label;
      if (typeof raw.units === 'string') node.unit = raw.units;
      if (typeof raw.min === 'number') node.min = raw.min;
      if (typeof raw.max === 'number') node.max = raw.max;
      if (typeof raw.group === 'string') node.group = raw.group;
    } else if (mappedType === 'ui_text') {
      if (typeof raw.label === 'string') node.label = raw.label;
      if (typeof raw.group === 'string') node.group = raw.group;
    } else if (mappedType === 'ui_switch') {
      if (typeof raw.label === 'string') node.label = raw.label;
      if (typeof raw.onvalue === 'string') node.onLabel = raw.onvalue;
      if (typeof raw.offvalue === 'string') node.offLabel = raw.offvalue;
      if (typeof raw.group === 'string') node.group = raw.group;
    } else if (mappedType === 'ui_chart') {
      if (typeof raw.label === 'string') node.label = raw.label;
      if (typeof raw.units === 'string') node.unit = raw.units;
      if (typeof raw.group === 'string') node.group = raw.group;
      if (typeof raw.maxPoints === 'number') node.maxPoints = raw.maxPoints;
      if (Array.isArray(raw.colors) && typeof raw.colors[0] === 'string') {
        node.chartColor = raw.colors[0];
      }
    } else if (mappedType === 'ui_table') {
      if (typeof raw.label === 'string') node.label = raw.label;
      if (typeof raw.group === 'string') node.group = raw.group;
      if (typeof raw.maxRows === 'number') node.maxRows = raw.maxRows;
    } else if (mappedType === 'ui_env_chart') {
      if (typeof raw.label === 'string') node.label = raw.label;
      if (typeof raw.group === 'string') node.group = raw.group;
      if (typeof raw.maxPoints === 'number') node.maxPoints = raw.maxPoints;
    }

    return node;
  });

  return {
    flow: {
      id: flowId,
      label: typeof tab?.label === 'string' && tab.label.trim() ? tab.label : 'جریان واردشده',
      description: typeof tab?.info === 'string' ? tab.info : 'واردشده از خروجی JSON سازگار با Node-RED',
      nodes,
    },
  };
}
