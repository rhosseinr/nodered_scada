import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Copy,
  Eye,
  LayoutGrid,
  Lightbulb,
  List,
  Pencil,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  isDashboardWidgetNode,
  isSensorSourceNode,
  type DashboardConfig,
  type DashboardValue,
  type NRFlow,
  type NRNode,
} from '../types/nodered';
import { DashboardManagerModal, type WidgetReference } from './DashboardManagerModal';

interface DashboardPreviewProps {
  flows: NRFlow[];
  activeFlow: NRFlow;
  dashboards: DashboardConfig[];
  dashboardsLoading: boolean;
  values: Record<string, DashboardValue>;
  canEdit: boolean;
  canDeleteDashboard: (dashboard: DashboardConfig) => boolean;
  onTriggerNode: (flowId: string, nodeId: string) => void;
  onClearTableRows: (nodeId: string) => void;
  onGoToCanvas: () => void;
  onSaveDashboard: (draft: {
    id: string;
    title: string;
    description: string;
    category: string;
    widgetIds: string[];
    isDefault: boolean;
  }, existing?: DashboardConfig | null) => Promise<boolean>;
  onDuplicateDashboard: (dashboard: DashboardConfig) => Promise<void>;
  onSetDefaultDashboard: (dashboard: DashboardConfig) => Promise<void>;
  onDeleteDashboard: (dashboard: DashboardConfig) => Promise<void>;
}

const SemiGauge: React.FC<{
  value: number;
  min: number;
  max: number;
  unit: string;
}> = ({ value, min, max, unit }) => {
  const safeMax = max <= min ? min + 100 : max;
  const clamped = Math.max(min, Math.min(safeMax, value));
  const ratio = (clamped - min) / (safeMax - min);
  const angle = Math.PI * (1 - ratio);
  const r = 74;
  const cx = 100;
  const cy = 94;
  const x = cx + r * Math.cos(angle);
  const y = cy - r * Math.sin(angle);
  const arcColor = ratio > 0.72 ? '#DC2626' : ratio > 0.55 ? '#D97706' : '#0D9488';

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 112" className="w-full max-w-[230px]" aria-label={`${value}${unit}`}>
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="#E5E7EB"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${x} ${y}`}
          fill="none"
          stroke={arcColor}
          strokeWidth="14"
          strokeLinecap="round"
          style={{ transition: 'stroke 200ms ease' }}
        />
        <text
          x={cx}
          y={cy - 16}
          textAnchor="middle"
          className="fill-[#181B20] font-mono text-[26px] font-semibold"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {Number.isFinite(value) ? value.toFixed(1).replace(/\.0$/, '') : '—'}
        </text>
        <text x={cx} y={cy + 6} textAnchor="middle" className="fill-[#6B7280] text-[12px] font-mono">
          {unit}
        </text>
        <text x={cx - r} y={cy + 15} textAnchor="middle" className="fill-[#9CA3AF] text-[10px] font-mono">
          {min}
        </text>
        <text x={cx + r} y={cy + 15} textAnchor="middle" className="fill-[#9CA3AF] text-[10px] font-mono">
          {safeMax}
        </text>
      </svg>
    </div>
  );
};

const MiniTrend: React.FC<{
  history: Array<{ time: string; value: number }>;
  min: number;
  max: number;
}> = ({ history, min, max }) => {
  if (history.length < 2) {
    return (
      <div className="text-[11px] text-[#9CA3AF] text-center py-2">
        برای رسم نمودار روند، حداقل ۲ بار داده ارسال کنید.
      </div>
    );
  }
  const safeMax = max <= min ? min + 1 : max;
  const w = 220;
  const h = 44;
  const points = history
    .map((pt, idx) => {
      const x = (idx / (history.length - 1)) * w;
      const clamped = Math.max(min, Math.min(safeMax, pt.value));
      const y = h - ((clamped - min) / (safeMax - min)) * (h - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-11 overflow-visible">
      <polyline
        fill="none"
        stroke="#0D9488"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
};

const SensorLineChartWidget: React.FC<{
  node: NRNode;
  live?: DashboardValue;
}> = ({ node, live }) => {
  const [windowSize, setWindowSize] = useState<'all' | '10' | '20'>('all');
  const unit = node.unit ?? '';
  const color = node.chartColor ?? '#0D9488';

  const chartData = useMemo(() => {
    const raw = live?.history ?? [];
    if (windowSize === '10') return raw.slice(-10);
    if (windowSize === '20') return raw.slice(-20);
    return raw;
  }, [live?.history, windowSize]);

  const stats = useMemo(() => {
    if (chartData.length === 0) return null;
    const nums = chartData.map((d) => d.value);
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
    return { min, max, avg };
  }, [chartData]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {stats ? (
          <div className="flex items-center gap-4 text-xs text-[#4B5563]">
            <span>
              کمینه:{' '}
              <strong dir="ltr" className="font-mono tabular-nums text-[#181B20]">
                {stats.min.toFixed(1).replace(/\.0$/, '')}
                {unit}
              </strong>
            </span>
            <span aria-hidden="true" className="text-[#D1D5DB]">
              ·
            </span>
            <span>
              میانگین:{' '}
              <strong dir="ltr" className="font-mono tabular-nums text-[#181B20]">
                {stats.avg.toFixed(1).replace(/\.0$/, '')}
                {unit}
              </strong>
            </span>
            <span aria-hidden="true" className="text-[#D1D5DB]">
              ·
            </span>
            <span>
              بیشینه:{' '}
              <strong dir="ltr" className="font-mono tabular-nums text-[#181B20]">
                {stats.max.toFixed(1).replace(/\.0$/, '')}
                {unit}
              </strong>
            </span>
          </div>
        ) : (
          <span className="text-xs text-[#6B7280]">هنوز نقطه‌ای ثبت نشده است</span>
        )}

        <div className="flex items-center gap-1 p-0.5 bg-[#F4F5F7] rounded-md text-[11px]">
          {(
            [
              { id: '10', label: '۱۰ اخیر' },
              { id: '20', label: '۲۰ اخیر' },
              { id: 'all', label: 'همه' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setWindowSize(opt.id)}
              className={`px-2.5 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                windowSize === opt.id
                  ? 'bg-white text-[#181B20] font-medium shadow-xs'
                  : 'text-[#6B7280] hover:text-[#181B20]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-[220px] rounded-md border border-dashed border-[#D1D5DB] bg-[#FAFAFB] flex flex-col items-center justify-center text-center px-4">
          <div className="text-xs font-medium text-[#374151] mb-1">
            در انتظار دریافت داده‌های زمانی سنسور
          </div>
          <div className="text-[11px] text-[#6B7280] max-w-sm">
            از دکمه‌های ارسال سریع بالای صفحه استفاده کنید تا تغییرات مقادیر به‌صورت لحظه‌ای روی نمودار رسم شود.
          </div>
        </div>
      ) : (
        <div className="h-[240px] w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis
                dataKey="time"
                tick={{ fontSize: 11, fill: '#6B7280', fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={{ stroke: '#E5E7EB' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#6B7280', fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={false}
                tickLine={false}
                width={44}
                domain={['auto', 'auto']}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#181B20',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '12px',
                  color: '#FFFFFF',
                  fontFamily: 'JetBrains Mono, monospace',
                  direction: 'ltr',
                }}
                labelStyle={{ color: '#9CA3AF', marginBottom: '2px' }}
                formatter={(val) => [`${val}${unit}`, node.label || node.name]}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke={color}
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: color, strokeWidth: 0 }}
                activeDot={{ r: 5.5, fill: color, stroke: '#FFFFFF', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

const EnvTrendChartWidget: React.FC<{
  node: NRNode;
  live?: DashboardValue;
}> = ({ live }) => {
  const [seriesMode, setSeriesMode] = useState<'both' | 'temp' | 'humidity'>('both');
  const [windowSize, setWindowSize] = useState<'all' | '10' | '20'>('all');

  const chartData = useMemo(() => {
    const raw = live?.envHistory ?? [];
    if (windowSize === '10') return raw.slice(-10);
    if (windowSize === '20') return raw.slice(-20);
    return raw;
  }, [live?.envHistory, windowSize]);

  const stats = useMemo(() => {
    if (chartData.length === 0) return null;
    const last = chartData[chartData.length - 1];
    const avgTemp = chartData.reduce((acc, pt) => acc + pt.temp, 0) / chartData.length;
    const avgHum = chartData.reduce((acc, pt) => acc + pt.humidity, 0) / chartData.length;
    return { lastTemp: last.temp, lastHum: last.humidity, avgTemp, avgHum };
  }, [chartData]);

  const showTemp = seriesMode === 'both' || seriesMode === 'temp';
  const showHum = seriesMode === 'both' || seriesMode === 'humidity';

  const formatNum = (n: number) => n.toFixed(1).replace(/\.0$/, '');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {stats ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#4B5563]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#DC2626]" aria-hidden="true" />
              <span>دمای فعلی:</span>
              <strong dir="ltr" className="font-mono tabular-nums text-[#181B20]">
                {formatNum(stats.lastTemp)}°C
              </strong>
              <span className="text-[#9CA3AF]">(میانگین {formatNum(stats.avgTemp)}°C)</span>
            </span>
            <span aria-hidden="true" className="text-[#D1D5DB] hidden sm:inline">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#0284C7]" aria-hidden="true" />
              <span>رطوبت فعلی:</span>
              <strong dir="ltr" className="font-mono tabular-nums text-[#181B20]">
                {formatNum(stats.lastHum)}%
              </strong>
              <span className="text-[#9CA3AF]">(میانگین {formatNum(stats.avgHum)}%)</span>
            </span>
          </div>
        ) : (
          <span className="text-xs text-[#6B7280]">هنوز داده‌ای از حسگر دما و رطوبت ثبت نشده است</span>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-[#F4F5F7] rounded-md text-[11px]">
            {(
              [
                { id: 'both', label: 'هر دو' },
                { id: 'temp', label: 'دما' },
                { id: 'humidity', label: 'رطوبت' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSeriesMode(opt.id)}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  seriesMode === opt.id
                    ? 'bg-white text-[#181B20] font-medium shadow-xs'
                    : 'text-[#6B7280] hover:text-[#181B20]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-[#F4F5F7] rounded-md text-[11px]">
            {(
              [
                { id: '10', label: '۱۰ اخیر' },
                { id: '20', label: '۲۰ اخیر' },
                { id: 'all', label: 'همه' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setWindowSize(opt.id)}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  windowSize === opt.id
                    ? 'bg-white text-[#181B20] font-medium shadow-xs'
                    : 'text-[#6B7280] hover:text-[#181B20]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-[240px] rounded-md border border-dashed border-[#D1D5DB] bg-[#FAFAFB] flex flex-col items-center justify-center text-center px-4">
          <div className="text-xs font-medium text-[#374151] mb-1">
            در انتظار دریافت روند زمانی دما و رطوبت
          </div>
          <div className="text-[11px] text-[#6B7280] max-w-sm">
            روی دکمه‌های ارسال سریع بالای صفحه کلیک کنید تا مقادیر دما (°C) و رطوبت (%) به‌صورت دو محور هم‌زمان ترسیم شوند.
          </div>
        </div>
      ) : (
        <div className="h-[260px] w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis
                dataKey="time"
                tick={{ fontSize: 11, fill: '#6B7280', fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={{ stroke: '#E5E7EB' }}
                tickLine={false}
              />
              {showTemp && (
                <YAxis
                  yAxisId="temp"
                  orientation="left"
                  tick={{ fontSize: 11, fill: '#DC2626', fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                  unit="°C"
                  domain={['auto', 'auto']}
                />
              )}
              {showHum && (
                <YAxis
                  yAxisId="hum"
                  orientation="right"
                  tick={{ fontSize: 11, fill: '#0284C7', fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={46}
                  unit="%"
                  domain={[0, 100]}
                />
              )}
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  return (
                    <div
                      dir="rtl"
                      className="bg-[#181B20] text-white rounded-md px-3 py-2 text-xs shadow-lg space-y-1"
                    >
                      <div className="text-[11px] font-mono tabular-nums text-[#9CA3AF] pb-1 border-b border-white/10">
                        {String(label ?? '')}
                      </div>
                      {payload.map((entry) => {
                        const isTemp = entry.dataKey === 'temp';
                        return (
                          <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: isTemp ? '#DC2626' : '#0284C7' }}
                              />
                              <span>{isTemp ? 'دما' : 'رطوبت'}</span>
                            </span>
                            <span dir="ltr" className="font-mono tabular-nums font-semibold">
                              {entry.value}
                              {isTemp ? '°C' : '%'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                }}
              />
              {showTemp && (
                <Line
                  yAxisId="temp"
                  type="monotone"
                  dataKey="temp"
                  name="دما"
                  stroke="#DC2626"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#DC2626', strokeWidth: 0 }}
                  activeDot={{ r: 5.5, fill: '#DC2626', stroke: '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              )}
              {showHum && (
                <Line
                  yAxisId="hum"
                  type="monotone"
                  dataKey="humidity"
                  name="رطوبت"
                  stroke="#0284C7"
                  strokeWidth={2.5}
                  strokeDasharray="5 3"
                  dot={{ r: 3.5, fill: '#0284C7', strokeWidth: 0 }}
                  activeDot={{ r: 5.5, fill: '#0284C7', stroke: '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

const COLUMN_LABELS: Record<string, string> = {
  room: 'اتاق / محل',
  temp: 'دما (°C)',
  fahrenheit: 'فارنهایت (°F)',
  humidity: 'رطوبت (%)',
  status: 'وضعیت',
  value: 'مقدار',
  zone: 'محدوده',
  motion: 'حرکت',
  hour: 'ساعت',
  count: 'تعداد',
  totalRevenue: 'جمع کل',
};

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'بله' : 'خیر';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

const SensorTableWidget: React.FC<{
  node: NRNode;
  live?: DashboardValue;
  onClear: () => void;
}> = ({ live, onClear }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortKey, setSortKey] = useState<string>('time');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const allRows = live?.rows ?? [];

  const columns = useMemo(() => {
    const keys = new Set<string>();
    allRows.forEach((row) => {
      Object.keys(row.data ?? {}).forEach((k) => keys.add(k));
    });
    return Array.from(keys);
  }, [allRows]);

  const statusOptions = useMemo(() => {
    const set = new Set<string>();
    allRows.forEach((row) => {
      if (typeof row.data?.status === 'string' && row.data.status.trim()) {
        set.add(row.data.status.trim());
      }
    });
    return Array.from(set);
  }, [allRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allRows.filter((row) => {
      if (statusFilter !== 'all' && String(row.data?.status ?? '') !== statusFilter) {
        return false;
      }
      if (!q) return true;
      if (row.time.toLowerCase().includes(q) || row.topic.toLowerCase().includes(q)) {
        return true;
      }
      return Object.values(row.data ?? {}).some((v) =>
        formatCellValue(v).toLowerCase().includes(q)
      );
    });

    const sorted = [...list].sort((a, b) => {
      if (sortKey === 'time') {
        const cmp = a.time.localeCompare(b.time);
        return sortDir === 'asc' ? cmp : -cmp;
      }
      if (sortKey === 'topic') {
        const cmp = a.topic.localeCompare(b.topic);
        return sortDir === 'asc' ? cmp : -cmp;
      }
      const va = a.data?.[sortKey];
      const vb = b.data?.[sortKey];
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      const cmp = formatCellValue(va).localeCompare(formatCellValue(vb), 'fa');
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [allRows, search, statusFilter, sortKey, sortDir]);

  function toggleSort(key: string) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'time' ? 'desc' : 'asc');
    }
  }

  return (
    <div className="space-y-3">
      {/* Filter & search controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="فیلتر در تمام ستون‌ها..."
              className="w-full pr-8 pl-7 py-1.5 text-xs bg-[#F7F8FA] border border-[#E2E5EB] rounded-md text-[#181B20] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#991B1B]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="پاک کردن جستجو"
                className="p-0.5 text-[#9CA3AF] hover:text-[#181B20] absolute left-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {statusOptions.length > 0 && (
            <div className="flex items-center gap-1 p-0.5 bg-[#F4F5F7] rounded-md text-[11px]">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'all'
                    ? 'bg-white text-[#181B20] font-medium shadow-xs'
                    : 'text-[#6B7280] hover:text-[#181B20]'
                }`}
              >
                همه
              </button>
              {statusOptions.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white text-[#181B20] font-medium shadow-xs'
                      : 'text-[#6B7280] hover:text-[#181B20]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[#6B7280] shrink-0">
          <span className="font-mono tabular-nums">
            {filteredRows.length} ردیف
            {filteredRows.length !== allRows.length ? ` از ${allRows.length}` : ''}
          </span>
          {allRows.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="text-[#6B7280] hover:text-[#991B1B] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>پاک کردن</span>
            </button>
          )}
        </div>
      </div>

      {/* Table body */}
      {allRows.length === 0 ? (
        <div className="py-10 rounded-md border border-dashed border-[#D1D5DB] bg-[#FAFAFB] text-center px-4">
          <div className="text-xs font-medium text-[#374151] mb-1">
            هنوز رکوردی در این جدول ثبت نشده است
          </div>
          <div className="text-[11px] text-[#6B7280]">
            با کلیک روی دکمه‌های ارسال سریع بالا، هر پیام دریافتی به‌صورت یک ردیف منظم اینجا اضافه می‌شود.
          </div>
        </div>
      ) : (
        <div className="border border-[#E2E5EB] rounded-md overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAFAFB] border-b border-[#E2E5EB] text-[#6B7280]">
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('time')}
                    className="inline-flex items-center gap-1 hover:text-[#181B20] cursor-pointer"
                  >
                    <span>زمان</span>
                    {sortKey === 'time' &&
                      (sortDir === 'asc' ? (
                        <ArrowUp className="w-3 h-3" />
                      ) : (
                        <ArrowDown className="w-3 h-3" />
                      ))}
                  </button>
                </th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('topic')}
                    className="inline-flex items-center gap-1 hover:text-[#181B20] cursor-pointer"
                  >
                    <span dir="ltr" className="font-mono">
                      topic
                    </span>
                    {sortKey === 'topic' &&
                      (sortDir === 'asc' ? (
                        <ArrowUp className="w-3 h-3" />
                      ) : (
                        <ArrowDown className="w-3 h-3" />
                      ))}
                  </button>
                </th>
                {columns.map((col) => (
                  <th key={col} className="py-2.5 px-3 font-medium whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort(col)}
                      className="inline-flex items-center gap-1 hover:text-[#181B20] cursor-pointer"
                    >
                      <span>{COLUMN_LABELS[col] ?? col}</span>
                      {sortKey === col &&
                        (sortDir === 'asc' ? (
                          <ArrowUp className="w-3 h-3" />
                        ) : (
                          <ArrowDown className="w-3 h-3" />
                        ))}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF0F3]">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + 2} className="py-6 text-center text-[#6B7280]">
                    ردیفی مطابق با فیلتر فعلی پیدا نشد.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-[#FAFAFB]">
                    <td className="py-2 px-3 font-mono tabular-nums text-[#4B5563] whitespace-nowrap">
                      {row.time}
                    </td>
                    <td dir="ltr" className="py-2 px-3 font-mono text-[#6B7280] whitespace-nowrap text-right">
                      {row.topic || '—'}
                    </td>
                    {columns.map((col) => {
                      const val = row.data?.[col];
                      const isNum = typeof val === 'number';
                      const isStatus = col === 'status';
                      const statusText = String(val ?? '');
                      const isAlert =
                        isStatus &&
                        (statusText.includes('هشدار') || statusText.toLowerCase().includes('alert'));
                      return (
                        <td
                          key={col}
                          className={`py-2 px-3 whitespace-nowrap ${
                            isNum
                              ? 'font-mono tabular-nums text-[#181B20]'
                              : isAlert
                              ? 'text-[#B91C1C] font-semibold'
                              : isStatus
                              ? 'text-[#15803D] font-medium'
                              : 'text-[#181B20]'
                          }`}
                        >
                          {formatCellValue(val)}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const ALL_WIDGETS_ID = '__all__';

export const DashboardPreview: React.FC<DashboardPreviewProps> = ({
  flows,
  activeFlow,
  dashboards,
  dashboardsLoading,
  values,
  canEdit,
  canDeleteDashboard,
  onTriggerNode,
  onClearTableRows,
  onGoToCanvas,
  onSaveDashboard,
  onDuplicateDashboard,
  onSetDefaultDashboard,
  onDeleteDashboard,
}) => {
  const [selectedDashboardId, setSelectedDashboardId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'table'>('grid');
  const [modalState, setModalState] = useState<{
    mode: 'create' | 'edit';
    target: DashboardConfig | null;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const allWidgets = useMemo<WidgetReference[]>(
    () =>
      flows.flatMap((flow) =>
        flow.nodes.filter(isDashboardWidgetNode).map((node) => ({ flow, node }))
      ),
    [flows]
  );

  const widgetById = useMemo(() => {
    const map = new Map<string, WidgetReference>();
    allWidgets.forEach((ref) => map.set(ref.node.id, ref));
    return map;
  }, [allWidgets]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    dashboards.forEach((d) => {
      if (d.category.trim()) set.add(d.category.trim());
    });
    return Array.from(set);
  }, [dashboards]);

  const filteredDashboards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dashboards.filter((d) => {
      if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
      if (!q) return true;
      return `${d.title} ${d.description} ${d.category}`.toLowerCase().includes(q);
    });
  }, [dashboards, search, categoryFilter]);

  const selectedDashboard = useMemo(() => {
    if (!selectedDashboardId || selectedDashboardId === ALL_WIDGETS_ID) return null;
    return dashboards.find((d) => d.id === selectedDashboardId) ?? null;
  }, [dashboards, selectedDashboardId]);

  const isViewingAllWidgets = selectedDashboardId === ALL_WIDGETS_ID;
  const isDetailView = isViewingAllWidgets || selectedDashboard !== null;

  const displayedWidgets = useMemo<WidgetReference[]>(() => {
    if (isViewingAllWidgets) return allWidgets;
    if (!selectedDashboard) return [];
    const list: WidgetReference[] = [];
    for (const id of selectedDashboard.widgetIds) {
      const ref = widgetById.get(id);
      if (ref) list.push(ref);
    }
    return list;
  }, [isViewingAllWidgets, selectedDashboard, allWidgets, widgetById]);

  const sourceNodes = useMemo(() => {
    const targetFlowIds = new Set<string>();
    if (isViewingAllWidgets) {
      flows.forEach((f) => targetFlowIds.add(f.id));
    } else if (displayedWidgets.length > 0) {
      displayedWidgets.forEach(({ flow }) => targetFlowIds.add(flow.id));
    } else {
      targetFlowIds.add(activeFlow.id);
    }
    const items: Array<{ flow: NRFlow; node: NRNode }> = [];
    flows.forEach((flow) => {
      if (!targetFlowIds.has(flow.id)) return;
      flow.nodes.forEach((node) => {
        if (isSensorSourceNode(node)) {
          items.push({ flow, node });
        }
      });
    });
    return items;
  }, [flows, activeFlow.id, displayedWidgets, isViewingAllWidgets]);

  const hasStarterOnly = dashboards.some((d) => d.isLocalStarter);

  async function handleModalSave(draft: {
    id: string;
    title: string;
    description: string;
    category: string;
    widgetIds: string[];
    isDefault: boolean;
  }) {
    setSaving(true);
    try {
      const ok = await onSaveDashboard(draft, modalState?.target ?? null);
      if (ok) {
        setModalState(null);
        if (modalState?.mode === 'create') {
          setSelectedDashboardId(draft.id);
        }
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicate(d: DashboardConfig) {
    setBusyId(d.id);
    try {
      await onDuplicateDashboard(d);
    } finally {
      setBusyId(null);
    }
  }

  async function handleSetDefault(d: DashboardConfig) {
    setBusyId(d.id);
    try {
      await onSetDefaultDashboard(d);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete(d: DashboardConfig) {
    setBusyId(d.id);
    try {
      await onDeleteDashboard(d);
      if (selectedDashboardId === d.id) {
        setSelectedDashboardId(null);
      }
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  }

  function countValidWidgets(d: DashboardConfig): number {
    return d.widgetIds.filter((id) => widgetById.has(id)).length;
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#F4F5F7]">
      <div className="max-w-[1160px] mx-auto px-6 py-8 space-y-6">
        {!isDetailView ? (
          <>
            {/* Directory header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2E5EB] pb-5">
              <div>
                <h1
                  className="text-2xl font-bold text-[#181B20] tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  داشبوردها
                </h1>
                <p className="text-sm text-[#4B5563] mt-1">
                  لیست داشبوردهای فضای کاری را ببینید، ویجت‌های هر داشبورد را انتخاب و مرتب کنید یا داشبورد جدید بسازید.
                </p>
              </div>
              <div className="flex items-center gap-2.5 self-start shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedDashboardId(ALL_WIDGETS_ID)}
                  className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D1D5DB] rounded-md text-[#181B20] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>همه ویجت‌ها ({allWidgets.length})</span>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setModalState({ mode: 'create', target: null })}
                    className="px-4 py-2 text-xs font-semibold bg-[#991B1B] hover:bg-[#7F1D1D] text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>داشبورد جدید</span>
                  </button>
                )}
              </div>
            </div>

            {hasStarterOnly && (
              <div className="text-xs text-[#4B5563] bg-white border border-[#E2E5EB] rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <span>
                  این لیست به‌صورت خودکار از گروه‌های جریان‌های فعلی ساخته شده است. با ویرایش، سنجاق کردن یا ساخت داشبورد جدید، تنظیمات در دیتابیس ذخیره می‌شوند.
                </span>
                {dashboardsLoading && <span className="text-[#6B7280]">در حال همگام‌سازی...</span>}
              </div>
            )}

            {/* Search, Category Filter & Layout Toggle */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
                <div className="relative w-full sm:w-72 shrink-0">
                  <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="جستجو در عنوان، توضیح یا دسته..."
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

                {categories.length > 0 && (
                  <div className="flex items-center gap-1 p-1 bg-[#E9ECEF]/70 rounded-md overflow-x-auto max-w-full">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('all')}
                      className={`px-3 py-1.5 text-xs rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        categoryFilter === 'all'
                          ? 'bg-white text-[#181B20] font-semibold shadow-xs'
                          : 'text-[#6B7280] hover:text-[#181B20]'
                      }`}
                    >
                      همه ({dashboards.length})
                    </button>
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`px-3 py-1.5 text-xs rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          categoryFilter === cat
                            ? 'bg-white text-[#181B20] font-semibold shadow-xs'
                            : 'text-[#6B7280] hover:text-[#181B20]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#E9ECEF]/70 rounded-md self-start lg:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setLayoutMode('grid')}
                  aria-label="نمایش شبکه‌ای"
                  className={`px-2.5 py-1.5 text-xs rounded flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    layoutMode === 'grid'
                      ? 'bg-white text-[#181B20] font-medium shadow-xs'
                      : 'text-[#6B7280] hover:text-[#181B20]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>کارت</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('table')}
                  aria-label="نمایش جدولی"
                  className={`px-2.5 py-1.5 text-xs rounded flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    layoutMode === 'table'
                      ? 'bg-white text-[#181B20] font-medium shadow-xs'
                      : 'text-[#6B7280] hover:text-[#181B20]'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>جدول</span>
                </button>
              </div>
            </div>

            {/* Directory states */}
            {dashboardsLoading && dashboards.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-44 bg-white border border-[#E2E5EB] rounded-lg p-5 animate-pulse space-y-3"
                  >
                    <div className="h-3 w-24 bg-[#E5E7EB] rounded" />
                    <div className="h-5 w-44 bg-[#E5E7EB] rounded" />
                    <div className="h-3 w-full bg-[#F3F4F6] rounded" />
                  </div>
                ))}
              </div>
            ) : dashboards.length === 0 ? (
              <div className="bg-white border border-[#E2E5EB] rounded-lg p-12 text-center space-y-3">
                <div className="text-sm font-semibold text-[#181B20]">
                  هنوز هیچ داشبوردی تعریف نشده است
                </div>
                <p className="text-xs text-[#6B7280] max-w-md mx-auto">
                  اولین داشبورد خود را بسازید و ویجت‌های نمایشی جریان‌ها (عقربه، نمودار خطی، دما و رطوبت، جدول و کلید وضعیت) را در آن دسته‌بندی کنید.
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setModalState({ mode: 'create', target: null })}
                    className="px-4 py-2 text-xs font-semibold bg-[#991B1B] text-white rounded-md hover:bg-[#7F1D1D] cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>ساخت اولین داشبورد</span>
                  </button>
                )}
              </div>
            ) : filteredDashboards.length === 0 ? (
              <div className="bg-white border border-[#E2E5EB] rounded-lg p-10 text-center space-y-2">
                <div className="text-sm font-semibold text-[#181B20]">
                  داشبوردی مطابق با جستجو یا فیلتر پیدا نشد
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategoryFilter('all');
                  }}
                  className="text-xs font-medium text-[#991B1B] hover:underline cursor-pointer"
                >
                  پاک کردن فیلترها
                </button>
              </div>
            ) : layoutMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredDashboards.map((d) => {
                  const widgetCount = countValidWidgets(d);
                  const canDel = canDeleteDashboard(d);
                  const isConfirming = confirmDeleteId === d.id;
                  const isBusy = busyId === d.id;

                  return (
                    <article
                      key={d.id}
                      className="bg-white border border-[#E2E5EB] rounded-lg p-5 flex flex-col justify-between gap-4 hover:border-[#CBD5E1] transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs text-[#6B7280]">
                          <div className="flex items-center gap-1.5 min-w-0 truncate">
                            <span className="truncate">{d.category || 'عمومی'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums shrink-0">
                              {widgetCount} ویجت
                            </span>
                            {d.isDefault && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#991B1B] font-medium shrink-0">
                                  پیش‌فرض
                                </span>
                              </>
                            )}
                          </div>
                          {d.isLocalStarter && (
                            <span className="text-[11px] text-[#9CA3AF] shrink-0">اولیه</span>
                          )}
                        </div>

                        <h2 className="text-base font-semibold text-[#181B20] truncate">
                          {d.title}
                        </h2>

                        <p className="text-xs text-[#6B7280] leading-relaxed line-clamp-2 min-h-[38px]">
                          {d.description || 'بدون توضیحات'}
                        </p>
                      </div>

                      {isConfirming ? (
                        <div className="pt-3 border-t border-[#F1F3F5] flex items-center justify-between gap-2">
                          <span className="text-xs text-[#991B1B] font-medium">
                            حذف شود؟
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleConfirmDelete(d)}
                              className="px-2.5 py-1 text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? '...' : 'تأیید حذف'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 text-xs text-[#4B5563] hover:bg-[#F3F4F6] rounded cursor-pointer"
                            >
                              انصراف
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="pt-3 border-t border-[#F1F3F5] flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedDashboardId(d.id)}
                            className="px-3 py-1.5 text-xs font-semibold bg-[#181B20] hover:bg-[#2D333D] text-white rounded-md transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>مشاهده</span>
                          </button>

                          {canEdit && (
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setModalState({ mode: 'edit', target: d })}
                                title="ویرایش و مدیریت ویجت‌ها"
                                className="p-1.5 text-[#6B7280] hover:text-[#181B20] hover:bg-[#F3F4F6] rounded cursor-pointer disabled:opacity-40"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDuplicate(d)}
                                title="ایجاد کپی"
                                className="p-1.5 text-[#6B7280] hover:text-[#181B20] hover:bg-[#F3F4F6] rounded cursor-pointer disabled:opacity-40"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || (d.isDefault && !d.isLocalStarter)}
                                onClick={() => void handleSetDefault(d)}
                                title={d.isDefault ? 'داشبورد پیش‌فرض' : 'تنظیم به‌عنوان پیش‌فرض'}
                                className={`p-1.5 rounded cursor-pointer disabled:cursor-default ${
                                  d.isDefault
                                    ? 'text-[#D97706]'
                                    : 'text-[#6B7280] hover:text-[#D97706] hover:bg-[#F3F4F6]'
                                }`}
                              >
                                <Star
                                  className="w-3.5 h-3.5"
                                  fill={d.isDefault ? 'currentColor' : 'none'}
                                />
                              </button>
                              {canDel && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteId(d.id)}
                                  title="حذف داشبورد"
                                  className="p-1.5 text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer disabled:opacity-40"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white border border-[#E2E5EB] rounded-lg overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#FAFAFB] border-b border-[#E2E5EB] text-[#6B7280]">
                      <th className="py-3 px-4 font-medium whitespace-nowrap">عنوان داشبورد</th>
                      <th className="py-3 px-4 font-medium whitespace-nowrap">دسته‌بندی</th>
                      <th className="py-3 px-4 font-medium whitespace-nowrap">تعداد ویجت</th>
                      <th className="py-3 px-4 font-medium whitespace-nowrap">وضعیت</th>
                      <th className="py-3 px-4 font-medium whitespace-nowrap text-left">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF0F3]">
                    {filteredDashboards.map((d) => {
                      const widgetCount = countValidWidgets(d);
                      const canDel = canDeleteDashboard(d);
                      const isConfirming = confirmDeleteId === d.id;
                      const isBusy = busyId === d.id;

                      return (
                        <tr key={d.id} className="hover:bg-[#FAFAFB]">
                          <td className="py-3 px-4 min-w-[220px]">
                            <button
                              type="button"
                              onClick={() => setSelectedDashboardId(d.id)}
                              className="font-semibold text-[#181B20] hover:text-[#991B1B] cursor-pointer text-right block"
                            >
                              {d.title}
                            </button>
                            {d.description && (
                              <div className="text-[11px] text-[#6B7280] mt-0.5 truncate max-w-[360px]">
                                {d.description}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-[#4B5563] whitespace-nowrap">
                            {d.category || 'عمومی'}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-[#181B20] whitespace-nowrap">
                            {widgetCount}
                          </td>
                          <td className="py-3 px-4 text-[#6B7280] whitespace-nowrap">
                            {d.isDefault ? (
                              <span className="text-[#991B1B] font-medium">پیش‌فرض</span>
                            ) : d.isLocalStarter ? (
                              <span>اولیه</span>
                            ) : (
                              <span>ذخیره‌شده</span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-left">
                            {isConfirming ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleConfirmDelete(d)}
                                  className="px-2.5 py-1 text-xs font-semibold bg-[#DC2626] text-white rounded cursor-pointer"
                                >
                                  تأیید حذف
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
                                  onClick={() => setSelectedDashboardId(d.id)}
                                  className="px-2.5 py-1 text-xs font-medium text-[#181B20] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded cursor-pointer"
                                >
                                  مشاهده
                                </button>
                                {canEdit && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => setModalState({ mode: 'edit', target: d })}
                                      title="ویرایش"
                                      className="p-1.5 text-[#6B7280] hover:text-[#181B20] hover:bg-[#F3F4F6] rounded cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleDuplicate(d)}
                                      title="کپی"
                                      className="p-1.5 text-[#6B7280] hover:text-[#181B20] hover:bg-[#F3F4F6] rounded cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy || (d.isDefault && !d.isLocalStarter)}
                                      onClick={() => void handleSetDefault(d)}
                                      title="تنظیم به‌عنوان پیش‌فرض"
                                      className={`p-1.5 rounded cursor-pointer ${
                                        d.isDefault
                                          ? 'text-[#D97706]'
                                          : 'text-[#6B7280] hover:text-[#D97706] hover:bg-[#F3F4F6]'
                                      }`}
                                    >
                                      <Star
                                        className="w-3.5 h-3.5"
                                        fill={d.isDefault ? 'currentColor' : 'none'}
                                      />
                                    </button>
                                    {canDel && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => setConfirmDeleteId(d.id)}
                                        title="حذف"
                                        className="p-1.5 text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </>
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
          </>
        ) : (
          <>
            {/* Live Dashboard Detail Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2E5EB] pb-5">
              <div className="space-y-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedDashboardId(null)}
                  className="text-xs font-medium text-[#6B7280] hover:text-[#991B1B] inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>بازگشت به لیست داشبوردها</span>
                </button>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
                  <h1 className="text-2xl font-bold text-[#181B20] tracking-tight truncate">
                    {isViewingAllWidgets ? 'همه ویجت‌های داشبورد' : selectedDashboard?.title}
                  </h1>
                  {!isViewingAllWidgets && selectedDashboard && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{selectedDashboard.category || 'عمومی'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {displayedWidgets.length} ویجت
                      </span>
                      {selectedDashboard.isDefault && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#991B1B] font-medium">پیش‌فرض</span>
                        </>
                      )}
                    </>
                  )}
                </div>
                <p className="text-sm text-[#4B5563]">
                  {isViewingAllWidgets
                    ? 'نمایش یکجای تمام نودهای نمایشگر در جریان‌های فضای کاری.'
                    : selectedDashboard?.description ||
                      'خروجی لحظه‌ای ویجت‌های انتخاب‌شده در این داشبورد.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 self-start md:self-end">
                <select
                  value={selectedDashboardId ?? ALL_WIDGETS_ID}
                  onChange={(e) => setSelectedDashboardId(e.target.value)}
                  aria-label="تعویض سریع داشبورد"
                  className="px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#181B20] focus:outline-none focus:border-[#991B1B]"
                >
                  {dashboards.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                  <option value={ALL_WIDGETS_ID}>همه ویجت‌ها</option>
                </select>

                {canEdit && selectedDashboard && (
                  <button
                    type="button"
                    onClick={() => setModalState({ mode: 'edit', target: selectedDashboard })}
                    className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D1D5DB] rounded-md text-[#181B20] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>مدیریت ویجت‌ها</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onGoToCanvas}
                  className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D1D5DB] rounded-md text-[#181B20] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  بوم جریان
                </button>
              </div>
            </div>

            {/* Quick trigger bar for related flows */}
            {sourceNodes.length > 0 && (
              <section className="space-y-2.5">
                <div className="text-xs font-semibold text-[#374151]">
                  ارسال سریع داده به جریان‌های مرتبط
                </div>
                <div className="flex flex-wrap gap-2">
                  {sourceNodes.map(({ flow, node: src }) => (
                    <button
                      key={`${flow.id}-${src.id}`}
                      type="button"
                      onClick={() => onTriggerNode(flow.id, src.id)}
                      className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D1D5DB] hover:border-[#991B1B] hover:text-[#991B1B] text-[#181B20] rounded-md flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{src.name || src.type}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {displayedWidgets.length === 0 ? (
              <div className="bg-white border border-[#E2E5EB] rounded-lg p-12 text-center space-y-3">
                <div className="text-sm font-semibold text-[#181B20]">
                  {isViewingAllWidgets
                    ? 'هنوز هیچ نود نمایشگری در جریان‌ها وجود ندارد'
                    : 'هیچ ویجتی به این داشبورد اضافه نشده است'}
                </div>
                <div className="text-xs text-[#6B7280] max-w-md mx-auto">
                  {isViewingAllWidgets
                    ? 'از پالت بوم جریان، یکی از نودهای عقربه، نمودار خطی، دما و رطوبت، جدول، نمایش متن یا کلید وضعیت را اضافه کنید.'
                    : 'با کلیک روی دکمه مدیریت ویجت‌ها می‌توانید نودهای نمایشگر مورد نظر خود را به این داشبورد متصل و مرتب کنید.'}
                </div>
                {!isViewingAllWidgets && selectedDashboard && canEdit ? (
                  <button
                    type="button"
                    onClick={() => setModalState({ mode: 'edit', target: selectedDashboard })}
                    className="px-4 py-2 text-xs font-semibold bg-[#991B1B] text-white rounded-md hover:bg-[#7F1D1D] cursor-pointer"
                  >
                    افزودن ویجت به داشبورد
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onGoToCanvas}
                    className="px-4 py-2 text-xs font-semibold bg-[#991B1B] text-white rounded-md hover:bg-[#7F1D1D] cursor-pointer"
                  >
                    رفتن به بوم جریان
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {displayedWidgets.map(({ flow, node }) => {
                  const live = values[node.id];
                  const isChart = node.type === 'ui_chart';
                  const isEnvChart = node.type === 'ui_env_chart';
                  const isTable = node.type === 'ui_table';

                  return (
                    <div
                      key={node.id}
                      className={`bg-white border border-[#E2E5EB] rounded-lg p-5 flex flex-col justify-between gap-4 ${
                        isTable || isEnvChart
                          ? 'md:col-span-2 lg:col-span-3'
                          : isChart
                          ? 'md:col-span-2 lg:col-span-2'
                          : ''
                      }`}
                    >
                      <div>
                        <div className="text-xs text-[#6B7280] flex items-center gap-1.5 mb-1">
                          <span>{flow.label}</span>
                          <span aria-hidden="true">·</span>
                          <span>{node.group || 'عمومی'}</span>
                        </div>
                        <h2 className="text-base font-semibold text-[#181B20]">
                          {node.label || node.name}
                        </h2>
                      </div>

                      {node.type === 'ui_gauge' && (
                        <div className="space-y-3">
                          <SemiGauge
                            value={typeof live?.value === 'number' ? live.value : 0}
                            min={node.min ?? 0}
                            max={node.max ?? 100}
                            unit={node.unit ?? ''}
                          />
                          <MiniTrend
                            history={live?.history ?? []}
                            min={node.min ?? 0}
                            max={node.max ?? 100}
                          />
                        </div>
                      )}

                      {node.type === 'ui_chart' && <SensorLineChartWidget node={node} live={live} />}

                      {node.type === 'ui_env_chart' && (
                        <EnvTrendChartWidget node={node} live={live} />
                      )}

                      {node.type === 'ui_table' && (
                        <SensorTableWidget
                          node={node}
                          live={live}
                          onClear={() => onClearTableRows(node.id)}
                        />
                      )}

                      {node.type === 'ui_text' && (
                        <div className="bg-[#F7F8FA] border border-[#E5E7EB] rounded-md p-4 min-h-[84px] flex items-center">
                          <div className="text-sm leading-relaxed text-[#181B20] break-words w-full">
                            {live?.value !== undefined
                              ? typeof live.value === 'object'
                                ? JSON.stringify(live.value)
                                : String(live.value)
                              : 'در انتظار دریافت اولین پیام از جریان...'}
                          </div>
                        </div>
                      )}

                      {node.type === 'ui_switch' &&
                        (() => {
                          const isOn = Boolean(live?.value);
                          return (
                            <div className="flex items-center justify-between py-4 px-4 rounded-md border border-[#E5E7EB] bg-[#F7F8FA]">
                              <div className="flex items-center gap-2.5">
                                <Lightbulb
                                  className={`w-5 h-5 ${
                                    isOn ? 'text-[#D97706]' : 'text-[#9CA3AF]'
                                  }`}
                                />
                                <span className="text-sm font-semibold text-[#181B20]">
                                  {live === undefined
                                    ? 'نامشخص'
                                    : isOn
                                    ? node.onLabel || 'روشن'
                                    : node.offLabel || 'خاموش'}
                                </span>
                              </div>
                              <span
                                className={`text-xs font-medium ${
                                  live === undefined
                                    ? 'text-[#6B7280]'
                                    : isOn
                                    ? 'text-[#15803D]'
                                    : 'text-[#6B7280]'
                                }`}
                              >
                                {live === undefined ? 'منتظر رویداد' : isOn ? 'فعال' : 'غیرفعال'}
                              </span>
                            </div>
                          );
                        })()}

                      <div className="flex items-center justify-between text-[11px] text-[#6B7280] pt-3 border-t border-[#F1F3F5]">
                        <span dir="ltr" className="font-mono">
                          {node.type}
                        </span>
                        <span className="font-mono tabular-nums">
                          {live?.updatedAt ? `به‌روزرسانی ${live.updatedAt}` : 'بدون داده'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {modalState && canEdit && (
        <DashboardManagerModal
          mode={modalState.mode}
          initial={modalState.target}
          availableWidgets={allWidgets}
          saving={saving}
          onClose={() => {
            if (!saving) setModalState(null);
          }}
          onSave={handleModalSave}
        />
      )}
    </div>
  );
};
