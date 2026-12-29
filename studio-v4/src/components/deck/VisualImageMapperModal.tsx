import React, { useEffect } from 'react';
import { Check, Images, Wand2, X } from 'lucide-react';
import type { FlowInboxItem, SlideConfig } from '../../types/deck';

interface VisualImageMapperModalProps {
  open: boolean;
  slides: SlideConfig[];
  inboxItems: FlowInboxItem[];
  onAssignImageToSlide: (slideIndex: number, item: FlowInboxItem) => void;
  onAutoAssignAllInOrder: () => void;
  onClose: () => void;
}

export const VisualImageMapperModal: React.FC<VisualImageMapperModalProps> = ({
  open,
  slides,
  inboxItems,
  onAssignImageToSlide,
  onAutoAssignAllInOrder,
  onClose
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const findAssignedSlideIndex = (dataUrl: string): number =>
    slides.findIndex(
      sl => sl.background.source === 'image' && sl.background.imageDataUrl === dataUrl
    );

  return (
    <div
      className="saas-modal-backdrop fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="saas-modal-panel saas-card rounded-3xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] bg-[#0f0f14] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-400/30 text-violet-300 flex items-center justify-center shrink-0">
              <Images className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                Pasangkan Gambar Visual
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Lihat preview setiap gambar lalu pilih langsung slide tujuannya.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {inboxItems.length > 0 && (
              <button
                type="button"
                onClick={onAutoAssignAllInOrder}
                className="saas-cta h-8 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>
                  Auto-Pasang 01 → {String(Math.min(slides.length, inboxItems.length)).padStart(2, '0')}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="pressable w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body Grid */}
        <div className="p-5 flex-1 overflow-y-auto">
          {inboxItems.length === 0 ? (
            <div className="text-center py-16 text-zinc-400 text-sm">
              Belum ada gambar di Flow-Inbox. Unduh gambar dari Google Flow atau klik{' '}
              <strong className="text-zinc-200">+ Pilih Gambar / ZIP</strong> terlebih dahulu.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {inboxItems.map((item, idx) => {
                const assignedIdx = findAssignedSlideIndex(item.dataUrl);
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border overflow-hidden flex flex-col bg-[#0c0c10] transition-[border-color] duration-150 ${
                      assignedIdx >= 0
                        ? 'border-[#a3e635]/55'
                        : 'border-white/[0.08]'
                    }`}
                  >
                    <div className="relative aspect-[3/2] bg-[#09090b] overflow-hidden">
                      <img
                        src={item.dataUrl}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 backdrop-blur-sm text-[10px] font-mono text-zinc-200 border border-white/10">
                        #{idx + 1}
                      </span>
                      {assignedIdx >= 0 && (
                        <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-[#a3e635] text-zinc-950 text-[10px] font-bold inline-flex items-center gap-1 shadow">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                          <span>Slide #{String(assignedIdx + 1).padStart(2, '0')}</span>
                        </span>
                      )}
                    </div>

                    <div className="p-3 space-y-2">
                      <div className="text-[11px] font-mono text-zinc-400 truncate" title={item.name}>
                        {item.name}
                      </div>

                      <select
                        value={assignedIdx >= 0 ? String(assignedIdx) : ''}
                        onChange={e => {
                          if (e.target.value === '') return;
                          onAssignImageToSlide(Number(e.target.value), item);
                        }}
                        className="w-full h-8 bg-[#121218] border border-white/[0.1] focus:border-violet-400/60 rounded-xl px-2.5 text-xs text-zinc-100 outline-none"
                      >
                        <option value="">— Pilih Slide Tujuan —</option>
                        {slides.map((sl, sIdx) => (
                          <option key={sl.id} value={String(sIdx)}>
                            #{String(sIdx + 1).padStart(2, '0')} · {sl.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#0f0f14] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
          <span>
            Tips: Tarik kartu gambar di filmstrip kiri (<strong className="text-zinc-200">Geser BG</strong>) untuk menukar background antar-slide.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="pressable h-8 px-5 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
