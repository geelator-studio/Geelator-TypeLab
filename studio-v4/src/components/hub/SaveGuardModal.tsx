import React, { useEffect } from 'react';
import { Save } from 'lucide-react';

interface SaveGuardModalProps {
  open: boolean;
  workspaceName: 'Type Creator' | 'Mockup Deck';
  destinationLabel: string;
  projectLabel: string;
  onSaveAndProceed: () => void;
  onProceedWithoutSaving: () => void;
  onCancel: () => void;
}

export const SaveGuardModal: React.FC<SaveGuardModalProps> = ({
  open,
  workspaceName,
  destinationLabel,
  projectLabel,
  onSaveAndProceed,
  onProceedWithoutSaving,
  onCancel
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="saas-modal-backdrop fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={e => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="saas-modal-panel saas-card rounded-3xl max-w-md w-full p-6"
      >
        <div className="flex items-start gap-3.5 mb-5">
          <div className="w-10 h-10 rounded-2xl bg-violet-500/15 border border-violet-400/30 text-violet-300 flex items-center justify-center shrink-0">
            <Save className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white tracking-tight">
              Simpan Proyek Sebelum Berpindah?
            </h3>
            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
              Anda keluar dari <strong className="text-zinc-200">{workspaceName}</strong> menuju{' '}
              <strong className="text-white">{destinationLabel}</strong>. Simpan cadangan{' '}
              <code className="text-violet-300">{projectLabel}.json</code> terlebih dahulu?
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onSaveAndProceed}
            className="saas-cta w-full h-10 px-4 rounded-full font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Simpan .JSON &amp; Lanjutkan</span>
          </button>
          <button
            type="button"
            onClick={onProceedWithoutSaving}
            className="pressable w-full h-10 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-zinc-200 font-medium text-xs cursor-pointer"
          >
            Lanjutkan Tanpa Simpan
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="pressable w-full h-9 px-4 rounded-full text-zinc-400 hover:text-zinc-200 text-xs font-medium cursor-pointer"
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
};
