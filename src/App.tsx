import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Braces, LogOut, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { AccessControlView } from './components/AccessControlView';
import { DashboardPreview } from './components/DashboardPreview';
import { FlowCanvas } from './components/FlowCanvas';
import { GuideView } from './components/GuideView';
import { JsonModal } from './components/JsonModal';
import { LoginScreen } from './components/LoginScreen';
import { NodeInspector } from './components/NodeInspector';
import { NodePalette } from './components/NodePalette';
import { useAuth } from './contexts/AuthContext';
import { NODE_CATALOG } from './data/nodeCatalog';
import { SAMPLE_FLOWS } from './data/sampleFlows';
import { triggerNodeMessage } from './engine/flowEngine';
import {
  deleteFlowFromFirestore,
  loadFlowsFromFirestore,
  ROLE_LABELS,
  saveFlowToFirestore,
  type StoredFlow,
} from './services/firestoreService';
import type {
  DashboardValue,
  DebugEntry,
  NRFlow,
  NRNode,
  NRNodeType,
  NodeRuntimeStatus,
  WirePulse,
} from './types/nodered';

type AppView = 'editor' | 'dashboard' | 'access' | 'guide';

function cloneSampleFlows(): StoredFlow[] {
  return JSON.parse(JSON.stringify(SAMPLE_FLOWS)) as StoredFlow[];
}

export default function App() {
  const { firebaseUser, profile, authReady, role, canEdit, isAdmin, logout } = useAuth();

  const [flows, setFlows] = useState<StoredFlow[]>(cloneSampleFlows);
  const [flowsLoading, setFlowsLoading] = useState(false);
  const [activeFlowId, setActiveFlowId] = useState<string>(SAMPLE_FLOWS[0].id);
  const [view, setView] = useState<AppView>('editor');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'debug' | 'props'>('debug');
  const [debugEntries, setDebugEntries] = useState<DebugEntry[]>([]);
  const [statuses, setStatuses] = useState<Record<string, NodeRuntimeStatus>>({});
  const [pulses, setPulses] = useState<WirePulse[]>([]);
  const [dashboardValues, setDashboardValues] = useState<Record<string, DashboardValue>>({});
  const [dirtyFlowIds, setDirtyFlowIds] = useState<Set<string>>(new Set());
  const [deploying, setDeploying] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [jsonModalMode, setJsonModalMode] = useState<'export' | 'import' | null>(null);

  const timersRef = useRef<number[]>([]);
  const flowContextRef = useRef<Map<string, unknown>>(new Map());
  const flowsRef = useRef<StoredFlow[]>(flows);
  flowsRef.current = flows;

  const activeFlow = useMemo(
    () => flows.find((f) => f.id === activeFlowId) ?? flows[0],
    [flows, activeFlowId]
  );

  const selectedNode = useMemo(
    () => activeFlow?.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [activeFlow, selectedNodeId]
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
    const id = window.setTimeout(() => {
      setToast((cur) => (cur === message ? null : cur));
    }, 2600);
    timersRef.current.push(id);
  }, []);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  // Load workspace flows from Firestore once user profile is ready
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) return;
    let cancelled = false;
    setFlowsLoading(true);
    void loadFlowsFromFirestore()
      .then((remoteFlows) => {
        if (cancelled) return;
        if (remoteFlows.length > 0) {
          setFlows(remoteFlows);
          setActiveFlowId((cur) =>
            remoteFlows.some((f) => f.id === cur) ? cur : remoteFlows[0].id
          );
          setDirtyFlowIds(new Set());
        } else {
          // Keep bundled samples visible locally without auto-writing to Firestore on mount
          const defaults = cloneSampleFlows();
          setFlows(defaults);
          setActiveFlowId(defaults[0].id);
          setDirtyFlowIds(new Set());
        }
      })
      .catch((err) => {
        console.error('Could not load flows from Firestore:', err);
        if (!cancelled) {
          showToast('بارگذاری جریان‌ها از دیتابیس انجام نشد؛ نمونه‌های پیش‌فرض نمایش داده شدند');
        }
      })
      .finally(() => {
        if (!cancelled) setFlowsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, profile, showToast]);

  const executeNode = useCallback((flowId: string, nodeId: string) => {
    const targetFlow = flowsRef.current.find((f) => f.id === flowId);
    if (!targetFlow) return;

    triggerNodeMessage(targetFlow, nodeId, {
      flowContext: flowContextRef.current,
      registerTimer: (timerId) => {
        timersRef.current.push(timerId);
      },
      onDebug: (entry) => {
        setDebugEntries((prev) => [entry, ...prev].slice(0, 80));
      },
      onStatus: (nId, status) => {
        setStatuses((prev) => ({ ...prev, [nId]: status }));
      },
      onPulse: (fromNodeId, fromPort, toNodeId) => {
        const pulseId = `${fromNodeId}-${toNodeId}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
        setPulses((prev) => [...prev, { id: pulseId, fromNodeId, fromPort, toNodeId }]);
        const clearId = window.setTimeout(() => {
          setPulses((prev) => prev.filter((p) => p.id !== pulseId));
        }, 460);
        timersRef.current.push(clearId);
      },
      onDashboardUpdate: (update) => {
        setDashboardValues((prev) => {
          const existing = prev[update.nodeId];
          const historyCap = update.type === 'ui_chart' ? Math.max(5, update.maxPoints ?? 20) : 12;
          const nextHistory =
            update.numericValue !== null
              ? [
                  ...(existing?.history ?? []),
                  { time: update.updatedAt, value: update.numericValue },
                ].slice(-historyCap)
              : existing?.history ?? [];
          const rowCap = Math.max(5, update.maxRows ?? 30);
          const nextRows = update.tableRow
            ? [update.tableRow, ...(existing?.rows ?? [])].slice(0, rowCap)
            : existing?.rows;
          const envCap = Math.max(5, update.maxPoints ?? 24);
          const nextEnvHistory = update.envPoint
            ? [...(existing?.envHistory ?? []), update.envPoint].slice(-envCap)
            : existing?.envHistory;
          return {
            ...prev,
            [update.nodeId]: {
              nodeId: update.nodeId,
              flowId: update.flowId,
              type: update.type,
              label: update.label,
              group: update.group,
              unit: update.unit,
              min: update.min,
              max: update.max,
              maxPoints: update.maxPoints,
              chartColor: update.chartColor,
              maxRows: update.maxRows,
              value: update.value,
              updatedAt: update.updatedAt,
              history: nextHistory,
              rows: nextRows,
              envHistory: nextEnvHistory,
            },
          };
        });
      },
    });
  }, []);

  // Optional auto-repeat timer for inject nodes with repeatSec > 0
  useEffect(() => {
    if (!authReady || !firebaseUser || !activeFlow) return;
    const intervals: number[] = [];
    for (const node of activeFlow.nodes) {
      if (node.type === 'inject' && node.repeatSec && node.repeatSec > 0) {
        const ms = Math.max(1000, node.repeatSec * 1000);
        const intervalId = window.setInterval(() => {
          executeNode(activeFlow.id, node.id);
        }, ms);
        intervals.push(intervalId);
      }
    }
    return () => {
      intervals.forEach((id) => window.clearInterval(id));
    };
  }, [authReady, firebaseUser, activeFlow, executeNode]);

  function markDirty(flowId: string) {
    setDirtyFlowIds((prev) => {
      const next = new Set(prev);
      next.add(flowId);
      return next;
    });
  }

  async function handleDeploy() {
    if (!canEdit || !firebaseUser) {
      showToast('نقش شما مجوز ذخیره و دیپلوی جریان‌ها را ندارد');
      return;
    }

    const targets =
      dirtyFlowIds.size > 0
        ? flows.filter((f) => dirtyFlowIds.has(f.id))
        : activeFlow
        ? [activeFlow]
        : [];

    if (targets.length === 0) return;

    setDeploying(true);
    try {
      for (const f of targets) {
        await saveFlowToFirestore(f, firebaseUser.uid);
      }
      setFlows((prev) =>
        prev.map((f) =>
          targets.some((t) => t.id === f.id)
            ? { ...f, ownerId: f.ownerId ?? firebaseUser.uid, updatedBy: firebaseUser.uid }
            : f
        )
      );
      setDirtyFlowIds(new Set());
      showToast('جریان‌ها با موفقیت در دیتابیس دیپلوی شدند');
    } catch {
      showToast('خطا در دیپلوی جریان‌ها؛ سطح دسترسی خود را بررسی کنید');
    } finally {
      setDeploying(false);
    }
  }

  function updateActiveFlow(updater: (flow: StoredFlow) => StoredFlow) {
    if (!canEdit) return;
    setFlows((prev) => prev.map((f) => (f.id === activeFlow.id ? updater(f) : f)));
    markDirty(activeFlow.id);
  }

  function handleSelectNode(nodeId: string | null, openProps = false) {
    setSelectedNodeId(nodeId);
    if (openProps && nodeId) {
      setInspectorTab('props');
    }
  }

  function handleAddNode(type: NRNodeType, x?: number, y?: number) {
    if (!canEdit) {
      showToast('نقش بیننده امکان افزودن نود ندارد');
      return;
    }
    const def = NODE_CATALOG[type];
    const id = `n-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 5)}`;
    const count = activeFlow.nodes.length;
    const defaultX = x ?? 100 + (count % 4) * 90;
    const defaultY = y ?? 90 + (count % 5) * 60;
    const newNode = def.createDefault(activeFlow.id, defaultX, defaultY, id);

    updateActiveFlow((flow) => ({ ...flow, nodes: [...flow.nodes, newNode] }));
    setSelectedNodeId(id);
    setInspectorTab('props');
    showToast(`نود «${def.labelFa}» اضافه شد`);
  }

  function handleMoveNode(nodeId: string, x: number, y: number) {
    if (!canEdit) return;
    setFlows((prev) =>
      prev.map((f) =>
        f.id === activeFlow.id
          ? {
              ...f,
              nodes: f.nodes.map((n) => (n.id === nodeId ? { ...n, x, y } : n)),
            }
          : f
      )
    );
    markDirty(activeFlow.id);
  }

  function handleUpdateNode(nodeId: string, patch: Partial<NRNode>) {
    if (!canEdit) return;
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
    }));
  }

  function handleDeleteNode(nodeId: string) {
    if (!canEdit) return;
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes
        .filter((n) => n.id !== nodeId)
        .map((n) => ({
          ...n,
          wires: (n.wires ?? []).map((portTargets) => portTargets.filter((t) => t !== nodeId)),
        })),
    }));
    if (selectedNodeId === nodeId) {
      setSelectedNodeId(null);
      setInspectorTab('debug');
    }
    showToast('نود حذف شد');
  }

  function handleConnect(fromNodeId: string, fromPort: number, toNodeId: string) {
    if (!canEdit || fromNodeId === toNodeId) return;
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((n) => {
        if (n.id !== fromNodeId) return n;
        const wires = [...(n.wires ?? [])];
        while (wires.length <= fromPort) wires.push([]);
        if (!wires[fromPort].includes(toNodeId)) {
          wires[fromPort] = [...wires[fromPort], toNodeId];
        }
        return { ...n, wires };
      }),
    }));
  }

  function handleDeleteWire(fromNodeId: string, fromPort: number, toNodeId: string) {
    if (!canEdit) return;
    updateActiveFlow((flow) => ({
      ...flow,
      nodes: flow.nodes.map((n) => {
        if (n.id !== fromNodeId) return n;
        const wires = (n.wires ?? []).map((targets, idx) =>
          idx === fromPort ? targets.filter((t) => t !== toNodeId) : targets
        );
        return { ...n, wires };
      }),
    }));
    showToast('اتصال حذف شد');
  }

  function handleCreateFlow() {
    if (!canEdit || !firebaseUser) return;
    const id = `flow-${Date.now().toString(36)}`;
    const newFlow: StoredFlow = {
      id,
      label: `جریان جدید ${flows.length + 1}`,
      description: 'جریان سفارشی کاربر',
      ownerId: firebaseUser.uid,
      updatedBy: firebaseUser.uid,
      nodes: [
        NODE_CATALOG.inject.createDefault(id, 80, 120, `${id}-inj`),
        NODE_CATALOG.debug.createDefault(id, 340, 120, `${id}-dbg`),
      ],
    };
    newFlow.nodes[0].wires = [[newFlow.nodes[1].id]];
    setFlows((prev) => [...prev, newFlow]);
    setActiveFlowId(id);
    setSelectedNodeId(null);
    setView('editor');
    markDirty(id);
    showToast('جریان جدید ساخته شد — برای ذخیره روی دیپلوی کلیک کنید');
  }

  function canDeleteFlow(flow: StoredFlow): boolean {
    if (isAdmin) return true;
    if (role === 'editor' && (!flow.ownerId || flow.ownerId === firebaseUser?.uid)) {
      return true;
    }
    return false;
  }

  async function handleDeleteFlow(flow: StoredFlow) {
    if (flows.length <= 1 || !canDeleteFlow(flow)) {
      showToast('شما مجوز حذف این جریان را ندارید');
      return;
    }
    const remaining = flows.filter((f) => f.id !== flow.id);
    setFlows(remaining);
    if (activeFlowId === flow.id) {
      setActiveFlowId(remaining[0].id);
      setSelectedNodeId(null);
    }
    setDirtyFlowIds((prev) => {
      const next = new Set(prev);
      next.delete(flow.id);
      return next;
    });
    if (flow.ownerId) {
      try {
        await deleteFlowFromFirestore(flow.id);
      } catch {
        showToast('حذف از دیتابیس انجام نشد');
        return;
      }
    }
    showToast('جریان حذف شد');
  }

  function handleResetSamples() {
    if (!canEdit) return;
    const defaults = cloneSampleFlows();
    setFlows(defaults);
    setActiveFlowId(defaults[0].id);
    setSelectedNodeId(null);
    setDebugEntries([]);
    setStatuses({});
    setDashboardValues({});
    setDirtyFlowIds(new Set(defaults.map((f) => f.id)));
    flowContextRef.current.clear();
    showToast('نمونه‌ها بازگردانی شدند — برای ذخیره روی دیپلوی کلیک کنید');
  }

  function handleImportFlow(imported: NRFlow) {
    if (!canEdit || !firebaseUser) return;
    const uniqueId = flows.some((f) => f.id === imported.id)
      ? `${imported.id}-${Date.now().toString(36)}`
      : imported.id;
    const nextFlow: StoredFlow = {
      ...imported,
      id: uniqueId,
      ownerId: firebaseUser.uid,
      updatedBy: firebaseUser.uid,
      nodes: imported.nodes.map((n) => ({ ...n, z: uniqueId })),
    };
    setFlows((prev) => [...prev, nextFlow]);
    setActiveFlowId(uniqueId);
    setSelectedNodeId(null);
    setView('editor');
    markDirty(uniqueId);
    showToast(`جریان «${nextFlow.label}» بارگذاری شد`);
  }

  // Auth Readiness Gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F5F7] flex items-center justify-center p-6">
        <div className="text-sm text-[#4B5563]">در حال بررسی وضعیت ورود...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginScreen />;
  }

  const isDirty = dirtyFlowIds.size > 0;

  return (
    <div className="h-screen flex flex-col bg-[#F4F5F7] text-[#181B20] overflow-hidden">
      {/* Top Bar Contract: exactly 3 zones (wordmark, concise nav links, 1 primary action) */}
      <header className="h-14 shrink-0 bg-[#181B20] text-white px-5 flex items-center justify-between gap-8 border-b border-[#2A2F38]">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setView('editor');
          }}
          dir="ltr"
          className="text-base font-bold tracking-tight whitespace-nowrap shrink-0 text-white"
        >
          Node-RED Studio
        </a>

        <nav className="flex items-center gap-5 sm:gap-6 text-sm font-medium overflow-x-auto">
          {(
            [
              { id: 'editor', label: 'بوم جریان' },
              { id: 'dashboard', label: 'داشبورد' },
              { id: 'access', label: 'دسترسی' },
              { id: 'guide', label: 'راهنما' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === item.id
                  ? 'border-[#DC2626] text-white'
                  : 'border-transparent text-[#9CA3AF] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="shrink-0">
          {canEdit ? (
            <button
              type="button"
              disabled={deploying}
              onClick={() => void handleDeploy()}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                isDirty
                  ? 'bg-[#B91C1C] hover:bg-[#991B1B] text-white'
                  : 'bg-[#2D333D] hover:bg-[#3B4250] text-[#E5E7EB]'
              }`}
            >
              {deploying ? 'در حال ذخیره...' : isDirty ? 'دیپلوی تغییرات' : 'دیپلوی'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void logout()}
              className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#2D333D] hover:bg-[#3B4250] text-[#E5E7EB] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              خروج
            </button>
          )}
        </div>
      </header>

      {/* Workspace identity & toolbar bar */}
      <div className="bg-white border-b border-[#E2E5EB] px-4 flex items-center justify-between gap-3 overflow-x-auto shrink-0">
        {view === 'editor' ? (
          <div className="flex items-center gap-1 min-w-0">
            {flowsLoading && (
              <span className="text-[11px] text-[#6B7280] pl-2 whitespace-nowrap">
                در حال همگام‌سازی...
              </span>
            )}
            {flows.map((flow) => {
              const active = flow.id === activeFlow.id;
              return (
                <div
                  key={flow.id}
                  className={`flex items-center border-b-2 transition-colors shrink-0 ${
                    active
                      ? 'border-[#991B1B] bg-[#FAFAFB] text-[#181B20]'
                      : 'border-transparent text-[#6B7280] hover:text-[#181B20]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFlowId(flow.id);
                      setSelectedNodeId(null);
                    }}
                    className="px-3.5 py-2.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    {flow.label}
                  </button>
                  {flows.length > 1 && active && canDeleteFlow(flow) && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteFlow(flow)}
                      title="حذف این تب جریان"
                      className="pl-2 text-[#9CA3AF] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}

            {canEdit && (
              <button
                type="button"
                onClick={handleCreateFlow}
                className="px-2.5 py-2 text-xs font-medium text-[#6B7280] hover:text-[#991B1B] flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                title="ایجاد جریان جدید"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>جدید</span>
              </button>
            )}
          </div>
        ) : (
          <div className="py-2.5 text-xs text-[#6B7280] whitespace-nowrap">
            {view === 'dashboard' && 'پیش‌نمایش زنده خروجی ویجت‌های داشبورد'}
            {view === 'access' && 'مدیریت نقش‌ها و سطح دسترسی کاربران'}
            {view === 'guide' && 'راهنمای سریع کار با Node-RED'}
          </div>
        )}

        <div className="flex items-center gap-3 shrink-0 py-1.5">
          {view === 'editor' && canEdit && (
            <>
              <button
                type="button"
                onClick={() => setJsonModalMode('export')}
                className="px-2.5 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F3F4F6] border border-[#E2E5EB] rounded-md flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Braces className="w-3.5 h-3.5" />
                <span>ورودی / خروجی JSON</span>
              </button>
              <button
                type="button"
                onClick={handleResetSamples}
                className="px-2.5 py-1.5 text-xs font-medium text-[#6B7280] hover:text-[#181B20] hover:bg-[#F3F4F6] rounded-md flex items-center gap-1 whitespace-nowrap cursor-pointer"
                title="بازگردانی نمونه‌های پیش‌فرض"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">بازگردانی</span>
              </button>
            </>
          )}

          <div className="flex items-center gap-2 text-xs text-[#4B5563] border-r border-[#E2E5EB] pr-3 whitespace-nowrap">
            <span className="font-medium text-[#181B20]">
              {profile?.displayName || firebaseUser.displayName || 'کاربر'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{ROLE_LABELS[role]}</span>
            <button
              type="button"
              onClick={() => void logout()}
              title="خروج از حساب"
              className="p-1 text-[#6B7280] hover:text-[#991B1B] rounded cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main content area */}
      {view === 'editor' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          <NodePalette onAddNode={(type) => handleAddNode(type)} readOnly={!canEdit} />

          <FlowCanvas
            nodes={activeFlow.nodes}
            selectedNodeId={selectedNodeId}
            statuses={statuses}
            pulses={pulses}
            readOnly={!canEdit}
            onSelectNode={handleSelectNode}
            onMoveNode={handleMoveNode}
            onConnect={handleConnect}
            onDeleteWire={handleDeleteWire}
            onTriggerNode={(nodeId) => executeNode(activeFlow.id, nodeId)}
            onDropNewNode={(type, x, y) => handleAddNode(type, x, y)}
          />

          <NodeInspector
            selectedNode={selectedNode}
            activeTab={inspectorTab}
            debugEntries={debugEntries}
            readOnly={!canEdit}
            onChangeTab={setInspectorTab}
            onUpdateNode={handleUpdateNode}
            onDeleteNode={handleDeleteNode}
            onTriggerNode={(nodeId) => executeNode(activeFlow.id, nodeId)}
            onClearDebug={() => setDebugEntries([])}
          />
        </div>
      )}

      {view === 'dashboard' && (
        <DashboardPreview
          flows={flows}
          activeFlow={activeFlow}
          values={dashboardValues}
          onTriggerNode={(flowId, nodeId) => executeNode(flowId, nodeId)}
          onClearTableRows={(nodeId) =>
            setDashboardValues((prev) => {
              const target = prev[nodeId];
              if (!target) return prev;
              return { ...prev, [nodeId]: { ...target, rows: [] } };
            })
          }
          onGoToCanvas={() => setView('editor')}
        />
      )}

      {view === 'access' && <AccessControlView onNotify={showToast} />}

      {view === 'guide' && (
        <GuideView
          onSelectSampleFlow={(flowId) => {
            if (flows.some((f) => f.id === flowId)) {
              setActiveFlowId(flowId);
            } else {
              const sample = SAMPLE_FLOWS.find((f) => f.id === flowId);
              if (sample) {
                setFlows((prev) => [...prev, JSON.parse(JSON.stringify(sample)) as StoredFlow]);
                setActiveFlowId(sample.id);
              }
            }
            setSelectedNodeId(null);
            setView('editor');
          }}
        />
      )}

      {jsonModalMode && canEdit && (
        <JsonModal
          mode={jsonModalMode}
          activeFlow={activeFlow}
          onClose={() => setJsonModalMode(null)}
          onImportFlow={handleImportFlow}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#181B20] text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-lg nr-fade-in">
          {toast}
        </div>
      )}
    </div>
  );
}
