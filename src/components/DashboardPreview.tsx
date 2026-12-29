import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Lightbulb, Play, Search, Trash2, X } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardValue, NRFlow, NRNode } from '../types/nodered';

interface DashboardPreviewProps {
  flows: NRFlow[];
  activeFlow: NRFlow;
  values: Record<string, DashboardValue>;
  onTriggerNode: (flowId: string, nodeId: string) => void;
  onClearTableRows: (nodeId: string) => void;
  onGoToCanvas: () => void;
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

export const DashboardPreview: React.FC<DashboardPreviewProps> = ({
  flows,
  activeFlow,
  values,
  onTriggerNode,
  onClearTableRows,
  onGoToCanvas,
}) => {
  const widgetNodes = flows.flatMap((flow) =>
    flow.nodes
      .filter(
        (n) =>
          n.type === 'ui_gauge' ||
          n.type === 'ui_text' ||
          n.type === 'ui_switch' ||
          n.type === 'ui_chart' ||
          n.type === 'ui_env_chart' ||
          n.type === 'ui_table'
      )
      .map((node) => ({ flow, node }))
  );

  const sourceNodes = activeFlow.nodes.filter((n) => n.type === 'inject' || n.type === 'mqtt_in');

  return (
    <div className="flex-1 overflow-y-auto bg-[#F4F5F7]">
      <div className="max-w-[1160px] mx-auto px-6 py-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2E5EB] pb-5">
          <div>
            <h1 className="text-2xl font-bold text-[#181B20] tracking-tight" style={{ textWrap: 'balance' }}>
              داشبورد زنده جریان‌ها
            </h1>
            <p className="text-sm text-[#4B5563] mt-1">
              خروجی لحظه‌ای نودهای نمایشگر (<span dir="ltr" className="font-mono text-xs">ui_gauge</span>،{' '}
              <span dir="ltr" className="font-mono text-xs">ui_chart</span>،{' '}
              <span dir="ltr" className="font-mono text-xs">ui_env_chart</span>،{' '}
              <span dir="ltr" className="font-mono text-xs">ui_table</span>،{' '}
              <span dir="ltr" className="font-mono text-xs">ui_text</span> و{' '}
              <span dir="ltr" className="font-mono text-xs">ui_switch</span>) روی این صفحه نشان داده می‌شود.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToCanvas}
            className="px-4 py-2 text-xs font-medium bg-white border border-[#D1D5DB] rounded-md text-[#181B20] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start"
          >
            بازگشت به بوم جریان
          </button>
        </div>

        {/* Quick trigger bar for active flow */}
        {sourceNodes.length > 0 && (
          <section className="space-y-3">
            <div className="text-xs font-semibold text-[#374151]">
              ارسال سریع داده به جریان «{activeFlow.label}»
            </div>
            <div className="flex flex-wrap gap-2">
              {sourceNodes.map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onTriggerNode(activeFlow.id, src.id)}
                  className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D1D5DB] hover:border-[#991B1B] hover:text-[#991B1B] text-[#181B20] rounded-md flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{src.name || src.type}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {widgetNodes.length === 0 ? (
          <div className="bg-white border border-[#E2E5EB] rounded-lg p-12 text-center">
            <div className="text-sm font-semibold text-[#181B20] mb-1">
              هنوز هیچ نود نمایشگری در جریان‌ها وجود ندارد
            </div>
            <div className="text-xs text-[#6B7280] mb-4">
              از پالت بوم جریان، یکی از نودهای عقربه، نمودار خطی، نمایش متن یا کلید وضعیت را اضافه و به جریان متصل کنید.
            </div>
            <button
              type="button"
              onClick={onGoToCanvas}
              className="px-4 py-2 text-xs font-medium bg-[#991B1B] text-white rounded-md hover:bg-[#7F1D1D] cursor-pointer"
            >
              رفتن به بوم جریان
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {widgetNodes.map(({ flow, node }) => {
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

                  {node.type === 'ui_env_chart' && <EnvTrendChartWidget node={node} live={live} />}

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

                  {node.type === 'ui_switch' && (() => {
                    const isOn = Boolean(live?.value);
                    return (
                      <div className="flex items-center justify-between py-4 px-4 rounded-md border border-[#E5E7EB] bg-[#F7F8FA]">
                        <div className="flex items-center gap-2.5">
                          <Lightbulb
                            className={`w-5 h-5 ${isOn ? 'text-[#D97706]' : 'text-[#9CA3AF]'}`}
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
      </div>
    </div>
  );
};
