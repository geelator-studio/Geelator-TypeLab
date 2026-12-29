import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Eye,
  Link2,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
  Trash2,
  X,
  Zap
} from 'lucide-react';
import type { FontMeta, GlyphData, KerningGroup, KerningState } from '../../types/studio';
import { normalizeContoursForCFF, getGlyphBounds } from '../../engine/geometry';
import {
  applyOpticalAutoSpacing,
  COMMON_KERNING_PAIRS,
  computeSmartAutoKerning,
  DEFAULT_KERNING_GROUPS,
  findGroupForChar,
  getGlyphSidebearings,
  getPairKerningInfo,
  setGlyphSidebearings
} from '../../engine/kerning';
import { MULTILINGUAL_RECIPES } from '../../engine/registry';
import {
  adaptProofTextToGlyphs,
  PROOF_CATEGORIES,
  type ProofCategoryId
} from '../../engine/spacingTests';

interface KerningTabProps {
  glyphs: Record<string, GlyphData>;
  meta: FontMeta;
  kerning: KerningState;
  resolvedPairs: Record<string, number>;
  defaultLsb: number;
  onUpdateGlyphs: (nextGlyphs: Record<string, GlyphData>, toastMsg?: string) => void;
  onUpdateKerning: (nextKerning: KerningState, toastMsg?: string) => void;
  onChangeMeta: (patch: Partial<FontMeta>) => void;
  onJumpToReview: () => void;
}

const QUICK_SB_CHARS = ['v', 'w', 'x', 'y', 'V', 'W', 'X', 'Y', 'A', 'T', 'L', 'F', 'P', 'o', 'a', 'n', 'H'];

const BASE_TO_ACCENTS: Record<string, string[]> = {};
MULTILINGUAL_RECIPES.forEach(([acc, base]) => {
  (BASE_TO_ACCENTS[base] ||= []).push(acc);
});

function drawGlyphVector(
  ctx: CanvasRenderingContext2D,
  glyph: GlyphData,
  originX: number,
  baselineY: number,
  scale: number,
  fillStyle: string
): void {
  const norm = normalizeContoursForCFF(glyph.contours);
  if (!norm.length) return;
  ctx.save();
  ctx.beginPath();
  norm.forEach(c => {
    if (c.length < 3) return;
    ctx.moveTo(originX + c[0].x * scale, baselineY - c[0].y * scale);
    const n = c.length;
    for (let i = 0; i < n; i++) {
      const a = c[i];
      const b = c[(i + 1) % n];
      const bx = originX + b.x * scale;
      const by = baselineY - b.y * scale;
      if (a.hOut || b.hIn) {
        const c1 = a.hOut || a;
        const c2 = b.hIn || b;
        ctx.bezierCurveTo(
          originX + c1.x * scale,
          baselineY - c1.y * scale,
          originX + c2.x * scale,
          baselineY - c2.y * scale,
          bx,
          by
        );
      } else {
        ctx.lineTo(bx, by);
      }
    }
    ctx.closePath();
  });
  ctx.fillStyle = fillStyle;
  ctx.fill('nonzero');
  ctx.restore();
}

function formatRuleLabel(ruleKey: string, groups: KerningGroup[]): string {
  const [lTok, rTok] = ruleKey.split('|');
  const fmt = (tok: string) => {
    if (tok.startsWith('grp:')) {
      const id = tok.slice(4);
      const g = groups.find(x => x.id === id);
      return g ? `[${g.members.join(' ')}]` : tok;
    }
    return tok.startsWith('ch:') ? `"${tok.slice(3)}"` : tok;
  };
  return `${fmt(lTok || '')} + ${fmt(rTok || '')}`;
}

export const KerningTab: React.FC<KerningTabProps> = ({
  glyphs,
  meta,
  kerning,
  resolvedPairs,
  defaultLsb,
  onUpdateGlyphs,
  onUpdateKerning,
  onChangeMeta,
  onJumpToReview
}) => {
  // Single-character glyphs present in project
  const singleChars = useMemo(
    () =>
      Object.keys(glyphs)
        .filter(k => k.length === 1 && glyphs[k]?.contours?.length > 0)
        .sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0)),
    [glyphs]
  );

  // Global Optical Auto-Spacing & Smart Auto-Kern parameters
  const [baseSb, setBaseSb] = useState<number>(() => Math.max(15, Math.min(80, defaultLsb || 40)));
  const [diagTightPct, setDiagTightPct] = useState<number>(65);
  const [targetGap, setTargetGap] = useState<number>(75);
  const [maxNegKern, setMaxNegKern] = useState<number>(-130);

  // Sidebearing Editor state (Left Panel)
  const [sbChar, setSbChar] = useState<string>('v');
  const [sbScope, setSbScope] = useState<'group' | 'single'>('group');

  // Group Editor state
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editGroupName, setEditGroupName] = useState<string>('');
  const [editGroupMembers, setEditGroupMembers] = useState<string>('');
  const [showAddGroup, setShowAddGroup] = useState<boolean>(false);
  const [newGroupName, setNewGroupName] = useState<string>('');
  const [newGroupMembers, setNewGroupMembers] = useState<string>('');

  // Visual Pair Kerning state (Right Panel)
  const [leftChar, setLeftChar] = useState<string>('v');
  const [rightChar, setRightChar] = useState<string>('a');
  const [pairScope, setPairScope] = useState<'group' | 'single'>('group');
  const [pairSearch, setPairSearch] = useState<string>('');
  const [listMode, setListMode] = useState<'common' | 'active'>('common');

  // Preview theme (DEFAULT = Terang / Light White Background, matching Fontself & eliminating dark-bg irradiation illusion!)
  const [lightPreview, setLightPreview] = useState<boolean>(true);

  // Fontself + thundernixon Live Proofing Pad & Sentence Proof state
  const [proofCat, setProofCat] = useState<ProofCategoryId>('ab');
  const [proofFontSize, setProofFontSize] = useState<number>(28);
  const [proofKernOn, setProofKernOn] = useState<boolean>(true);
  const [proofFallback, setProofFallback] = useState<boolean>(true);
  const [showPaulBarnes, setShowPaulBarnes] = useState<boolean>(false);

  // Ensure selected characters always point to glyphs that exist
  useEffect(() => {
    if (!singleChars.length) return;
    if (!glyphs[sbChar]) {
      const preferred = QUICK_SB_CHARS.find(c => !!glyphs[c]) || singleChars[0];
      setSbChar(preferred);
    }
    if (!glyphs[leftChar] || !glyphs[rightChar]) {
      const firstPair = COMMON_KERNING_PAIRS.find(p => !!glyphs[p[0]] && !!glyphs[p[1]]);
      if (firstPair) {
        setLeftChar(firstPair[0]);
        setRightChar(firstPair[1]);
      } else {
        setLeftChar(singleChars[0]);
        setRightChar(singleChars[Math.min(1, singleChars.length - 1)]);
      }
    }
  }, [singleChars, glyphs, sbChar, leftChar, rightChar]);

  const activeSbGroup = useMemo(() => findGroupForChar(kerning.groups, sbChar), [kerning.groups, sbChar]);
  const sbMetrics = useMemo(() => (glyphs[sbChar] ? getGlyphSidebearings(glyphs[sbChar]) : null), [glyphs, sbChar]);

  const leftGroup = useMemo(() => findGroupForChar(kerning.groups, leftChar), [kerning.groups, leftChar]);
  const rightGroup = useMemo(() => findGroupForChar(kerning.groups, rightChar), [kerning.groups, rightChar]);
  const pairInfo = useMemo(
    () => getPairKerningInfo(kerning, glyphs, leftChar, rightChar),
    [kerning, glyphs, leftChar, rightChar]
  );

  const canUseGroupPairScope = Boolean(leftGroup || rightGroup);
  const groupRuleKeyForActivePair = useMemo(() => {
    if (!canUseGroupPairScope) return null;
    const lTok = leftGroup ? `grp:${leftGroup.id}` : `ch:${leftChar}`;
    const rTok = rightGroup ? `grp:${rightGroup.id}` : `ch:${rightChar}`;
    return `${lTok}|${rTok}`;
  }, [canUseGroupPairScope, leftGroup, rightGroup, leftChar, rightChar]);

  const resolvedPairEntries = useMemo(
    () =>
      Object.entries(resolvedPairs)
        .filter(([, val]) => Math.round(val) !== 0)
        .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])),
    [resolvedPairs]
  );

  const availableCommonPairs = useMemo(
    () => COMMON_KERNING_PAIRS.filter(p => p.length === 2 && !!glyphs[p[0]] && !!glyphs[p[1]]),
    [glyphs]
  );

  // Core glyph vertical ink span to warn if negative Enter Line Gap becomes tighter than actual letters
  const coreInkSpan = useMemo(() => {
    let minY = 0;
    let maxY = meta.capHeight || 720;
    for (const ch of singleChars) {
      if (!/[A-Za-z0-9]/.test(ch)) continue;
      const bb = getGlyphBounds(glyphs[ch].contours);
      if (!bb) continue;
      if (bb.minY < minY) minY = bb.minY;
      if (bb.maxY > maxY) maxY = bb.maxY;
    }
    return Math.round(maxY - minY);
  }, [singleChars, glyphs, meta.capHeight]);

  const totalEnterUnits = Math.round((meta.ascender || 800) + Math.abs(meta.descender || -200) + (meta.lineGap || 0));
  const enterTightWarn = totalEnterUnits < coreInkSpan;

  const activeProofCategory = useMemo(
    () => PROOF_CATEGORIES.find(c => c.id === proofCat) || PROOF_CATEGORIES[0],
    [proofCat]
  );

  const adaptedParagraphs = useMemo(() => {
    let totalReplaced = 0;
    const paras = activeProofCategory.paragraphs.map(p => {
      const res = adaptProofTextToGlyphs(p, glyphs, proofFallback);
      totalReplaced += res.replacedCount;
      return res.adapted;
    });
    const barnes = activeProofCategory.paulBarnes
      ? adaptProofTextToGlyphs(activeProofCategory.paulBarnes, glyphs, proofFallback).adapted
      : '';
    return { paras, barnes, totalReplaced };
  }, [activeProofCategory, glyphs, proofFallback]);

  const handleSentenceClickToKern = () => {
    const sel = window.getSelection();
    if (!sel || !sel.focusNode || sel.focusNode.nodeType !== Node.TEXT_NODE) return;
    const txt = sel.focusNode.textContent || '';
    const off = sel.focusOffset;
    const candidates: Array<[string, string]> = [];
    if (off >= 1 && off < txt.length) candidates.push([txt[off - 1], txt[off]]);
    if (off >= 0 && off + 1 < txt.length) candidates.push([txt[off], txt[off + 1]]);
    if (off >= 2) candidates.push([txt[off - 2], txt[off - 1]]);
    for (const [c1, c2] of candidates) {
      if (c1 && c2 && !/\s/.test(c1) && !/\s/.test(c2) && glyphs[c1] && glyphs[c2]) {
        setLeftChar(c1);
        setRightChar(c2);
        return;
      }
    }
  };

  // --- Sidebearing Update (Group-Linked OR Single-Letter Override) ---
  const applySidebearingChange = (nextLsb: number, nextRsb: number) => {
    const cleanLsb = Math.max(-80, Math.min(240, Math.round(nextLsb)));
    const cleanRsb = Math.max(-80, Math.min(240, Math.round(nextRsb)));

    const targets = new Set<string>();
    if (sbScope === 'group' && activeSbGroup) {
      activeSbGroup.members.forEach(m => {
        if (glyphs[m]) targets.add(m);
        (BASE_TO_ACCENTS[m] || []).forEach(acc => {
          if (glyphs[acc]) targets.add(acc);
        });
      });
    } else if (glyphs[sbChar]) {
      targets.add(sbChar);
    }

    if (!targets.size) return;
    const nextGlyphs = { ...glyphs };
    targets.forEach(ch => {
      nextGlyphs[ch] = setGlyphSidebearings(nextGlyphs[ch], cleanLsb, cleanRsb);
    });
    onUpdateGlyphs(nextGlyphs);
  };

  // --- Pair Kerning Update (Group-Linked OR Single-Pair Override) ---
  const applyPairKerningValue = (rawVal: number, forceScope?: 'group' | 'single') => {
    const val = Math.max(-250, Math.min(150, Math.round(rawVal)));
    const scope = forceScope ?? (pairScope === 'group' && canUseGroupPairScope ? 'group' : 'single');
    const exactKey = `${leftChar}|${rightChar}`;

    if (scope === 'group' && groupRuleKeyForActivePair) {
      const nextGroupPairs = { ...kerning.groupPairs };
      const nextOverrides = { ...kerning.pairOverrides };
      // Clear exact override on this pair so group rule drives it directly
      delete nextOverrides[exactKey];
      if (val === 0) delete nextGroupPairs[groupRuleKeyForActivePair];
      else nextGroupPairs[groupRuleKeyForActivePair] = val;
      onUpdateKerning({ ...kerning, groupPairs: nextGroupPairs, pairOverrides: nextOverrides });
    } else {
      const nextOverrides = { ...kerning.pairOverrides };
      if (val === 0 && pairInfo.source !== 'group') {
        delete nextOverrides[exactKey];
      } else {
        // Explicit 0 override cancels an inherited group rule for this pair only!
        nextOverrides[exactKey] = val;
      }
      onUpdateKerning({ ...kerning, pairOverrides: nextOverrides });
    }
  };

  const clearPairOverride = () => {
    const exactKey = `${leftChar}|${rightChar}`;
    if (kerning.pairOverrides[exactKey] === undefined) return;
    const nextOverrides = { ...kerning.pairOverrides };
    delete nextOverrides[exactKey];
    onUpdateKerning(
      { ...kerning, pairOverrides: nextOverrides },
      `Override "${leftChar}${rightChar}" dihapus — kembali mengikuti aturan grup.`
    );
  };

  // --- Global 1-Click Handlers ---
  const handleRunOpticalSpacing = () => {
    if (!singleChars.length) return;
    const { nextGlyphs, updated } = applyOpticalAutoSpacing(glyphs, meta, baseSb, diagTightPct / 100);
    onUpdateGlyphs(
      nextGlyphs,
      `✨ Optical Auto-Spacing diterapkan ke ${updated} glyph (huruf miring dirapatkan ${diagTightPct}%)!`
    );
  };

  const handleRunSmartAutoKern = () => {
    if (!singleChars.length) return;
    const computed = computeSmartAutoKerning(glyphs, meta, {
      targetGap,
      maxNegativeKern: maxNegKern
    });
    const count = Object.keys(computed).length;
    onUpdateKerning(
      { ...kerning, pairOverrides: computed },
      count > 0
        ? `⚡ Smart Auto-Kern selesai: ${count} pasangan dasar (+ aksen otomatis) dihitung tanpa bentrok!`
        : 'Smart Auto-Kern: jarak antar huruf sudah rapat dan seimbang.'
    );
  };

  const handleResetAllKerning = () => {
    onUpdateKerning(
      { ...kerning, groupPairs: {}, pairOverrides: {} },
      'Semua aturan pair kerning & override telah direset.'
    );
  };

  // --- Group Management ---
  const parseMembersInput = (raw: string): string[] => {
    const chars = Array.from(raw.replace(/\s+/g, ''));
    return Array.from(new Set(chars));
  };

  const handleSaveEditGroup = () => {
    if (!editingGroupId) return;
    const members = parseMembersInput(editGroupMembers);
    if (!members.length) return;
    const nextGroups = kerning.groups.map(g =>
      g.id === editingGroupId ? { ...g, name: editGroupName.trim() || g.name, members } : g
    );
    onUpdateKerning({ ...kerning, groups: nextGroups }, `Grup "${editGroupName.trim()}" diperbarui (${members.join(' ')}).`);
    setEditingGroupId(null);
  };

  const handleCreateCustomGroup = () => {
    const members = parseMembersInput(newGroupMembers);
    if (!members.length) return;
    const id = `custom_${Date.now()}`;
    const name = newGroupName.trim() || `Custom (${members.slice(0, 4).join(' ')})`;
    const nextGroups = [...kerning.groups, { id, name, members }];
    onUpdateKerning({ ...kerning, groups: nextGroups }, `Grup baru "${name}" ditambahkan!`);
    setNewGroupName('');
    setNewGroupMembers('');
    setShowAddGroup(false);
  };

  const handleDeleteGroup = (id: string) => {
    const nextGroups = kerning.groups.filter(g => g.id !== id);
    const nextGroupPairs: Record<string, number> = {};
    Object.entries(kerning.groupPairs).forEach(([k, v]) => {
      if (!k.includes(`grp:${id}`)) nextGroupPairs[k] = v;
    });
    onUpdateKerning({ ...kerning, groups: nextGroups, groupPairs: nextGroupPairs }, 'Grup kerning dihapus.');
  };

  const handleResetDefaultGroups = () => {
    onUpdateKerning(
      { ...kerning, groups: DEFAULT_KERNING_GROUPS.map(g => ({ ...g, members: [...g.members] })) },
      'Daftar grup kerning dikembalikan ke preset default.'
    );
  };

  // --- Canvas 1: Live Sidebearing & Sibling Group Preview ---
  const sbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = sbCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(240, parent.clientWidth);
    const H = Math.max(110, parent.clientHeight);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const gMain = glyphs[sbChar];
    if (!gMain) return;

    const isUpper = sbChar >= 'A' && sbChar <= 'Z';
    const flankL = glyphs[isUpper ? 'H' : 'n'] ? (isUpper ? 'H' : 'n') : null;
    const flankR = glyphs[isUpper ? 'O' : 'o'] ? (isUpper ? 'O' : 'o') : flankL;

    // Sequence to render: flankL, sbChar, flankR, plus group siblings if any
    const siblings =
      activeSbGroup
        ? activeSbGroup.members.filter(m => m !== sbChar && !!glyphs[m]).slice(0, 4)
        : [];

    const items: Array<{ ch: string; highlight: boolean; sibling: boolean }> = [];
    if (flankL) items.push({ ch: flankL, highlight: false, sibling: false });
    items.push({ ch: sbChar, highlight: true, sibling: false });
    if (flankR) items.push({ ch: flankR, highlight: false, sibling: false });
    siblings.forEach(s => items.push({ ch: s, highlight: false, sibling: true }));

    const upm = Math.max(256, meta.upm || 1000);
    const sepIndex = flankL ? 3 : 2;
    const sepGap = upm * 0.36;
    const siblingGap = upm * 0.24;
    const totalAdv = items.reduce((sum, it, idx) => {
      const gap = idx === sepIndex ? sepGap : it.sibling && idx > sepIndex ? siblingGap : 0;
      return sum + (glyphs[it.ch]?.advanceWidth || 400) + gap;
    }, 0);

    const scale = Math.min((H * 0.56) / upm, (W * 0.88) / Math.max(400, totalAdv));
    const baselineY = H * 0.72;
    let cursorX = (W - totalAdv * scale) * 0.5;

    // Baseline
    ctx.strokeStyle = lightPreview ? 'rgba(100, 116, 139, 0.35)' : 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12, baselineY);
    ctx.lineTo(W - 12, baselineY);
    ctx.stroke();

    items.forEach((it, idx) => {
      if (idx === sepIndex && siblings.length) {
        // Vertical separator between context strip and sibling strip
        const sepX = cursorX + sepGap * 0.45 * scale;
        ctx.strokeStyle = lightPreview ? 'rgba(124, 58, 237, 0.35)' : 'rgba(167, 139, 250, 0.30)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(sepX, 16);
        ctx.lineTo(sepX, H - 14);
        ctx.stroke();
        ctx.setLineDash([]);
        cursorX += sepGap * scale;
      } else if (it.sibling && idx > sepIndex) {
        cursorX += siblingGap * scale;
      }
      const g = glyphs[it.ch];
      if (!g) return;
      const adv = g.advanceWidth || 400;

      if (it.highlight) {
        // Highlight advance box + LSB/RSB edges (Violet)
        ctx.fillStyle = lightPreview ? 'rgba(124, 58, 237, 0.10)' : 'rgba(167, 139, 250, 0.14)';
        ctx.fillRect(cursorX, 14, adv * scale, H - 30);
        ctx.strokeStyle = lightPreview ? 'rgba(124, 58, 237, 0.78)' : 'rgba(167, 139, 250, 0.80)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cursorX, 14); ctx.lineTo(cursorX, H - 16);
        ctx.moveTo(cursorX + adv * scale, 14); ctx.lineTo(cursorX + adv * scale, H - 16);
        ctx.stroke();
      }

      const color = it.highlight
        ? lightPreview ? '#7c3aed' : '#a78bfa'
        : it.sibling
          ? sbScope === 'group'
            ? lightPreview ? '#4d7c0f' : '#a3e635'
            : '#71717a'
          : lightPreview ? 'rgba(82, 82, 91, 0.52)' : '#a1a1aa';

      drawGlyphVector(ctx, g, cursorX, baselineY, scale, color);

      // Compact single-char label under each glyph
      if (it.highlight || it.sibling) {
        ctx.fillStyle = it.highlight ? (lightPreview ? '#6d28d9' : '#c4b5fd') : '#71717a';
        ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(it.ch, cursorX + (adv * scale) * 0.5, H - 5);
      }
      cursorX += adv * scale;
    });
  }, [glyphs, meta, sbChar, activeSbGroup, sbScope, lightPreview]);

  // --- Canvas 2: Interactive Drag-to-Kern Pair Editor ---
  const pairCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startVal: number; scale: number }>({
    active: false,
    startX: 0,
    startVal: 0,
    scale: 0.18
  });

  useEffect(() => {
    const canvas = pairCanvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(300, parent.clientWidth);
    const H = Math.max(180, parent.clientHeight);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const gL = glyphs[leftChar];
    const gR = glyphs[rightChar];
    if (!gL || !gR) return;

    const isUpper = leftChar >= 'A' && leftChar <= 'Z';
    const ctxLChar = glyphs[isUpper ? 'H' : 'n'] ? (isUpper ? 'H' : 'n') : null;
    const ctxRChar = glyphs[isUpper ? 'O' : 'o'] ? (isUpper ? 'O' : 'o') : ctxLChar;

    const kernVal = pairInfo.value;
    const upm = Math.max(256, meta.upm || 1000);
    const advCtxL = ctxLChar ? glyphs[ctxLChar].advanceWidth || 400 : 0;
    const advL = gL.advanceWidth || 400;
    const advR = gR.advanceWidth || 400;
    const advCtxR = ctxRChar ? glyphs[ctxRChar].advanceWidth || 400 : 0;
    const totalW = advCtxL + advL + kernVal + advR + advCtxR;

    const scale = Math.min((H * 0.58) / upm, (W * 0.82) / Math.max(500, totalW));
    dragRef.current.scale = scale;

    const baselineY = H * 0.74;
    const capY = baselineY - (meta.capHeight || 720) * scale;
    const xHeightY = baselineY - (meta.xHeight || 520) * scale;

    // Guide lines
    ctx.lineWidth = 1;
    ctx.strokeStyle = lightPreview ? 'rgba(100, 116, 139, 0.35)' : 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath(); ctx.moveTo(16, baselineY); ctx.lineTo(W - 16, baselineY); ctx.stroke();

    ctx.strokeStyle = lightPreview ? 'rgba(124, 58, 237, 0.22)' : 'rgba(167, 139, 250, 0.18)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(16, capY); ctx.lineTo(W - 16, capY);
    ctx.moveTo(16, xHeightY); ctx.lineTo(W - 16, xHeightY);
    ctx.stroke();
    ctx.setLineDash([]);

    const startX = (W - totalW * scale) * 0.5;
    let x = startX;
    const flankInk = lightPreview ? 'rgba(100, 116, 139, 0.35)' : 'rgba(148, 163, 184, 0.35)';
    const mainLeftInk = lightPreview ? '#09090b' : '#f4f4f5';
    const mainRightInk =
      pairInfo.source === 'override'
        ? lightPreview ? '#d97706' : '#fbbf24'
        : lightPreview ? '#7c3aed' : '#a78bfa';

    // Context Left
    if (ctxLChar) {
      drawGlyphVector(ctx, glyphs[ctxLChar], x, baselineY, scale, flankInk);
      x += advCtxL * scale;
    }

    // Active Left Glyph
    const leftOriginX = x;
    drawGlyphVector(ctx, gL, leftOriginX, baselineY, scale, mainLeftInk);
    const unkernedRightX = leftOriginX + advL * scale;
    const kernedRightX = unkernedRightX + kernVal * scale;

    // Kerning delta highlight band between unkerned edge and kerned edge
    if (kernVal !== 0) {
      const bx0 = Math.min(unkernedRightX, kernedRightX);
      const bw = Math.abs(kernedRightX - unkernedRightX);
      ctx.fillStyle = kernVal < 0 ? 'rgba(245, 158, 11, 0.22)' : 'rgba(16, 185, 129, 0.20)';
      ctx.fillRect(bx0, capY - 12, bw, baselineY - capY + 24);
    }

    // Vertical divider lines at unkerned & kerned positions
    ctx.strokeStyle = lightPreview ? 'rgba(100, 116, 139, 0.45)' : 'rgba(148, 163, 184, 0.4)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(unkernedRightX, capY - 14);
    ctx.lineTo(unkernedRightX, baselineY + 18);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = mainRightInk;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(kernedRightX, capY - 14);
    ctx.lineTo(kernedRightX, baselineY + 18);
    ctx.stroke();

    // Active Right Glyph (draggable!)
    drawGlyphVector(ctx, gR, kernedRightX, baselineY, scale, mainRightInk);

    // Context Right
    if (ctxRChar) {
      drawGlyphVector(ctx, glyphs[ctxRChar], kernedRightX + advR * scale, baselineY, scale, flankInk);
    }

    // Kerning badge pill at top
    const badgeX = (unkernedRightX + kernedRightX) * 0.5;
    const label = `${kernVal > 0 ? '+' : ''}${kernVal}u`;
    ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
    const tw = ctx.measureText(label).width + 16;
    ctx.fillStyle = kernVal === 0 ? 'rgba(30, 41, 59, 0.9)' : kernVal < 0 ? 'rgba(180, 83, 9, 0.92)' : 'rgba(6, 95, 70, 0.92)';
    ctx.beginPath();
    ctx.roundRect(badgeX - tw * 0.5, 10, tw, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(label, badgeX, 25);

    // Subtle hint at bottom
    ctx.fillStyle = lightPreview ? 'rgba(71, 85, 105, 0.85)' : 'rgba(148, 163, 184, 0.75)';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('↔ Klik & seret kiri/kanan di kanvas untuk geser kerning (tahan Shift untuk 1u)', W * 0.5, H - 10);
  }, [glyphs, meta, leftChar, rightChar, pairInfo, lightPreview]);

  // --- Canvas 3: Sibling Group Pair Preview Strip (e.g. va, wa, xa, ya, vo, wo, xo, yo) ---
  const siblingStripRef = useRef<HTMLCanvasElement | null>(null);
  const siblingPairs = useMemo(() => {
    const lList = leftGroup ? leftGroup.members.filter(m => !!glyphs[m]) : glyphs[leftChar] ? [leftChar] : [];
    const rList = rightGroup ? rightGroup.members.filter(m => !!glyphs[m]) : glyphs[rightChar] ? [rightChar] : [];
    const out: Array<[string, string]> = [];
    for (const l of lList) {
      for (const r of rList) {
        out.push([l, r]);
        if (out.length >= 10) return out;
      }
    }
    return out;
  }, [leftGroup, rightGroup, leftChar, rightChar, glyphs]);

  useEffect(() => {
    const canvas = siblingStripRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(260, parent.clientWidth);
    const H = Math.max(68, parent.clientHeight);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (!siblingPairs.length) return;
    const upm = Math.max(256, meta.upm || 1000);
    // Guarantee at least 60px horizontal slot per pair so condensed labels like "va -45" never overlap!
    const maxSlots = Math.max(3, Math.min(siblingPairs.length, Math.floor((W - 20) / 60)));
    const visiblePairs = siblingPairs.slice(0, maxSlots);
    const slotW = (W - 20) / visiblePairs.length;

    const maxPairU = visiblePairs.reduce((mx, [l, r]) => {
      const kv = resolvedPairs[`${l}|${r}`] || 0;
      const w = (glyphs[l]?.advanceWidth || 400) + kv + (glyphs[r]?.advanceWidth || 400);
      return Math.max(mx, w);
    }, 400);

    const scale = Math.min((H * 0.5) / upm, (slotW * 0.78) / Math.max(320, maxPairU));
    const baselineY = H * 0.66;

    visiblePairs.forEach(([l, r], idx) => {
      const gL = glyphs[l], gR = glyphs[r];
      if (!gL || !gR) return;
      const kv = resolvedPairs[`${l}|${r}`] || 0;
      const isCurrent = l === leftChar && r === rightChar;
      const isOverridden = kerning.pairOverrides[`${l}|${r}`] !== undefined;

      const pairPx = ((gL.advanceWidth || 400) + kv + (gR.advanceWidth || 400)) * scale;
      const slotCenter = 10 + (idx + 0.5) * slotW;
      let x = slotCenter - pairPx * 0.5;

      drawGlyphVector(ctx, gL, x, baselineY, scale, isCurrent ? (lightPreview ? '#0f172a' : '#f8fafc') : (lightPreview ? '#334155' : '#cbd5e1'));
      x += ((gL.advanceWidth || 400) + kv) * scale;
      drawGlyphVector(
        ctx,
        gR,
        x,
        baselineY,
        scale,
        isOverridden
          ? lightPreview ? '#d97706' : '#fbbf24'
          : isCurrent
            ? lightPreview ? '#7c3aed' : '#a78bfa'
            : lightPreview ? '#6d28d9' : '#c4b5fd'
      );

      ctx.fillStyle = isOverridden
        ? lightPreview ? '#b45309' : '#fbbf24'
        : isCurrent
          ? lightPreview ? '#6d28d9' : '#c4b5fd'
          : '#71717a';
      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${l}${r} ${kv === 0 ? '0' : kv > 0 ? `+${kv}` : kv}`, slotCenter, H - 5);
    });
  }, [siblingPairs, glyphs, meta, resolvedPairs, kerning.pairOverrides, leftChar, rightChar, lightPreview]);

  // Pointer drag handlers on Pair Canvas
  const handlePairPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startVal: pairInfo.value,
      scale: dragRef.current.scale
    };
  };

  const handlePairPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dxPx = e.clientX - dragRef.current.startX;
    const deltaUnits = dxPx / Math.max(0.05, dragRef.current.scale);
    const step = e.shiftKey ? 1 : 5;
    const nextVal = Math.round((dragRef.current.startVal + deltaUnits) / step) * step;
    if (nextVal !== pairInfo.value) {
      applyPairKerningValue(nextVal);
    }
  };

  const handlePairPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.active) {
      dragRef.current.active = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    }
  };

  if (!singleChars.length) {
    return (
      <section className="flex-1 p-6 max-w-4xl w-full mx-auto">
        <div className="saas-card rounded-3xl p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-violet-500/14 border border-violet-400/25 text-violet-300 flex items-center justify-center mx-auto">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-white tracking-tight">
            Kerning &amp; Optical Spacing Siap Digunakan
          </h2>
          <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
            Belum ada glyph di proyek. Impor PNG di tab <strong className="text-zinc-200">Slicer</strong>, impor Bulk SVG di{' '}
            <strong className="text-zinc-200">Glyphs</strong>, atau buka file <code className="text-violet-300">.json</code> terlebih dahulu.
          </p>
        </div>
      </section>
    );
  }

  const filteredActivePairs = resolvedPairEntries.filter(([pk]) => {
    if (!pairSearch.trim()) return true;
    const q = pairSearch.trim().toLowerCase();
    return pk.replace('|', '').toLowerCase().includes(q);
  });

  return (
    <section className="flex-1 p-4 md:p-5 max-w-[1440px] w-full mx-auto space-y-4">
      {/* SECTION A: Global Optical Spacing & Auto-Kern Bar */}
      <div className="saas-card rounded-3xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-white tracking-tight">
                Optical Spacing &amp; Kerning Groups
              </h2>
              <span
                id="kernActiveCountBadge"
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums ${
                  resolvedPairEntries.length > 0
                    ? 'bg-[#a3e635] text-zinc-950'
                    : 'bg-white/[0.06] text-zinc-400'
                }`}
              >
                {resolvedPairEntries.length} pasangan GPOS
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-[10px] font-mono text-zinc-400 tabular-nums">
                {Object.keys(kerning.groupPairs).length} grup · {Object.keys(kerning.pairOverrides).length} override
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-1">
              Rapatkan huruf miring (<code className="text-zinc-200">v w x y V W X Y A T</code>) secara otomatis atau atur per-grup &amp; override pasangan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              id="btnOpticalAutoSpace"
              type="button"
              onClick={handleRunOpticalSpacing}
              className="pressable h-8.5 px-3.5 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Optical Spacing</span>
            </button>
            <button
              id="btnSmartAutoKern"
              type="button"
              onClick={handleRunSmartAutoKern}
              className="saas-cta h-8.5 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Smart Auto-Kern</span>
            </button>
            <button
              id="btnResetKerning"
              type="button"
              onClick={handleResetAllKerning}
              className="pressable h-8.5 px-3 rounded-full bg-rose-500/[0.09] hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-300 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              id="btnToggleKerningTheme"
              type="button"
              onClick={() => setLightPreview(v => !v)}
              className="pressable h-8.5 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              title="Ubah latar kanvas & pratinjau (Terang disarankan untuk evaluasi optik)"
            >
              {lightPreview ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-amber-300" />}
              <span>{lightPreview ? 'Gelap' : 'Terang'}</span>
            </button>
            <button
              type="button"
              onClick={onJumpToReview}
              className="pressable h-8.5 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-violet-400" />
              <span>Live Review</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Global Tuning Sliders */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 pt-3 border-t border-white/[0.07] text-xs">
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-zinc-400">Spasi Dasar (LSB/RSB)</span>
              <span className="font-mono text-violet-300 tabular-nums">{baseSb}u</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              value={baseSb}
              onChange={e => setBaseSb(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-zinc-400">Kerapatan Miring</span>
              <span className="font-mono text-violet-300 tabular-nums">{diagTightPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={diagTightPct}
              onChange={e => setDiagTightPct(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-zinc-400">Target Auto-Kern</span>
              <span className="font-mono text-violet-300 tabular-nums">{targetGap}u</span>
            </div>
            <input
              type="range"
              min={30}
              max={140}
              step={5}
              value={targetGap}
              onChange={e => setTargetGap(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-zinc-400">Maks Kern Negatif</span>
              <span className="font-mono text-violet-300 tabular-nums">{maxNegKern}u</span>
            </div>
            <input
              type="range"
              min={-220}
              max={-40}
              step={10}
              value={maxNegKern}
              onChange={e => setMaxNegKern(Number(e.target.value))}
              className="w-full"
            />
          </div>
        </div>

        {/* Word Space Width & Enter Line Gap Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-white/[0.07] text-xs">
          <div className="p-3 rounded-2xl bg-[#09090b] border border-white/[0.08] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="font-medium text-zinc-200">Spasi Antar Kata</span>
                <span className="text-[10px] text-zinc-500 font-mono">U+0020</span>
              </div>
              <div className="flex items-center gap-1">
                {[180, 220, 280, 350].map(preset => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeMeta({ spaceWidth: preset })}
                    className={`pressable px-2 py-0.5 rounded-full text-[10px] font-mono border cursor-pointer ${
                      meta.spaceWidth === preset
                        ? 'bg-white text-zinc-950 border-white font-bold'
                        : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
                <input
                  id="kernSpaceWidthInput"
                  type="number"
                  min={40}
                  max={1000}
                  step={10}
                  value={meta.spaceWidth}
                  onChange={e => onChangeMeta({ spaceWidth: Math.max(40, Math.round(Number(e.target.value) || 40)) })}
                  className="w-15 h-6 bg-[#121218] border border-white/[0.1] rounded-lg px-1.5 text-right font-mono text-zinc-100 outline-none"
                />
                <span className="text-[10px] font-mono text-zinc-500">u</span>
              </div>
            </div>
            <input
              type="range"
              min={80}
              max={600}
              step={10}
              value={Math.max(80, Math.min(600, meta.spaceWidth))}
              onChange={e => onChangeMeta({ spaceWidth: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div className="p-3 rounded-2xl bg-[#09090b] border border-white/[0.08] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-medium text-zinc-200">Jarak Enter</span>
                <span
                  id="kernTotalEnterReadout"
                  className={`px-2 py-0.2 rounded-full text-[10px] font-mono font-semibold tabular-nums ${
                    enterTightWarn
                      ? 'bg-amber-400/18 text-amber-300'
                      : 'bg-[#a3e635]/15 text-[#bef264]'
                  }`}
                >
                  {totalEnterUnits}u ({(totalEnterUnits / Math.max(256, meta.upm || 1000)).toFixed(2)}×)
                </span>
              </div>
              <div className="flex items-center gap-1">
                {[-200, -100, 0, 100, 200].map(preset => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeMeta({ lineGap: preset })}
                    className={`pressable px-2 py-0.5 rounded-full text-[10px] font-mono border cursor-pointer ${
                      meta.lineGap === preset
                        ? 'bg-white text-zinc-950 border-white font-bold'
                        : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {preset > 0 ? `+${preset}` : preset}
                  </button>
                ))}
                <input
                  id="kernLineGapInput"
                  type="number"
                  min={-600}
                  max={2000}
                  step={10}
                  value={meta.lineGap}
                  onChange={e =>
                    onChangeMeta({
                      lineGap: Math.max(-600, Math.min(2000, Math.round(Number(e.target.value) || 0)))
                    })
                  }
                  className="w-15 h-6 bg-[#121218] border border-white/[0.1] rounded-lg px-1.5 text-right font-mono text-[#a3e635] outline-none"
                />
                <span className="text-[10px] font-mono text-zinc-500">u</span>
              </div>
            </div>
            <input
              id="kernLineGapSlider"
              type="range"
              min={-400}
              max={600}
              step={10}
              value={Math.max(-400, Math.min(600, meta.lineGap))}
              onChange={e => onChangeMeta({ lineGap: Number(e.target.value) })}
              className="w-full"
            />
            {enterTightWarn && (
              <p id="enterTightWarning" className="text-[10px] text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>Jarak Enter lebih kecil dari tinggi tinta ({coreInkSpan}u) — cek kalimat multi-baris di bawah.</span>
              </p>
            )}
          </div>
        </div>
      </div>

      {/* MAIN 2-COLUMN WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT COLUMN (5): Sidebearing + Editable Kerning Groups */}
        <div className="lg:col-span-5 space-y-4">
          {/* Card 1: Sidebearing Editor */}
          <div className="saas-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                1. Spasi Per-Huruf (LSB / RSB)
              </h3>
              <select
                id="sbCharSelect"
                value={sbChar}
                onChange={e => setSbChar(e.target.value)}
                className="bg-[#09090b] border border-white/[0.1] rounded-full px-2.5 py-1 text-xs font-mono text-zinc-100 outline-none cursor-pointer"
              >
                {singleChars.map(ch => (
                  <option key={ch} value={ch} className="bg-[#09090b]">
                    Huruf &quot;{ch}&quot;
                  </option>
                ))}
              </select>
            </div>

            {/* Quick Letter Chips */}
            <div className="flex flex-wrap gap-1">
              {QUICK_SB_CHARS.filter(c => !!glyphs[c]).map(ch => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setSbChar(ch)}
                  className={`pressable w-7 h-7 rounded-lg text-xs font-mono font-bold flex items-center justify-center cursor-pointer ${
                    sbChar === ch
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'bg-white/[0.04] hover:bg-white/[0.1] text-zinc-300 border border-white/[0.07]'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>

            {/* Scope Toggle: Group vs Single Override */}
            <div className="grid grid-cols-2 gap-2">
              <button
                id="sbScopeGroup"
                type="button"
                disabled={!activeSbGroup}
                onClick={() => setSbScope('group')}
                className={`pressable px-3 py-2 rounded-2xl text-[11px] border text-left cursor-pointer disabled:opacity-35 ${
                  sbScope === 'group' && activeSbGroup
                    ? 'bg-[#a3e635]/14 border-[#a3e635]/40 text-zinc-100'
                    : 'bg-[#09090b] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  <Link2 className={`w-3 h-3 ${sbScope === 'group' && activeSbGroup ? 'text-[#a3e635]' : ''}`} />
                  <span>1 Grup Sejenis</span>
                </div>
                <div className="text-[10px] font-mono text-zinc-400 truncate mt-0.5">
                  {activeSbGroup ? activeSbGroup.members.join(' ') : 'Belum masuk grup'}
                </div>
              </button>
              <button
                id="sbScopeSingle"
                type="button"
                onClick={() => setSbScope('single')}
                className={`pressable px-3 py-2 rounded-2xl text-[11px] border text-left cursor-pointer ${
                  sbScope === 'single' || !activeSbGroup
                    ? 'bg-violet-500/16 border-violet-400/45 text-zinc-100'
                    : 'bg-[#09090b] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  <Target className={`w-3 h-3 ${sbScope === 'single' || !activeSbGroup ? 'text-violet-400' : ''}`} />
                  <span>Huruf &quot;{sbChar}&quot; Saja</span>
                </div>
                <div className="text-[10px] font-mono text-zinc-400 mt-0.5">Override independen</div>
              </button>
            </div>

            {/* Live Sidebearing Canvas */}
            <div
              className={`relative h-32 w-full rounded-2xl border overflow-hidden transition-colors ${
                lightPreview ? 'bg-white border-zinc-300' : 'bg-[#09090b] border-white/[0.08]'
              }`}
            >
              <canvas ref={sbCanvasRef} className="absolute inset-0 w-full h-full block" />
            </div>

            {/* Clean non-overlapping LSB/RSB status pills */}
            <div id="sbSiblingPills" className="flex flex-wrap items-center gap-1.5">
              {(activeSbGroup
                ? [sbChar, ...activeSbGroup.members.filter(m => m !== sbChar && !!glyphs[m])]
                : [sbChar]
              )
                .filter(ch => !!glyphs[ch])
                .map(ch => {
                  const m = getGlyphSidebearings(glyphs[ch]);
                  if (!m) return null;
                  const isActive = ch === sbChar;
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setSbChar(ch)}
                      className={`pressable px-2 py-0.5 rounded-full text-[11px] font-mono border flex items-center gap-1.5 cursor-pointer ${
                        isActive
                          ? 'bg-white text-zinc-950 border-white font-bold'
                          : sbScope === 'group'
                            ? 'bg-[#a3e635]/12 border-[#a3e635]/30 text-[#bef264]'
                            : 'bg-[#09090b] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span>{ch}</span>
                      <span className="opacity-80 tabular-nums">
                        L:{m.lsb}/R:{m.rsb}
                      </span>
                    </button>
                  );
                })}
            </div>

            {/* LSB & RSB Controls */}
            {sbMetrics && (
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-zinc-400">LSB</span>
                      <input
                        id="sbLsbInput"
                        type="number"
                        value={sbMetrics.lsb}
                        onChange={e => applySidebearingChange(Number(e.target.value), sbMetrics.rsb)}
                        className="w-15 h-6 bg-[#09090b] border border-white/[0.1] rounded-lg px-1.5 text-right font-mono text-zinc-100 outline-none"
                      />
                    </div>
                    <input
                      type="range"
                      min={-40}
                      max={140}
                      value={Math.max(-40, Math.min(140, sbMetrics.lsb))}
                      onChange={e => applySidebearingChange(Number(e.target.value), sbMetrics.rsb)}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-zinc-400">RSB</span>
                      <input
                        id="sbRsbInput"
                        type="number"
                        value={sbMetrics.rsb}
                        onChange={e => applySidebearingChange(sbMetrics.lsb, Number(e.target.value))}
                        className="w-15 h-6 bg-[#09090b] border border-white/[0.1] rounded-lg px-1.5 text-right font-mono text-zinc-100 outline-none"
                      />
                    </div>
                    <input
                      type="range"
                      min={-40}
                      max={140}
                      value={Math.max(-40, Math.min(140, sbMetrics.rsb))}
                      onChange={e => applySidebearingChange(sbMetrics.lsb, Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-500">
                  <span>
                    Tinta: <strong className="font-mono text-zinc-200">{sbMetrics.width}u</strong> · Adv:{' '}
                    <strong className="font-mono text-zinc-200">{glyphs[sbChar]?.advanceWidth}u</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => applySidebearingChange(sbMetrics.lsb, sbMetrics.lsb)}
                    className="pressable px-2.5 py-0.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-zinc-200 cursor-pointer"
                  >
                    RSB = LSB ({sbMetrics.lsb})
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Kerning Groups Manager */}
          <div className="saas-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                2. Grup Kerning
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddGroup(s => !s)}
                  className="pressable h-7 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-[11px] font-medium text-zinc-200 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Grup</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetDefaultGroups}
                  className="pressable w-7 h-7 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-400 hover:text-zinc-100 flex items-center justify-center cursor-pointer"
                  title="Kembalikan grup bawaan"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            {showAddGroup && (
              <div className="p-3 rounded-2xl bg-[#09090b] border border-violet-400/35 space-y-2 text-xs">
                <input
                  type="text"
                  placeholder="Nama grup (mis. Miring Khusus)"
                  value={newGroupName}
                  onChange={e => setNewGroupName(e.target.value)}
                  className="w-full bg-[#121218] border border-white/[0.09] rounded-xl px-2.5 py-1.5 text-zinc-100 outline-none"
                />
                <input
                  type="text"
                  placeholder="Anggota karakter (mis. v w x y k z)"
                  value={newGroupMembers}
                  onChange={e => setNewGroupMembers(e.target.value)}
                  className="w-full bg-[#121218] border border-white/[0.09] rounded-xl px-2.5 py-1.5 font-mono text-zinc-100 outline-none"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowAddGroup(false)}
                    className="pressable px-3 py-1 rounded-full bg-white/[0.05] text-zinc-300 text-[11px] cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateCustomGroup}
                    className="saas-cta px-3 py-1 rounded-full font-semibold text-[11px] cursor-pointer"
                  >
                    Simpan Grup
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
              {kerning.groups.map(grp => {
                const isEditing = editingGroupId === grp.id;
                const isActive = activeSbGroup?.id === grp.id;
                return (
                  <div
                    key={grp.id}
                    className={`p-2.5 rounded-2xl border transition-[border-color,background-color] duration-150 ${
                      isActive
                        ? 'bg-violet-500/[0.1] border-violet-400/40'
                        : 'bg-[#09090b] border-white/[0.07] hover:border-white/[0.15]'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-1.5 text-xs">
                        <input
                          type="text"
                          value={editGroupName}
                          onChange={e => setEditGroupName(e.target.value)}
                          className="w-full bg-[#121218] border border-white/[0.1] rounded-lg px-2 py-1 text-zinc-100 outline-none"
                        />
                        <input
                          type="text"
                          value={editGroupMembers}
                          onChange={e => setEditGroupMembers(e.target.value)}
                          className="w-full bg-[#121218] border border-white/[0.1] rounded-lg px-2 py-1 font-mono text-zinc-100 outline-none"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingGroupId(null)}
                            className="pressable px-2.5 py-0.5 rounded-full bg-white/[0.06] text-[11px] text-zinc-300 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveEditGroup}
                            className="pressable px-2.5 py-0.5 rounded-full bg-[#a3e635] text-zinc-950 font-bold text-[11px] cursor-pointer"
                          >
                            Simpan
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const firstAvail = grp.members.find(m => !!glyphs[m]);
                            if (firstAvail) {
                              setSbChar(firstAvail);
                              setSbScope('group');
                            }
                          }}
                          className="text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <div className="text-[11px] font-medium text-zinc-200 truncate">{grp.name}</div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {grp.members.map(m => (
                              <span
                                key={m}
                                className={`px-1.5 py-0.2 rounded-md text-[11px] font-mono ${
                                  glyphs[m]
                                    ? 'bg-white/[0.08] text-zinc-100'
                                    : 'bg-white/[0.02] text-zinc-600'
                                }`}
                              >
                                {m}
                              </span>
                            ))}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGroupId(grp.id);
                              setEditGroupName(grp.name);
                              setEditGroupMembers(grp.members.join(' '));
                            }}
                            className="pressable w-6 h-6 rounded-full bg-white/[0.05] hover:bg-white/[0.12] text-zinc-400 hover:text-zinc-100 flex items-center justify-center cursor-pointer"
                            title="Edit anggota grup"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          {grp.id.startsWith('custom_') && (
                            <button
                              type="button"
                              onClick={() => handleDeleteGroup(grp.id)}
                              className="pressable w-6 h-6 rounded-full bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 flex items-center justify-center cursor-pointer"
                              title="Hapus grup custom"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (7): Visual Pair Kerning Editor + Active Pair Explorer */}
        <div className="lg:col-span-7 space-y-4">
          <div className="saas-card rounded-3xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                3. Visual Pair Kerning
              </h3>

              {/* Pair Picker Pill */}
              <div className="flex items-center gap-1.5 bg-[#09090b] border border-white/[0.09] rounded-full p-1 text-xs">
                <select
                  id="kernLeftSelect"
                  value={leftChar}
                  onChange={e => setLeftChar(e.target.value)}
                  className="bg-transparent px-2 h-6 font-mono font-bold text-zinc-100 outline-none cursor-pointer"
                >
                  {singleChars.map(c => (
                    <option key={c} value={c} className="bg-[#09090b]">
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const prevL = leftChar;
                    setLeftChar(rightChar);
                    setRightChar(prevL);
                  }}
                  className="pressable w-6 h-6 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 flex items-center justify-center cursor-pointer"
                  title="Tukar huruf kiri & kanan"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                </button>
                <select
                  id="kernRightSelect"
                  value={rightChar}
                  onChange={e => setRightChar(e.target.value)}
                  className="bg-transparent px-2 h-6 font-mono font-bold text-violet-300 outline-none cursor-pointer"
                >
                  {singleChars.map(c => (
                    <option key={c} value={c} className="bg-[#09090b]">
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Scope Toggle for Pair Kerning */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                id="kernScopeGroup"
                type="button"
                disabled={!canUseGroupPairScope}
                onClick={() => setPairScope('group')}
                className={`pressable px-3 py-2 rounded-2xl text-left border cursor-pointer disabled:opacity-35 ${
                  pairScope === 'group' && canUseGroupPairScope
                    ? 'bg-[#a3e635]/14 border-[#a3e635]/40 text-zinc-100'
                    : 'bg-[#09090b] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Link2 className={`w-3.5 h-3.5 ${pairScope === 'group' && canUseGroupPairScope ? 'text-[#a3e635]' : ''}`} />
                  <span>Grup Pasangan</span>
                </div>
                <div className="text-[10px] font-mono text-zinc-400 truncate mt-0.5">
                  {groupRuleKeyForActivePair
                    ? formatRuleLabel(groupRuleKeyForActivePair, kerning.groups)
                    : 'Karakter belum masuk grup'}
                </div>
              </button>
              <button
                id="kernScopeSingle"
                type="button"
                onClick={() => setPairScope('single')}
                className={`pressable px-3 py-2 rounded-2xl text-left border cursor-pointer ${
                  pairScope === 'single' || !canUseGroupPairScope
                    ? 'bg-violet-500/16 border-violet-400/45 text-zinc-100'
                    : 'bg-[#09090b] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Target className={`w-3.5 h-3.5 ${pairScope === 'single' || !canUseGroupPairScope ? 'text-violet-400' : ''}`} />
                  <span>
                    Pasangan &quot;{leftChar}
                    {rightChar}&quot; Saja
                  </span>
                </div>
                <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
                  Override khusus tanpa ubah grup
                </div>
              </button>
            </div>

            {/* Status Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2">
                {pairInfo.source === 'override' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/40 text-violet-200 font-medium">
                    Override ({pairInfo.value > 0 ? `+${pairInfo.value}` : pairInfo.value}u)
                  </span>
                )}
                {pairInfo.source === 'group' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#a3e635]/16 border border-[#a3e635]/35 text-[#bef264] font-medium">
                    Aturan Grup {pairInfo.groupRuleKey ? formatRuleLabel(pairInfo.groupRuleKey, kerning.groups) : ''} (
                    {pairInfo.value > 0 ? `+${pairInfo.value}` : pairInfo.value}u)
                  </span>
                )}
                {pairInfo.source === 'none' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-zinc-400 font-mono">
                    0u (normal)
                  </span>
                )}
              </div>

              {pairInfo.source === 'override' && (
                <button
                  type="button"
                  onClick={clearPairOverride}
                  className="pressable px-2.5 py-0.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-300 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Ikut Grup</span>
                </button>
              )}
            </div>

            {/* Interactive Drag Canvas */}
            <div
              className={`relative h-56 w-full rounded-2xl border overflow-hidden select-none cursor-ew-resize transition-colors ${
                lightPreview ? 'bg-white border-zinc-300' : 'bg-[#09090b] border-white/[0.08]'
              }`}
            >
              <canvas
                ref={pairCanvasRef}
                onPointerDown={handlePairPointerDown}
                onPointerMove={handlePairPointerMove}
                onPointerUp={handlePairPointerUp}
                onPointerCancel={handlePairPointerUp}
                className="absolute inset-0 w-full h-full block touch-none"
              />
            </div>

            {/* Slider + Numeric + Nudges */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  id="kernValueSlider"
                  type="range"
                  min={-220}
                  max={120}
                  step={5}
                  value={Math.max(-220, Math.min(120, pairInfo.value))}
                  onChange={e => applyPairKerningValue(Number(e.target.value))}
                  className="flex-1 min-w-[160px]"
                />
                <div className="flex items-center gap-1">
                  <input
                    id="kernValueInput"
                    type="number"
                    step={5}
                    value={pairInfo.value}
                    onChange={e => applyPairKerningValue(Number(e.target.value))}
                    className="w-18 h-7 bg-[#09090b] border border-white/[0.1] rounded-lg px-2 text-right font-mono text-xs text-white outline-none"
                  />
                  <span className="text-[11px] font-mono text-zinc-500">u</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[-20, -10, -5, 0, 5, 10, 20].map(step => (
                  <button
                    key={step}
                    type="button"
                    onClick={() => applyPairKerningValue(step === 0 ? 0 : pairInfo.value + step)}
                    className={`pressable h-7 px-2.5 rounded-full text-[11px] font-mono border cursor-pointer ${
                      step === 0
                        ? 'bg-white/[0.08] hover:bg-white/[0.14] border-white/[0.12] text-zinc-100'
                        : 'bg-[#09090b] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
                    }`}
                  >
                    {step === 0 ? 'Reset 0' : step > 0 ? `+${step}` : step}
                  </button>
                ))}
              </div>
            </div>

            {/* Sibling Group Preview Strip */}
            {siblingPairs.length > 1 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span className="truncate">
                    Anggota Grup ({siblingPairs.map(([l, r]) => `${l}${r}`).join(' · ')})
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500 shrink-0">Kuning = Override · Ungu = Grup</span>
                </div>
                <div
                  className={`relative h-20 w-full rounded-2xl border overflow-hidden transition-colors ${
                    lightPreview ? 'bg-white border-zinc-300' : 'bg-[#09090b] border-white/[0.08]'
                  }`}
                >
                  <canvas ref={siblingStripRef} className="absolute inset-0 w-full h-full block" />
                </div>
              </div>
            )}
          </div>

          {/* Card 4: Priority Pairs & Active Pairs Explorer */}
          <div className="saas-card rounded-3xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center bg-[#09090b] border border-white/[0.08] rounded-full p-0.5">
                <button
                  type="button"
                  onClick={() => setListMode('common')}
                  className={`pressable h-7 px-3 rounded-full text-xs font-medium cursor-pointer ${
                    listMode === 'common'
                      ? 'bg-white text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Prioritas ({availableCommonPairs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setListMode('active')}
                  className={`pressable h-7 px-3 rounded-full text-xs font-medium cursor-pointer ${
                    listMode === 'active'
                      ? 'bg-white text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Aktif ({resolvedPairEntries.length})
                </button>
              </div>

              {listMode === 'active' && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Cari pasangan (va, AV)…"
                    value={pairSearch}
                    onChange={e => setPairSearch(e.target.value)}
                    className="h-8 bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-full pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none w-48"
                  />
                </div>
              )}
            </div>

            {listMode === 'common' ? (
              <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto pr-1">
                {availableCommonPairs.map(pair => {
                  const l = pair[0], r = pair[1];
                  const val = resolvedPairs[`${l}|${r}`] || 0;
                  const active = l === leftChar && r === rightChar;
                  return (
                    <button
                      key={pair}
                      type="button"
                      onClick={() => {
                        setLeftChar(l);
                        setRightChar(r);
                      }}
                      className={`pressable px-2.5 py-1 rounded-full text-xs font-mono border flex items-center gap-1.5 cursor-pointer ${
                        active
                          ? 'bg-white text-zinc-950 border-white font-bold'
                          : val !== 0
                            ? 'bg-violet-500/14 border-violet-400/35 text-zinc-100 hover:bg-violet-500/22'
                            : 'bg-[#09090b] border-white/[0.08] text-zinc-300 hover:border-white/[0.16]'
                      }`}
                    >
                      <span>{pair}</span>
                      {val !== 0 && (
                        <span className={`text-[10px] tabular-nums ${active ? 'text-zinc-700' : 'text-[#a3e635]'}`}>
                          {val > 0 ? `+${val}` : val}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-48 overflow-y-auto pr-1">
                {filteredActivePairs.length === 0 ? (
                  <p className="col-span-full text-xs text-zinc-500 py-4 text-center">
                    Belum ada pasangan kerning aktif. Klik &quot;Smart Auto-Kern&quot; atau geser huruf di atas.
                  </p>
                ) : (
                  filteredActivePairs.slice(0, 120).map(([pk, val]) => {
                    const [l, r] = pk.split('|');
                    const isOverride = kerning.pairOverrides[pk] !== undefined;
                    const active = l === leftChar && r === rightChar;
                    return (
                      <button
                        key={pk}
                        type="button"
                        onClick={() => {
                          setLeftChar(l);
                          setRightChar(r);
                        }}
                        className={`pressable px-2.5 py-1.5 rounded-xl border text-xs font-mono flex items-center justify-between cursor-pointer ${
                          active
                            ? 'bg-white text-zinc-950 border-white font-bold'
                            : 'bg-[#09090b] border-white/[0.08] text-zinc-200 hover:border-white/[0.18]'
                        }`}
                      >
                        <span className="font-bold">
                          {l}
                          {r}
                        </span>
                        <span className="flex items-center gap-1 tabular-nums">
                          <span className={active ? 'text-zinc-800' : val < 0 ? 'text-violet-300' : 'text-[#a3e635]'}>
                            {val > 0 ? `+${val}` : val}
                          </span>
                          <span
                            className={`text-[9px] px-1 rounded ${
                              active
                                ? 'bg-zinc-950/15 text-zinc-900'
                                : isOverride
                                  ? 'bg-violet-500/20 text-violet-300'
                                  : 'bg-[#a3e635]/15 text-[#bef264]'
                            }`}
                          >
                            {isOverride ? 'O' : 'G'}
                          </span>
                        </span>
                      </button>
                    );
                  })
                )}
                {filteredActivePairs.length > 120 && (
                  <div className="col-span-full text-center text-[11px] text-zinc-500 py-1">
                    Menampilkan 120 dari {filteredActivePairs.length} pasangan aktif.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECTION D: Kerning Pad & Live Sentence Proof */}
      <div id="fontselfProofPanel" className="saas-card rounded-3xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              4. Kerning Pad
            </span>
            <div className="inline-flex flex-wrap items-center bg-[#09090b] border border-white/[0.08] rounded-full p-0.5 gap-0.5">
              {PROOF_CATEGORIES.map(cat => (
                <button
                  key={cat.id}
                  type="button"
                  data-proof-cat={cat.id}
                  onClick={() => setProofCat(cat.id)}
                  className={`pressable h-7 px-2.5 rounded-full text-xs font-mono font-semibold cursor-pointer ${
                    proofCat === cat.id
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {cat.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={proofKernOn}
                onChange={e => setProofKernOn(e.target.checked)}
                className="accent-[#a3e635]"
              />
              <span>kern</span>
            </label>
            {activeProofCategory.paulBarnes && (
              <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPaulBarnes}
                  onChange={e => setShowPaulBarnes(e.target.checked)}
                  className="accent-[#a3e635]"
                />
                <span>Paul Barnes</span>
              </label>
            )}
            <label
              className="flex items-center gap-1.5 text-zinc-300 cursor-pointer"
              title="Ganti otomatis karakter aksen/kutip yang belum digambar agar tidak muncul kotak .notdef"
            >
              <input
                type="checkbox"
                checked={proofFallback}
                onChange={e => setProofFallback(e.target.checked)}
                className="accent-[#a3e635]"
              />
              <span>Fallback</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="range"
                min={18}
                max={56}
                value={proofFontSize}
                onChange={e => setProofFontSize(Number(e.target.value))}
                className="w-22"
              />
              <span className="font-mono text-zinc-300 w-9 tabular-nums">{proofFontSize}px</span>
            </div>
            <button
              type="button"
              onClick={() => setLightPreview(v => !v)}
              className="pressable h-7 px-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-zinc-200 flex items-center gap-1 cursor-pointer"
            >
              {lightPreview ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3 text-amber-300" />}
              <span>{lightPreview ? 'Gelap' : 'Terang'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span>
            <strong className="text-zinc-200">{activeProofCategory.title}:</strong> {activeProofCategory.subtitle}
          </span>
          <span className="font-mono text-[#a3e635]">
            Aktif: &quot;{leftChar}
            {rightChar}&quot; ({pairInfo.value > 0 ? `+${pairInfo.value}` : pairInfo.value}u)
            {adaptedParagraphs.totalReplaced > 0 ? ` · ${adaptedParagraphs.totalReplaced} fallback` : ''}
          </span>
        </div>

        {/* Pane 1: Clickable Kerning Pad */}
        <div
          id="fontselfKerningPad"
          className={`rounded-2xl border p-4 transition-colors ${
            lightPreview ? 'bg-white border-zinc-300 text-zinc-950' : 'bg-[#09090b] border-white/[0.08] text-zinc-100'
          }`}
          style={{
            fontFamily: "'StudioLiveFont', sans-serif",
            fontKerning: proofKernOn ? 'normal' : 'none',
            fontFeatureSettings: proofKernOn ? '"kern" 1, "liga" 1' : '"kern" 0, "liga" 1'
          }}
        >
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5" style={{ fontSize: `${Math.round(proofFontSize * 1.18)}px` }}>
            {activeProofCategory.padTokens
              .filter(tok => !!glyphs[tok.left] && !!glyphs[tok.right])
              .map(tok => {
                const isSelected = tok.left === leftChar && tok.right === rightChar;
                const display = adaptProofTextToGlyphs(tok.display, glyphs, proofFallback).adapted;
                return (
                  <button
                    key={tok.display}
                    type="button"
                    data-pad-pair={`${tok.left}${tok.right}`}
                    onClick={() => {
                      setLeftChar(tok.left);
                      setRightChar(tok.right);
                    }}
                    className={`px-1.5 rounded-lg transition-colors cursor-pointer ${
                      isSelected
                        ? lightPreview
                          ? 'bg-violet-100 ring-2 ring-violet-500'
                          : 'bg-violet-500/25 ring-2 ring-violet-400'
                        : lightPreview
                          ? 'hover:bg-zinc-100'
                          : 'hover:bg-white/[0.06]'
                    }`}
                    title={`Edit kerning "${tok.left}${tok.right}"`}
                  >
                    {display}
                  </button>
                );
              })}
          </div>

          {showPaulBarnes && adaptedParagraphs.barnes && (
            <div
              className={`mt-3 pt-2.5 border-t break-words leading-normal ${
                lightPreview ? 'border-zinc-200' : 'border-white/[0.08]'
              }`}
              style={{ fontSize: `${Math.round(proofFontSize * 0.92)}px` }}
            >
              {adaptedParagraphs.barnes}
            </div>
          )}
        </div>

        {/* Pane 2: Live Multi-Line Sentence Proof */}
        <div
          id="fontselfSentenceProof"
          onClick={handleSentenceClickToKern}
          className={`rounded-2xl border p-4 space-y-4 max-h-80 overflow-y-auto cursor-text transition-colors ${
            lightPreview ? 'bg-white border-zinc-300 text-zinc-950' : 'bg-[#09090b] border-white/[0.08] text-zinc-100'
          }`}
          style={{
            fontFamily: "'StudioLiveFont', sans-serif",
            fontSize: `${proofFontSize}px`,
            lineHeight: 'normal',
            fontKerning: proofKernOn ? 'normal' : 'none',
            fontFeatureSettings: proofKernOn ? '"kern" 1, "liga" 1' : '"kern" 0, "liga" 1'
          }}
          title="Klik di antara 2 huruf mana pun untuk langsung memuat pasangannya ke editor kerning"
        >
          {adaptedParagraphs.paras.map((para, idx) => (
            <p key={idx} className="whitespace-pre-wrap break-words">
              {para}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
};
