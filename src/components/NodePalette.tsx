import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Braces,
  Clock,
  Code2,
  Cpu,
  FileCode2,
  Gauge,
  GitBranch,
  LineChart,
  Play,
  Radio,
  Search,
  SlidersHorizontal,
  Table2,
  Terminal,
  Thermometer,
  ToggleRight,
  Type,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS, NODE_CATALOG, PALETTE_ORDER } from '../data/nodeCatalog';
import type { NRNodeCategory, NRNodeType } from '../types/nodered';

export function getNodeIcon(type: NRNodeType, className = 'w-4 h-4') {
  switch (type) {
    case 'inject':
      return <Play className={className} />;
    case 'debug':
      return <Terminal className={className} />;
    case 'function':
      return <Code2 className={className} />;
    case 'custom_function':
      return <Braces className={className} />;
    case 'switch':
      return <GitBranch className={className} />;
    case 'change':
      return <SlidersHorizontal className={className} />;
    case 'template':
      return <FileCode2 className={className} />;
    case 'delay':
      return <Clock className={className} />;
    case 'mqtt_in':
      return <Radio className={className} />;
    case 'sensor_sim':
      return <Cpu className={className} />;
    case 'ui_gauge':
      return <Gauge className={className} />;
    case 'ui_text':
      return <Type className={className} />;
    case 'ui_switch':
      return <ToggleRight className={className} />;
    case 'ui_chart':
      return <LineChart className={className} />;
    case 'ui_env_chart':
      return <Thermometer className={className} />;
    case 'ui_table':
      return <Table2 className={className} />;
    default:
      return <Activity className={className} />;
  }
}

interface NodePaletteProps {
  onAddNode: (type: NRNodeType) => void;
  readOnly?: boolean;
}

const CATEGORY_ORDER: NRNodeCategory[] = ['common', 'function', 'network', 'dashboard'];

const CATEGORY_SHORT_LABELS: Record<NRNodeCategory | 'all', string> = {
  all: 'همه',
  common: 'عمومی',
  function: 'پردازش',
  network: 'اینترنت اشیا',
  dashboard: 'داشبورد',
};

const NODE_SEARCH_KEYWORDS: Partial<Record<NRNodeType, string[]>> = {
  inject: ['ورودی', 'تست', 'شروع', 'تایمر', 'دوره ای', 'trigger', 'input', 'json', 'payload'],
  debug: ['خروجی', 'لاگ', 'گزارش', 'خطا', 'مصرف', 'log', 'console', 'output', 'msg'],
  function: ['پردازش', 'داده', 'کد', 'اسکریپت', 'جاوااسکریپت', 'js', 'javascript', 'transform', 'filter', 'map'],
  custom_function: ['پردازش', 'داده', 'استریم', 'فیلتر', 'میانگین', 'جاوااسکریپت', 'js', 'stream', 'window', 'context', 'on start', 'state'],
  switch: ['شرط', 'مسیریابی', 'فیلتر', 'مقایسه', 'پردازش', 'داده', 'if', 'route', 'filter', 'branch'],
  change: ['تغییر', 'ویرایش', 'پردازش', 'داده', 'فیلد', 'حذف', 'ست', 'set', 'delete', 'transform', 'msg'],
  template: ['قالب', 'متن', 'فرمت', 'داده', 'mustache', 'string', 'format'],
  delay: ['تاخیر', 'تأخیر', 'مکث', 'صبر', 'تایمر', 'زمان', 'wait', 'throttle', 'timer', 'ms'],
  mqtt_in: ['اینترنت اشیا', 'سنسور', 'حسگر', 'شبکه', 'بروکر', 'تاپیک', 'iot', 'mqtt', 'broker', 'topic', 'telemetry', 'sensor'],
  sensor_sim: ['اینترنت اشیا', 'سنسور', 'حسگر', 'شبیه ساز', 'نویز', 'خطا', 'دما', 'رطوبت', 'iot', 'sensor', 'noise', 'gaussian', 'uniform', 'spike', 'error'],
  ui_gauge: ['اینترنت اشیا', 'سنسور', 'حسگر', 'دما', 'عقربه', 'گیج', 'داشبورد', 'gauge', 'meter', 'number'],
  ui_text: ['متن', 'وضعیت', 'هشدار', 'اعلان', 'داشبورد', 'text', 'alert', 'status'],
  ui_switch: ['کلید', 'کنترل', 'روشن', 'خاموش', 'وضعیت', 'اینترنت اشیا', 'indicator', 'toggle', 'on', 'off'],
  ui_chart: ['نمودار', 'چارت', 'روند', 'سنسور', 'حسگر', 'داده', 'chart', 'line', 'graph', 'timeseries'],
  ui_table: ['جدول', 'داده', 'گزارش', 'رکورد', 'فیلتر', 'سنسور', 'حسگر', 'table', 'grid', 'rows'],
  ui_env_chart: ['دما', 'رطوبت', 'محیط', 'سنسور', 'حسگر', 'نمودار', 'اینترنت اشیا', 'iot', 'temp', 'humidity', 'env'],
};

function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const NodePalette: React.FC<NodePaletteProps> = ({ onAddNode, readOnly = false }) => {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<NRNodeCategory | 'all'>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.key === '/' && !isEditable) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const { grouped, flatMatches } = useMemo(() => {
    const q = normalizeSearchText(query);
    const terms = q ? q.split(' ').filter(Boolean) : [];
    const map = new Map<NRNodeCategory, NRNodeType[]>();
    const flat: NRNodeType[] = [];
    CATEGORY_ORDER.forEach((cat) => map.set(cat, []));

    for (const type of PALETTE_ORDER) {
      const def = NODE_CATALOG[type];
      if (activeCategory !== 'all' && def.category !== activeCategory) continue;

      const haystack = normalizeSearchText(
        [
          type,
          def.label,
          def.labelFa,
          def.descriptionFa,
          CATEGORY_LABELS[def.category],
          ...(NODE_SEARCH_KEYWORDS[type] ?? []),
        ].join(' ')
      );
      const matches = terms.length === 0 || terms.every((term) => haystack.includes(term));
      if (matches) {
        map.get(def.category)?.push(type);
        flat.push(type);
      }
    }
    return { grouped: map, flatMatches: flat };
  }, [query, activeCategory]);

  const isFiltering = query.trim().length > 0 || activeCategory !== 'all';

  function resetFilters() {
    setQuery('');
    setActiveCategory('all');
    inputRef.current?.focus();
  }

  return (
    <aside className="w-full lg:w-[244px] shrink-0 bg-white border-l border-[#E2E5EB] flex flex-col min-h-0">
      <div className="p-3 border-b border-[#E2E5EB] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#374151]">پالت نودها</span>
          <span className="text-[11px] font-mono tabular-nums text-[#6B7280]">
            {flatMatches.length} نود
          </span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('');
                inputRef.current?.blur();
              } else if (e.key === 'Enter' && flatMatches.length > 0 && !readOnly) {
                e.preventDefault();
                onAddNode(flatMatches[0]);
              }
            }}
            placeholder="جستجوی سریع نود... (/)"
            aria-label="جستجوی سریع نودها"
            className="w-full pr-8 pl-7 py-1.5 text-xs bg-[#F7F8FA] border border-[#E2E5EB] rounded-md text-[#181B20] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#991B1B] transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="پاک کردن جستجو"
              className="p-0.5 text-[#9CA3AF] hover:text-[#181B20] absolute left-2 top-1/2 -translate-y-1/2 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1" role="tablist" aria-label="فیلتر دسته‌بندی نودها">
          {(['all', ...CATEGORY_ORDER] as const).map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveCategory(cat)}
                className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#181B20] text-white'
                    : 'bg-[#F4F5F7] text-[#4B5563] hover:bg-[#E5E7EB] hover:text-[#181B20]'
                }`}
              >
                {CATEGORY_SHORT_LABELS[cat]}
              </button>
            );
          })}
        </div>

        {isFiltering && (
          <div className="flex items-center justify-between text-[11px] text-[#6B7280] pt-0.5">
            <span className="truncate">
              {flatMatches.length > 0 ? 'Enter برای افزودن اولین نتیجه' : 'نتیجه‌ای یافت نشد'}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="text-[#991B1B] hover:underline shrink-0 cursor-pointer"
            >
              بازنشانی
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {CATEGORY_ORDER.map((category) => {
          const items = grouped.get(category) ?? [];
          if (items.length === 0) return null;
          return (
            <div key={category}>
              <div className="flex items-center justify-between text-[11px] font-medium text-[#6B7280] mb-2 px-0.5">
                <span>{CATEGORY_LABELS[category]}</span>
                <span className="font-mono tabular-nums text-[10px]">{items.length}</span>
              </div>
              <div className="space-y-1.5">
                {items.map((type) => {
                  const def = NODE_CATALOG[type];
                  const isTopMatch = query.trim().length > 0 && flatMatches[0] === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      draggable={!readOnly}
                      disabled={readOnly}
                      onDragStart={(e) => {
                        if (readOnly) {
                          e.preventDefault();
                          return;
                        }
                        e.dataTransfer.setData('application/x-nodered-node', type);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => {
                        if (!readOnly) onAddNode(type);
                      }}
                      title={
                        readOnly
                          ? `${def.descriptionFa} (حالت مشاهده — فقط مدیر و ویرایشگر می‌توانند نود اضافه کنند)`
                          : `${def.descriptionFa} — برای افزودن کلیک کنید یا روی بوم بکشید`
                      }
                      className={`w-full flex items-center gap-2 rounded-md border bg-white transition-colors text-right overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#991B1B]/40 ${
                        readOnly
                          ? 'opacity-70 cursor-not-allowed border-[#E2E5EB]'
                          : isTopMatch
                          ? 'border-[#991B1B] shadow-[0_0_0_1px_rgba(153,27,27,0.12)] hover:bg-[#F9FAFB] cursor-grab active:cursor-grabbing'
                          : 'border-[#E2E5EB] hover:border-[#9CA3AF] hover:bg-[#F9FAFB] cursor-grab active:cursor-grabbing'
                      }`}
                    >
                      <span
                        className="w-8 h-9 shrink-0 flex items-center justify-center text-[#1F2937] border-l border-black/10"
                        style={{ backgroundColor: def.color }}
                      >
                        {getNodeIcon(type, 'w-3.5 h-3.5')}
                      </span>
                      <span className="min-w-0 flex-1 py-1.5 pl-2">
                        <span className="block text-xs font-medium text-[#181B20] truncate">
                          {def.labelFa}
                        </span>
                        <span
                          dir="ltr"
                          className="block text-[10px] font-mono text-[#6B7280] truncate text-right"
                        >
                          {def.label}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {flatMatches.length === 0 && (
          <div className="text-center py-6 space-y-2.5">
            <div className="text-xs text-[#6B7280]">نودی با این جستجو پیدا نشد.</div>
            <button
              type="button"
              onClick={resetFilters}
              className="px-3 py-1.5 text-xs font-medium text-[#181B20] bg-white border border-[#D1D5DB] rounded-md hover:border-[#991B1B] hover:text-[#991B1B] transition-colors cursor-pointer"
            >
              پاک کردن فیلترها
            </button>
          </div>
        )}
      </div>

      <div className="p-3 border-t border-[#E2E5EB] bg-[#FAFAFB] text-[11px] leading-relaxed text-[#6B7280]">
        {readOnly
          ? 'حالت فقط خواندنی (Viewer): افزودن نود غیرفعال است.'
          : 'برای افزودن، نود را کلیک کنید یا روی بوم بکشید.'}
      </div>
    </aside>
  );
};
