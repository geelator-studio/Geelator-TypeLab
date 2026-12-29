import React, { useEffect, useRef, useState } from 'react';
import { Settings2, Trash2, Upload, X } from 'lucide-react';
import type { StudioBrandKit, TypeLabSettings } from '../../types/deck';

interface BrandKitModalProps {
  open: boolean;
  brandKit: StudioBrandKit;
  settings: TypeLabSettings;
  onSave: (nextBrand: StudioBrandKit, nextSettings: TypeLabSettings) => void;
  onClose: () => void;
}

export const BrandKitModal: React.FC<BrandKitModalProps> = ({
  open,
  brandKit,
  settings,
  onSave,
  onClose
}) => {
  const [kit, setKit] = useState<StudioBrandKit>(brandKit);
  const [cfg, setCfg] = useState<TypeLabSettings>(settings);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setKit(brandKit);
    setCfg(settings);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, brandKit, settings, onClose]);

  if (!open) return null;

  const handleUploadLogo = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setKit(prev => ({ ...prev, logoDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="saas-modal-backdrop fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="saas-modal-panel saas-card rounded-3xl max-w-xl w-full p-6 space-y-5 my-8"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-400/30 text-violet-300 flex items-center justify-center shrink-0">
              <Settings2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                Studio Brand Kit &amp; Settings
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Identitas studio otomatis diterapkan di Slide Cover &amp; Thank You.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="pressable w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Studio Identity */}
        <div className="space-y-3">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            1. Profil Studio Default
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Nama Studio / Foundry</label>
              <input
                type="text"
                value={kit.studioName}
                onChange={e => setKit(p => ({ ...p, studioName: e.target.value }))}
                placeholder="Geelator Foundry"
                className="w-full h-9 bg-[#09090b] border border-white/[0.1] focus:border-violet-400/60 rounded-xl px-3 text-xs text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Tagline Studio</label>
              <input
                type="text"
                value={kit.studioTagline}
                onChange={e => setKit(p => ({ ...p, studioTagline: e.target.value }))}
                placeholder="Independent Type Foundry"
                className="w-full h-9 bg-[#09090b] border border-white/[0.1] focus:border-violet-400/60 rounded-xl px-3 text-xs text-white outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Teks Footer Slide Thank You</label>
            <input
              type="text"
              value={kit.studioFooter}
              onChange={e => setKit(p => ({ ...p, studioFooter: e.target.value }))}
              className="w-full h-9 bg-[#09090b] border border-white/[0.1] focus:border-violet-400/60 rounded-xl px-3 text-xs text-white outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0c0c10] border border-white/[0.08] rounded-2xl p-3">
            <div className="flex items-center gap-3">
              {kit.logoDataUrl ? (
                <img
                  src={kit.logoDataUrl}
                  alt="Logo Studio"
                  className="w-11 h-11 rounded-xl object-contain bg-[#15151c] border border-white/[0.1] p-1"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-[#15151c] border border-dashed border-white/[0.14] flex items-center justify-center text-[10px] text-zinc-500">
                  No Logo
                </div>
              )}
              <div>
                <div className="text-xs font-medium text-zinc-100">Logo Studio (.PNG / .SVG)</div>
                <div className="flex items-center gap-3 mt-1 text-[11px] text-zinc-400">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={kit.showLogoOnCover}
                      onChange={e => setKit(p => ({ ...p, showLogoOnCover: e.target.checked }))}
                      className="accent-[#a3e635]"
                    />
                    <span>Cover</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={kit.showLogoOnThankYou}
                      onChange={e => setKit(p => ({ ...p, showLogoOnThankYou: e.target.checked }))}
                      className="accent-[#a3e635]"
                    />
                    <span>Thank You</span>
                  </label>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="pressable h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>Unggah</span>
              </button>
              {kit.logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setKit(p => ({ ...p, logoDataUrl: null }))}
                  className="pressable w-8 h-8 rounded-full bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/25 text-rose-300 flex items-center justify-center cursor-pointer"
                  title="Hapus logo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/svg+xml,image/webp,image/jpeg"
                className="hidden"
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadLogo(f);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        </div>

        {/* Flow-Inbox & Optional Gemini API */}
        <div className="space-y-3 pt-4 border-t border-white/[0.08]">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            2. Flow-Inbox &amp; Gemini API (Opsional)
          </h4>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              Sub-Folder Inbox Default
            </label>
            <input
              type="text"
              value={cfg.defaultInboxFolderName}
              onChange={e => setCfg(p => ({ ...p, defaultInboxFolderName: e.target.value }))}
              placeholder="Downloads\Flow-Inbox"
              className="w-full h-9 bg-[#09090b] border border-white/[0.1] focus:border-violet-400/60 rounded-xl px-3 text-xs font-mono text-zinc-100 outline-none"
            />
          </div>

          <div className="bg-[#0c0c10] border border-white/[0.08] rounded-2xl p-3.5 space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-zinc-100">
                  Aktifkan Gemini Image API Langsung
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  Biarkan OFF (gratis) untuk memakai alur <strong className="text-zinc-200">Google Flow + Flow-Inbox</strong>.
                </div>
              </div>
              <input
                type="checkbox"
                checked={cfg.enableGeminiApi}
                onChange={e => setCfg(p => ({ ...p, enableGeminiApi: e.target.checked }))}
                className="w-4 h-4 accent-[#a3e635]"
              />
            </label>

            {cfg.enableGeminiApi && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-white/[0.07]">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Google AI Studio API Key</label>
                  <input
                    type="password"
                    value={cfg.geminiApiKey}
                    onChange={e => setCfg(p => ({ ...p, geminiApiKey: e.target.value }))}
                    placeholder="AIzaSy..."
                    className="w-full h-8 bg-[#09090b] border border-white/[0.1] rounded-xl px-2.5 text-xs font-mono text-zinc-100 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Model Image ID</label>
                  <input
                    type="text"
                    value={cfg.geminiImageModel}
                    onChange={e => setCfg(p => ({ ...p, geminiImageModel: e.target.value }))}
                    className="w-full h-8 bg-[#09090b] border border-white/[0.1] rounded-xl px-2.5 text-xs font-mono text-zinc-100 outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="pressable h-9 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-zinc-300 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(kit, cfg);
              onClose();
            }}
            className="saas-cta h-9 px-5 rounded-full text-xs font-semibold cursor-pointer"
          >
            Simpan Pengaturan
          </button>
        </div>
      </div>
    </div>
  );
};
