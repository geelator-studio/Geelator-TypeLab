import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Sparkles, X } from 'lucide-react';
import type { GlyphData } from '../types/studio';
import { GROUP_TOKENS } from '../engine/presets';
import { getAllLigatureSequences } from '../engine/registry';

interface PromptBuilderModalProps {
  open: boolean;
  glyphs: Record<string, GlyphData>;
  onClose: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

type FontStylePreset = 'exact' | 'techno' | 'sans' | 'comic' | 'script' | 'serif';

const STYLE_NOTES: Record<FontStylePreset, { label: string; desc: string }> = {
  exact: {
    label: 'Ikuti Persis Gambar Referensi',
    desc: 'the exact same typeface design, stroke weight, angle, corner geometry, and proportions'
  },
  techno: {
    label: 'Display Techno / Condensed',
    desc: 'the exact same geometric condensed techno typeface design, sharp angled corners, bold uniform stroke weight, and tight proportions'
  },
  sans: {
    label: 'Sans-Serif Modern',
    desc: 'the exact same clean modern sans-serif typeface design, consistent stroke contrast, and crisp geometry'
  },
  comic: {
    label: 'Comic / Bold Display',
    desc: 'the exact same bold chunky comic display typeface design, playful expressive angles, and solid heavy ink weight'
  },
  script: {
    label: 'Script / Brush',
    desc: 'the exact same expressive brush script typeface design, smooth organic curves, and consistent calligraphic stroke flow'
  },
  serif: {
    label: 'Serif / Editorial',
    desc: 'the exact same refined serif typeface design, matching serif terminals, stroke contrast, and classic proportions'
  }
};

const STRICT_RULES = `Strict rendering rules:
- Pure solid flat black (#000000) glyphs on a pure flat white (#FFFFFF) background.
- Every row aligned on a perfectly straight horizontal baseline with consistent proportions.
- Generous white space between every character so no two glyphs ever touch or merge.
- Flat 2D crisp vector-style sharp edges, high resolution, horizontal 16:9 canvas with clean white margins.
- DO NOT include any title, font name, row labels, border, grid lines, box frames, shadows, gradients, textures, or extra characters.`;

export const PromptBuilderModal: React.FC<PromptBuilderModalProps> = ({
  open,
  glyphs,
  onClose,
  onToast
}) => {
  const [stylePreset, setStylePreset] = useState<FontStylePreset>('exact');
  const [onlyMissingPro, setOnlyMissingPro] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const ligSeqs = useMemo(() => getAllLigatureSequences(), [open]);

  const prompts = useMemo(() => {
    const styleDesc = STYLE_NOTES[stylePreset].desc;

    const promptUpper = `Using the attached font specimen image strictly as the style reference, recreate ONLY the complete uppercase alphabet (A–Z) in ${styleDesc}.

Layout (2 clean horizontal rows, 13 letters per row, wide even spacing between letters):
Row 1: A B C D E F G H I J K L M
Row 2: N O P Q R S T U V W X Y Z

${STRICT_RULES}`;

    const promptLower = `Using the attached font specimen image strictly as the style reference, recreate ONLY the complete lowercase alphabet (a–z) in ${styleDesc}.

Layout (2 clean horizontal rows, 13 letters per row, wide even spacing between letters):
Row 1: a b c d e f g h i j k l m
Row 2: n o p q r s t u v w x y z

Additional note: Keep consistent x-height, ascenders (b d f h k l t), and descenders (g j p q y).

${STRICT_RULES}`;

    const promptNumSym = `Using the attached font specimen image strictly as the style reference, generate a clean specimen sheet containing ALL 10 numerals and ALL 32 basic punctuation/symbols (exactly 42 characters total) in ${styleDesc}.

Arrange in 4 clean horizontal rows in this EXACT order (do not skip or duplicate any symbol):
Row 1 (10 numerals): 0  1  2  3  4  5  6  7  8  9
Row 2 (10 symbols): !  @  #  $  %  ^  &  *  (  )
Row 3 (11 symbols): ?  /  +  -  =  :  ;  ,  .  '  "
Row 4 (11 symbols): <  >  [  ]  {  }  \\  |  _  ~  —

Important shape distinctions (do not confuse similar symbols):
- Row 2 ends with parentheses ( ) ; Row 4 has square brackets [ ] and curly braces { }.
- Row 3 ends with single apostrophe ' (1 high mark) followed by double quote " (2 side-by-side high marks).
- Keep hyphen - (short middle bar in Row 3), underscore _ (low baseline bar in Row 4), and em-dash — (extra-long middle bar at the end of Row 4) clearly distinct.
- Forward slash / leans right in Row 3; backslash \\ leans left in Row 4; vertical pipe | is straight upright in Row 4.

${STRICT_RULES}`;

    const allPro = GROUP_TOKENS.punctPro;
    const proList = onlyMissingPro ? allPro.filter(ch => !glyphs[ch]?.contours?.length) : allPro;
    const half = Math.ceil(proList.length / 2);
    const proRow1 = proList.slice(0, half).join('  ');
    const proRow2 = proList.slice(half).join('  ');

    const promptPro = proList.length
      ? `Using the attached font specimen image strictly as the style reference, generate a clean specimen sheet containing these ${proList.length} extended commercial symbols (currency, math, trademarks & marks) in ${styleDesc}.

Arrange in ${proRow2 ? '2 clean horizontal rows' : '1 clean horizontal row'} in this EXACT order (do not skip or duplicate any symbol):
Row 1: ${proRow1}${proRow2 ? `\nRow 2: ${proRow2}` : ''}

Important shape distinctions:
- Currency symbols (€ Euro, £ British Pound Sterling, ¥ Yen, ¢ Cent) must match the exact stroke thickness and slant of the reference typeface.
- Copyright © and Registered ® have a crisp outer ring with C and R centered cleanly inside; Trademark ™ has small superscript TM.
- Keep Per Mille ‰ clearly distinct with TWO small circles at the bottom-right, and Degree ° as a small raised circle at cap height.
- Math operators (± plus-minus, × multiply, ÷ divide, ≠ not equal, ≤ less-or-equal, ≥ greater-or-equal) must have sharp clean alignment.
- Backtick \` leans left-down; acute ´ leans right-up; ¡ and ¿ are inverted exclamation and question marks.

${STRICT_RULES}`
      : 'Semua 19 simbol Pro & Mata Uang sudah terisi di proyek Anda! Matikan filter "Hanya yang masih kosong" jika tetap ingin menyalin prompt lengkap.';

    const lowerLigs = ligSeqs.filter(s => s === s.toLowerCase());
    const upperLigs = ligSeqs.filter(s => s !== s.toLowerCase());
    const ligRowsText = [
      lowerLigs.length ? `Row 1 (lowercase ligatures): ${lowerLigs.join('    ')}` : '',
      upperLigs.length ? `Row ${lowerLigs.length ? '2' : '1'} (uppercase/mixed ligatures): ${upperLigs.join('    ')}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    const promptLiga = `Using the attached font specimen image strictly as the style reference, design a clean typographic ligature specimen sheet containing exactly ${ligSeqs.length} stylized interlocking ligatures in ${styleDesc}.

Arrange in clean horizontal rows:
${ligRowsText}

Ligature design rules:
- Inside each ligature (e.g., f+i, f+l, f+f, f+f+i, A+E, O+E, O+O, S+T), visually merge, interlock, or share strokes cleanly so each group forms one cohesive custom typographic unit.
- Leave VERY WIDE white space between separate ligatures on each row (at least 3x wider than the gap inside a ligature) so each ligature stands out clearly as its own block.

${STRICT_RULES}`;

    return [
      {
        id: 'upper',
        badge: 'Sheet 1 · 26',
        title: 'Huruf Besar (A–Z)',
        hint: 'Preset Slicer: chip A-Z',
        text: promptUpper
      },
      {
        id: 'lower',
        badge: 'Sheet 2 · 26',
        title: 'Huruf Kecil (a–z)',
        hint: 'Preset Slicer: chip a-z',
        text: promptLower
      },
      {
        id: 'numsym',
        badge: 'Sheet 3 · 42',
        title: 'Angka 0–9 + 32 Simbol Dasar',
        hint: 'Preset Slicer: chip 0-9 + Simbol (32)',
        text: promptNumSym
      },
      {
        id: 'pro',
        badge: `Sheet 4 · ${proList.length}`,
        title: 'Simbol Pro, Mata Uang & Envato',
        hint: 'Preset Slicer: Simbol Pro (19) atau Auto-Simbol di Glyphs',
        text: promptPro
      },
      {
        id: 'ligatures',
        badge: `Sheet 5 · ${ligSeqs.length}`,
        title: `OpenType Ligatures (${ligSeqs.join(' ')})`,
        hint: 'Preset Slicer: tombol Ligatures',
        text: promptLiga
      }
    ];
  }, [stylePreset, onlyMissingPro, glyphs, ligSeqs]);

  if (!open) return null;

  const copyPrompt = async (id: string, title: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedId(id);
    onToast(`Prompt "${title}" berhasil disalin ke clipboard!`, 'success');
    window.setTimeout(() => setCopiedId(cur => (cur === id ? null : cur)), 2000);
  };

  return (
    <div
      id="promptBuilderModal"
      className="saas-modal-backdrop fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="saas-modal-panel saas-card rounded-3xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-[#0f0f14]">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-400/30 text-violet-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                  Prompt AI Specimen Generator
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-[#a3e635]/15 border border-[#a3e635]/30 text-[10px] font-mono font-semibold text-[#bef264]">
                  Envato Ready
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Lampirkan gambar referensi font di Gemini / ChatGPT, lalu salin prompt 1-klik di bawah ini.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="pressable w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Options Bar */}
        <div className="px-5 py-3 border-b border-white/[0.07] bg-[#121216] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-zinc-400 font-medium">Gaya Referensi:</span>
            <select
              value={stylePreset}
              onChange={e => setStylePreset(e.target.value as FontStylePreset)}
              className="h-8 bg-[#09090b] border border-white/[0.1] focus:border-violet-400/60 rounded-xl px-2.5 text-zinc-100 font-medium outline-none"
            >
              {Object.entries(STYLE_NOTES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyMissingPro}
              onChange={e => setOnlyMissingPro(e.target.checked)}
              className="accent-[#a3e635]"
            />
            <span>Sheet 4 hanya minta Simbol Pro yang masih kosong</span>
          </label>
        </div>

        {/* Prompt Cards */}
        <div className="p-5 overflow-y-auto space-y-3.5">
          {prompts.map(item => {
            const isCopied = copiedId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-white/[0.08] bg-[#0c0c10] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.09] text-[10px] font-mono font-semibold text-zinc-300">
                        {item.badge}
                      </span>
                      <h3 className="text-xs sm:text-sm font-semibold text-white">{item.title}</h3>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-0.5">{item.hint}</p>
                  </div>
                  <button
                    type="button"
                    data-copy-prompt={item.id}
                    onClick={() => void copyPrompt(item.id, item.title, item.text)}
                    className={`pressable h-8 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 ${
                      isCopied
                        ? 'bg-[#a3e635] text-zinc-950'
                        : 'saas-cta'
                    }`}
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{isCopied ? 'Tersalin' : 'Copy Prompt'}</span>
                  </button>
                </div>

                <textarea
                  readOnly
                  rows={item.id === 'numsym' || item.id === 'pro' ? 6 : 4}
                  value={item.text}
                  onFocus={e => e.currentTarget.select()}
                  className="w-full bg-[#121216] border border-white/[0.07] rounded-xl p-3 text-[11px] font-mono text-zinc-300 leading-relaxed resize-y outline-none"
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
