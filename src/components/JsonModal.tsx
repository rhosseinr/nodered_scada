import React, { useState } from 'react';
import { Check, Copy, Download, Upload, X } from 'lucide-react';
import type { NRFlow } from '../types/nodered';
import { exportFlowToNodeRedJson, importNodeRedJson } from '../utils/flowJson';

interface JsonModalProps {
  mode: 'export' | 'import';
  activeFlow: NRFlow;
  onClose: () => void;
  onImportFlow: (flow: NRFlow) => void;
}

export const JsonModal: React.FC<JsonModalProps> = ({
  mode: initialMode,
  activeFlow,
  onClose,
  onImportFlow,
}) => {
  const [mode, setMode] = useState<'export' | 'import'>(initialMode);
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const exportJson = exportFlowToNodeRedJson(activeFlow);

  function handleCopy() {
    navigator.clipboard?.writeText(exportJson).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  function handleDownload() {
    const blob = new Blob([exportJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeFlow.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImport() {
    const res = importNodeRedJson(importText);
    if (res.error || !res.flow) {
      setError(res.error ?? 'خطا در خواندن JSON');
      return;
    }
    setError(null);
    onImportFlow(res.flow);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-lg border border-[#E2E5EB] shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E5EB]">
          <div className="flex items-center gap-4">
            <h2 className="text-sm font-semibold text-[#181B20]">مدیریت JSON سازگار با Node-RED</h2>
            <div className="flex items-center bg-[#F4F5F7] rounded-md p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('export');
                  setError(null);
                }}
                className={`px-3 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'export' ? 'bg-white text-[#181B20] shadow-xs font-medium' : 'text-[#6B7280]'
                }`}
              >
                خروجی (Export)
              </button>
              <button
                type="button"
                onClick={() => setMode('import')}
                className={`px-3 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'import' ? 'bg-white text-[#181B20] shadow-xs font-medium' : 'text-[#6B7280]'
                }`}
              >
                ورودی (Import)
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#6B7280] hover:text-[#181B20] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex-1 overflow-y-auto space-y-3">
          {mode === 'export' ? (
            <>
              <p className="text-xs text-[#4B5563] leading-relaxed">
                این خروجی مستقیماً در منوی <strong className="font-semibold">Import</strong> در Node-RED واقعی قابل بارگذاری است.
              </p>
              <pre
                dir="ltr"
                className="text-[11px] font-mono leading-relaxed bg-[#181B20] text-[#E5E7EB] rounded-md p-4 overflow-auto max-h-[380px]"
              >
                {exportJson}
              </pre>
            </>
          ) : (
            <>
              <p className="text-xs text-[#4B5563] leading-relaxed">
                آرایه JSON خروجی‌گرفته‌شده از Node-RED را اینجا بچسبانید تا در یک تب جدید باز شود.
              </p>
              <textarea
                dir="ltr"
                rows={12}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={`[\n  { "id": "flow1", "type": "tab", "label": "جریان جدید" },\n  { "id": "n1", "type": "inject", "name": "شروع", "x": 140, "y": 120, "wires": [["n2"]] },\n  { "id": "n2", "type": "debug", "name": "لاگ", "x": 380, "y": 120, "wires": [] }\n]`}
                className="w-full p-3 text-[11px] font-mono leading-relaxed bg-[#F9FAFB] border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#991B1B]"
              />
              {error && <div className="text-xs text-[#B91C1C] font-medium">{error}</div>}
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#E2E5EB] bg-[#FAFAFB] flex items-center justify-end gap-2">
          {mode === 'export' ? (
            <>
              <button
                type="button"
                onClick={handleDownload}
                className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D1D5DB] text-[#181B20] rounded-md hover:bg-[#F3F4F6] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>دانلود فایل .json</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="px-4 py-2 text-xs font-medium bg-[#991B1B] text-white rounded-md hover:bg-[#7F1D1D] flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'کپی شد' : 'کپی در حافظه'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleImport}
              className="px-4 py-2 text-xs font-medium bg-[#991B1B] text-white rounded-md hover:bg-[#7F1D1D] flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>بارگذاری جریان</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
