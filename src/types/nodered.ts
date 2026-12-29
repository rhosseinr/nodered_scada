export type NRNodeType =
  | 'inject'
  | 'debug'
  | 'function'
  | 'switch'
  | 'change'
  | 'template'
  | 'delay'
  | 'mqtt_in'
  | 'ui_gauge'
  | 'ui_text'
  | 'ui_switch'
  | 'ui_chart'
  | 'ui_table'
  | 'ui_env_chart';

export type NRNodeCategory = 'common' | 'function' | 'network' | 'dashboard';

export type PayloadType = 'json' | 'str' | 'num' | 'bool' | 'date';

export interface SwitchRule {
  id: string;
  t: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'cont' | 'else';
  v: string;
  vt: 'str' | 'num' | 'bool';
}

export interface ChangeRule {
  id: string;
  t: 'set' | 'delete';
  p: string;
  to: string;
  tot: 'str' | 'num' | 'bool' | 'json';
}

export interface NRNode {
  id: string;
  type: NRNodeType;
  z: string; // Flow ID (matches real Node-RED schema)
  name: string;
  x: number;
  y: number;
  wires: string[][];
  // inject
  payload?: string;
  payloadType?: PayloadType;
  topic?: string;
  repeatSec?: number;
  // mqtt_in
  mqttTopic?: string;
  broker?: string;
  // function
  func?: string;
  outputs?: number;
  // switch
  property?: string;
  rules?: SwitchRule[];
  // change
  changeRules?: ChangeRule[];
  // template
  template?: string;
  // delay
  timeoutMs?: number;
  // debug
  complete?: 'payload' | 'full';
  // dashboard
  label?: string;
  unit?: string;
  min?: number;
  max?: number;
  group?: string;
  // ui_switch
  onLabel?: string;
  offLabel?: string;
  // ui_chart
  maxPoints?: number;
  chartColor?: string;
  // ui_table
  maxRows?: number;
}

export interface NRFlow {
  id: string;
  label: string;
  description: string;
  nodes: NRNode[];
}

export interface NRMessage {
  _msgid: string;
  topic: string;
  payload: unknown;
  [key: string]: unknown;
}

export interface DebugEntry {
  id: string;
  timestamp: string;
  flowId: string;
  nodeId: string;
  nodeName: string;
  nodeType: NRNodeType;
  topic: string;
  msg: NRMessage;
  property: 'payload' | 'full';
  level: 'info' | 'warn' | 'error';
  errorText?: string;
}

export interface NodeRuntimeStatus {
  text: string;
  tone: 'neutral' | 'ok' | 'warn' | 'error';
  updatedAt: number;
}

export interface WirePulse {
  id: string;
  fromNodeId: string;
  fromPort: number;
  toNodeId: string;
}

export interface TableRowEntry {
  id: string;
  time: string;
  topic: string;
  data: Record<string, unknown>;
}

export interface DualChartPoint {
  time: string;
  temp: number;
  humidity: number;
}

export interface DashboardValue {
  nodeId: string;
  flowId: string;
  type: 'ui_gauge' | 'ui_text' | 'ui_switch' | 'ui_chart' | 'ui_table' | 'ui_env_chart';
  label: string;
  group: string;
  unit?: string;
  min?: number;
  max?: number;
  maxPoints?: number;
  chartColor?: string;
  maxRows?: number;
  value: unknown;
  updatedAt: string;
  history: Array<{ time: string; value: number }>;
  rows?: TableRowEntry[];
  envHistory?: DualChartPoint[];
}

export interface PaletteNodeDef {
  type: NRNodeType;
  label: string;
  labelFa: string;
  descriptionFa: string;
  category: NRNodeCategory;
  color: string;
  borderColor: string;
  inputs: number;
  outputs: number;
  createDefault: (flowId: string, x: number, y: number, id: string) => NRNode;
}

export interface FlowExportItem {
  id: string;
  type: string;
  z?: string;
  name?: string;
  label?: string;
  info?: string;
  x?: number;
  y?: number;
  wires?: string[][];
  [key: string]: unknown;
}
