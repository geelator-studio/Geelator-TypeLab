import React from 'react';
import { Check, Plus, Trash2, X, Zap } from 'lucide-react';
import type { BatchSheetItem } from '../../types/studio';

interface BatchQueueBarProps {
  sheets: BatchSheetItem[];
  activeSheetId: string | null;
  onSelectSheet: (id: string) => void;
  onRemoveSheet: (id: string) => void;
  onAddMoreFiles: () => void;
  onTraceAllSheets: () => void;
  onClearQueue: () => void;
}

export const BatchQueueBar: React.FC<BatchQueueBarProps> = ({
  sheets,
  activeSheetId,
  onSelectSheet,
  onRemoveSheet,
  onAddMoreFiles,
  onTraceAllSheets,
  onClearQueue
}) => {
  if (!sheets.length) return null;

  const totalActiveBoxes = sheets.reduce((s, sh) => s + (sh.summary?.active ?? sh.boxes.length), 0);

  return (
    <div className="saas-card rounded-2xl p-2.5 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-[11px]">
          <span className="font-semibold text-zinc-200 tracking-tight">
            Batch Queue ({sheets.length})
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[#a3e635]/14 border border-[#a3e635]/30 text-[#bef264] font-mono text-[10px] font-semibold tabular-nums">
            {totalActiveBoxes} kotak aktif
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={onAddMoreFiles}
            className="pressable h-7 px-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Tambah Sheet</span>
          </button>
          {sheets.length > 1 && (
            <>
              <button
                type="button"
                onClick={onTraceAllSheets}
                className="saas-cta h-7 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Zap className="w-3 h-3" />
                <span>Trace Semua ({sheets.length})</span>
              </button>
              <button
                type="button"
                onClick={onClearQueue}
                className="pressable h-7 px-2.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Bersihkan</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {sheets.map((sh, idx) => {
          const active = sh.id === activeSheetId;
          const s = sh.summary;
          return (
            <div
              key={sh.id}
              onClick={() => onSelectSheet(sh.id)}
              className={`pressable shrink-0 flex items-center gap-2 p-1.5 pr-2 rounded-xl border cursor-pointer max-w-[235px] ${
                active
                  ? 'border-violet-400/60 bg-violet-500/[0.12] shadow-sm shadow-violet-500/15'
                  : 'border-white/[0.08] bg-[#0c0c10] hover:border-white/[0.16]'
              }`}
            >
              <img
                src={sh.thumbUrl}
                alt={sh.name}
                className="w-10 h-8 rounded-lg object-contain bg-white border border-white/[0.1] shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-mono text-zinc-500">#{idx + 1}</span>
                  {sh.svgVectorData && (
                    <span className="px-1 rounded bg-[#a3e635]/20 text-[#bef264] text-[9px] font-mono font-bold shrink-0">
                      SVG
                    </span>
                  )}
                  <span className="text-[11px] font-medium text-zinc-100 truncate">{sh.name}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-mono mt-0.5 tabular-nums">
                  <span className="text-zinc-300">{s?.active ?? sh.boxes.length}k</span>
                  {s && (
                    <>
                      <span className="inline-flex items-center gap-0.5 text-[#a3e635]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#a3e635]" />
                        {s.green}
                      </span>
                      {s.amber > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-amber-300">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                          {s.amber}
                        </span>
                      )}
                      {s.red + s.unknown > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-rose-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                          {s.red + s.unknown}
                        </span>
                      )}
                    </>
                  )}
                  {sh.status === 'imported' && (
                    <span className="w-3.5 h-3.5 rounded-full bg-[#a3e635] text-zinc-950 flex items-center justify-center">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onRemoveSheet(sh.id);
                }}
                className="pressable w-5 h-5 rounded-full hover:bg-rose-500/20 text-zinc-500 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                title="Hapus sheet dari antrean"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
