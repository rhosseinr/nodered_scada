import React, { useMemo, useRef, useState } from 'react';
import { Trash2, Zap } from 'lucide-react';
import { getNodeInputCount, getNodeOutputCount, NODE_CATALOG } from '../data/nodeCatalog';
import {
  isSensorSourceNode,
  type NRNode,
  type NRNodeType,
  type NodeRuntimeStatus,
  type WirePulse,
} from '../types/nodered';
import { getNodeIcon } from './NodePalette';

const NODE_WIDTH = 176;
const NODE_HEADER_HEIGHT = 44;

function getNodeHeight(node: NRNode): number {
  const outputs = getNodeOutputCount(node);
  if (outputs <= 1) return NODE_HEADER_HEIGHT;
  return Math.max(NODE_HEADER_HEIGHT, outputs * 22 + 10);
}

function getInputPortPos(node: NRNode): { x: number; y: number } {
  return { x: node.x, y: node.y + getNodeHeight(node) / 2 };
}

function getOutputPortPos(node: NRNode, portIndex: number): { x: number; y: number } {
  const outputs = getNodeOutputCount(node);
  const h = getNodeHeight(node);
  const spacing = h / (outputs + 1);
  return { x: node.x + NODE_WIDTH, y: node.y + spacing * (portIndex + 1) };
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(48, Math.abs(x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

interface SelectedWire {
  fromNodeId: string;
  fromPort: number;
  toNodeId: string;
}

interface FlowCanvasProps {
  nodes: NRNode[];
  selectedNodeId: string | null;
  statuses: Record<string, NodeRuntimeStatus>;
  pulses: WirePulse[];
  readOnly?: boolean;
  onSelectNode: (nodeId: string | null, openProps?: boolean) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onConnect: (fromNodeId: string, fromPort: number, toNodeId: string) => void;
  onDeleteWire: (fromNodeId: string, fromPort: number, toNodeId: string) => void;
  onTriggerNode: (nodeId: string) => void;
  onDropNewNode: (type: NRNodeType, x: number, y: number) => void;
}

export const FlowCanvas: React.FC<FlowCanvasProps> = ({
  nodes,
  selectedNodeId,
  statuses,
  pulses,
  readOnly = false,
  onSelectNode,
  onMoveNode,
  onConnect,
  onDeleteWire,
  onTriggerNode,
  onDropNewNode,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [draggingNode, setDraggingNode] = useState<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [connecting, setConnecting] = useState<{
    fromNodeId: string;
    fromPort: number;
    mouseX: number;
    mouseY: number;
  } | null>(null);
  const [selectedWire, setSelectedWire] = useState<SelectedWire | null>(null);

  const nodeMap = useMemo(() => {
    const map = new Map<string, NRNode>();
    nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [nodes]);

  const wires = useMemo(() => {
    const list: Array<{
      key: string;
      fromNodeId: string;
      fromPort: number;
      toNodeId: string;
      d: string;
      midX: number;
      midY: number;
    }> = [];
    for (const node of nodes) {
      (node.wires ?? []).forEach((targets, portIndex) => {
        const start = getOutputPortPos(node, portIndex);
        targets.forEach((targetId) => {
          const target = nodeMap.get(targetId);
          if (!target) return;
          const end = getInputPortPos(target);
          list.push({
            key: `${node.id}:${portIndex}->${targetId}`,
            fromNodeId: node.id,
            fromPort: portIndex,
            toNodeId: targetId,
            d: bezierPath(start.x, start.y, end.x, end.y),
            midX: (start.x + end.x) / 2,
            midY: (start.y + end.y) / 2,
          });
        });
      });
    }
    return list;
  }, [nodes, nodeMap]);

  const canvasBounds = useMemo(() => {
    let maxX = 1280;
    let maxY = 560;
    nodes.forEach((n) => {
      maxX = Math.max(maxX, n.x + NODE_WIDTH + 180);
      maxY = Math.max(maxY, n.y + getNodeHeight(n) + 180);
    });
    return { width: maxX, height: maxY };
  }, [nodes]);

  function getRelativePoint(clientX: number, clientY: number) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (draggingNode) {
      const pt = getRelativePoint(e.clientX, e.clientY);
      const nextX = Math.max(20, Math.round((pt.x - draggingNode.offsetX) / 10) * 10);
      const nextY = Math.max(20, Math.round((pt.y - draggingNode.offsetY) / 10) * 10);
      onMoveNode(draggingNode.id, nextX, nextY);
    } else if (connecting) {
      const pt = getRelativePoint(e.clientX, e.clientY);
      setConnecting((prev) => (prev ? { ...prev, mouseX: pt.x, mouseY: pt.y } : null));
    }
  }

  function handlePointerUp() {
    if (draggingNode) setDraggingNode(null);
    if (connecting) setConnecting(null);
  }

  function handleCanvasDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (readOnly) return;
    const type = e.dataTransfer.getData('application/x-nodered-node') as NRNodeType;
    if (!type || !NODE_CATALOG[type]) return;
    const pt = getRelativePoint(e.clientX, e.clientY);
    onDropNewNode(
      type,
      Math.max(20, Math.round((pt.x - NODE_WIDTH / 2) / 10) * 10),
      Math.max(20, Math.round((pt.y - 22) / 10) * 10)
    );
  }

  const connectingPath = useMemo(() => {
    if (!connecting) return null;
    const src = nodeMap.get(connecting.fromNodeId);
    if (!src) return null;
    const start = getOutputPortPos(src, connecting.fromPort);
    return bezierPath(start.x, start.y, connecting.mouseX, connecting.mouseY);
  }, [connecting, nodeMap]);

  return (
    <div
      className="flex-1 overflow-auto relative bg-[#F7F8FA] min-h-[380px]"
      dir="ltr"
      onClick={() => {
        onSelectNode(null);
        setSelectedWire(null);
      }}
    >
      <div
        ref={canvasRef}
        className="nr-canvas-grid relative select-none"
        style={{ width: canvasBounds.width, height: canvasBounds.height }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }}
        onDrop={handleCanvasDrop}
      >
        <svg
          className="absolute inset-0 pointer-events-none"
          width={canvasBounds.width}
          height={canvasBounds.height}
        >
          {wires.map((w) => {
            const isSelected =
              selectedWire &&
              selectedWire.fromNodeId === w.fromNodeId &&
              selectedWire.fromPort === w.fromPort &&
              selectedWire.toNodeId === w.toNodeId;

            return (
              <g key={w.key} className="pointer-events-auto cursor-pointer">
                <path
                  d={w.d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectNode(null);
                    setSelectedWire({
                      fromNodeId: w.fromNodeId,
                      fromPort: w.fromPort,
                      toNodeId: w.toNodeId,
                    });
                  }}
                />
                <path
                  d={w.d}
                  fill="none"
                  stroke={isSelected ? '#991B1B' : '#94A3B8'}
                  strokeWidth={isSelected ? 3 : 2.2}
                  strokeLinecap="round"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectNode(null);
                    setSelectedWire({
                      fromNodeId: w.fromNodeId,
                      fromPort: w.fromPort,
                      toNodeId: w.toNodeId,
                    });
                  }}
                />
              </g>
            );
          })}

          {pulses.map((p) => {
            const src = nodeMap.get(p.fromNodeId);
            const tgt = nodeMap.get(p.toNodeId);
            if (!src || !tgt) return null;
            const start = getOutputPortPos(src, p.fromPort);
            const end = getInputPortPos(tgt);
            return (
              <path
                key={p.id}
                d={bezierPath(start.x, start.y, end.x, end.y)}
                fill="none"
                stroke="#B91C1C"
                strokeWidth={3.5}
                strokeLinecap="round"
                pathLength={100}
                className="nr-wire-pulse"
              />
            );
          })}

          {connectingPath && (
            <path
              d={connectingPath}
              fill="none"
              stroke="#991B1B"
              strokeWidth={2.2}
              strokeDasharray="6 4"
            />
          )}
        </svg>

        {!readOnly && selectedWire && (() => {
          const w = wires.find(
            (item) =>
              item.fromNodeId === selectedWire.fromNodeId &&
              item.fromPort === selectedWire.fromPort &&
              item.toNodeId === selectedWire.toNodeId
          );
          if (!w) return null;
          return (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteWire(selectedWire.fromNodeId, selectedWire.fromPort, selectedWire.toNodeId);
                setSelectedWire(null);
              }}
              style={{ left: w.midX - 16, top: w.midY - 16 }}
              className="absolute z-30 w-8 h-8 rounded-full bg-[#991B1B] text-white flex items-center justify-center shadow-md hover:bg-[#7F1D1D] transition-colors cursor-pointer"
              title="حذف اتصال"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          );
        })()}

        {nodes.map((node) => {
          const def = NODE_CATALOG[node.type];
          const height = getNodeHeight(node);
          const inputs = getNodeInputCount(node);
          const outputs = getNodeOutputCount(node);
          const isSelected = selectedNodeId === node.id;
          const isSource = isSensorSourceNode(node);
          const status = statuses[node.id];

          return (
            <div
              key={node.id}
              style={{ left: node.x, top: node.y, width: NODE_WIDTH, height }}
              className="absolute z-10 group"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedWire(null);
                onSelectNode(node.id, false);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setSelectedWire(null);
                onSelectNode(node.id, true);
              }}
            >
              {/* Trigger button on left side of inject/mqtt_in/sensor_sim nodes (classic Node-RED UX) */}
              {isSource && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTriggerNode(node.id);
                  }}
                  title={
                    node.type === 'sensor_sim'
                      ? 'تزریق داده حسگر (با نویز/خطای شبیه‌سازی‌شده)'
                      : node.type === 'mqtt_in'
                      ? 'شبیه‌سازی دریافت پیام MQTT'
                      : 'ارسال پیام (Inject)'
                  }
                  style={{ top: (height - 26) / 2 }}
                  className="absolute -left-[28px] w-[26px] h-[26px] rounded-l-md border border-r-0 border-[#64748B] bg-[#E2E8F0] hover:bg-[#991B1B] hover:border-[#991B1B] hover:text-white text-[#334155] flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Node body */}
              <div
                onPointerDown={(e) => {
                  if (readOnly || (e.target as HTMLElement).closest('button')) return;
                  e.stopPropagation();
                  const pt = getRelativePoint(e.clientX, e.clientY);
                  setDraggingNode({
                    id: node.id,
                    offsetX: pt.x - node.x,
                    offsetY: pt.y - node.y,
                  });
                  setSelectedWire(null);
                  onSelectNode(node.id, false);
                }}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderColor: isSelected ? '#991B1B' : def.borderColor,
                }}
                className={`w-full h-full rounded-[6px] border-[1.5px] flex items-stretch overflow-hidden transition-shadow ${
                  readOnly ? 'cursor-pointer' : 'cursor-move'
                } ${
                  isSelected
                    ? 'shadow-[0_0_0_2px_rgba(153,27,27,0.22),0_4px_12px_rgba(0,0,0,0.08)]'
                    : 'shadow-[0_1px_3px_rgba(0,0,0,0.06)] hover:shadow-[0_3px_8px_rgba(0,0,0,0.1)]'
                }`}
              >
                <div
                  className="w-9 shrink-0 flex items-center justify-center text-[#1F2937] border-r border-black/10"
                  style={{ backgroundColor: def.color }}
                >
                  {getNodeIcon(node.type, 'w-4 h-4')}
                </div>

                <div className="flex-1 min-w-0 px-2.5 flex flex-col justify-center" dir="rtl">
                  <div className="text-[12px] font-semibold text-[#181B20] truncate leading-tight text-right">
                    {node.name || def.labelFa}
                  </div>
                  <div
                    dir="ltr"
                    className="text-[10px] font-mono text-[#6B7280] truncate leading-tight text-right mt-0.5"
                  >
                    {def.label}
                    {node.type === 'switch' && node.rules ? ` · ${node.rules.length}` : ''}
                    {(node.type === 'function' || node.type === 'custom_function') && (node.outputs ?? 1) > 1
                      ? ` · ${node.outputs} out`
                      : ''}
                    {node.type === 'custom_function' && node.setupFunc?.trim() ? ' · hook' : ''}
                    {node.type === 'delay' && node.timeoutMs ? ` · ${node.timeoutMs}ms` : ''}
                    {isSource && node.noiseEnabled && (node.noiseStdDev ?? 0) > 0
                      ? ` · ±${node.noiseStdDev}`
                      : ''}
                    {isSource && (node.errorRatePct ?? 0) > 0 ? ` · ${node.errorRatePct}% err` : ''}
                  </div>
                </div>
              </div>

              {/* Input port */}
              {inputs > 0 && (
                <button
                  type="button"
                  title="پورت ورودی — سیم را اینجا رها کنید"
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    if (connecting && connecting.fromNodeId !== node.id) {
                      onConnect(connecting.fromNodeId, connecting.fromPort, node.id);
                      setConnecting(null);
                    }
                  }}
                  style={{ top: height / 2 - 6 }}
                  className={`absolute -left-[6px] w-[12px] h-[12px] rounded-full border-2 border-[#64748B] bg-white hover:border-[#991B1B] hover:scale-125 transition-transform cursor-crosshair z-20 ${
                    connecting && connecting.fromNodeId !== node.id ? 'border-[#991B1B] scale-125' : ''
                  }`}
                />
              )}

              {/* Output port(s) */}
              {Array.from({ length: outputs }).map((_, portIdx) => {
                const pos = getOutputPortPos(node, portIdx);
                const relY = pos.y - node.y;
                const ruleLabel =
                  node.type === 'switch' && node.rules?.[portIdx]
                    ? node.rules[portIdx].t === 'else'
                      ? 'else'
                      : `${node.rules[portIdx].t} ${node.rules[portIdx].v}`
                    : undefined;

                return (
                  <button
                    key={portIdx}
                    type="button"
                    title={ruleLabel ? `خروجی ${portIdx + 1}: ${ruleLabel}` : 'برای کشیدن سیم به نود دیگر بکشید'}
                    onPointerDown={(e) => {
                      if (readOnly) return;
                      e.stopPropagation();
                      const pt = getRelativePoint(e.clientX, e.clientY);
                      setConnecting({
                        fromNodeId: node.id,
                        fromPort: portIdx,
                        mouseX: pt.x,
                        mouseY: pt.y,
                      });
                    }}
                    style={{ top: relY - 6 }}
                    className="absolute -right-[6px] w-[12px] h-[12px] rounded-full border-2 border-[#64748B] bg-white hover:border-[#991B1B] hover:bg-[#FEE2E2] hover:scale-125 transition-transform cursor-crosshair z-20"
                  />
                );
              })}

              {/* Real runtime status under node (matches Node-RED node.status) */}
              {status && status.text && (
                <div
                  dir="rtl"
                  className={`absolute left-0 right-0 text-[10px] font-medium truncate flex items-center gap-1 pointer-events-none ${
                    status.tone === 'error'
                      ? 'text-[#B91C1C]'
                      : status.tone === 'warn'
                      ? 'text-[#B45309]'
                      : status.tone === 'ok'
                      ? 'text-[#15803D]'
                      : 'text-[#6B7280]'
                  }`}
                  style={{ top: height + 4 }}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-sm shrink-0 ${
                      status.tone === 'error'
                        ? 'bg-[#DC2626]'
                        : status.tone === 'warn'
                        ? 'bg-[#D97706]'
                        : status.tone === 'ok'
                        ? 'bg-[#16A34A]'
                        : 'bg-[#9CA3AF]'
                    }`}
                  />
                  <span className="truncate font-mono" dir="ltr">
                    {status.text}
                  </span>
                </div>
              )}
            </div>
          );
        })}

        {nodes.length === 0 && (
          <div
            dir="rtl"
            className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none p-8"
          >
            <div className="text-sm font-semibold text-[#374151] mb-1">این جریان خالی است</div>
            <div className="text-xs text-[#6B7280] max-w-sm">
              از پالت سمت راست یک نود Inject و یک نود Debug اضافه کنید، سپس پورت خروجی را به ورودی متصل کنید.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
