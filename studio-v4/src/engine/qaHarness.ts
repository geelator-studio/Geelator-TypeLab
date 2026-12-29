import type { QAConfigResult, RowMeta, SlicerBox, SlicerSettings } from '../types/studio';
import { runCCADetection } from './cca';
import { recognizeBoxesByShape, recTokenKey, type TemplateContext } from './recognizer';

function qaRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface CropSample {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
  baseOff: number;
  label: string;
  key: string;
}

function buildShuffledCanvas(crops: CropSample[], nRows: number, rng: () => number) {
  const order = crops.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const cols = Math.max(1, Math.ceil(order.length / nRows));
  const maxW = Math.max(...order.map(c => c.w));
  const above = Math.max(...order.map(c => c.baseOff));
  const below = Math.max(...order.map(c => c.h - c.baseOff));
  const gapX = Math.max(30, Math.round(maxW * 0.35));
  const gapY = Math.max(40, Math.round((above + below) * 0.35));
  const cellW = maxW + gapX;
  const pitch = above + below + gapY;
  const margin = 60;
  const rowsUsed = Math.ceil(order.length / cols);

  const canvas = document.createElement('canvas');
  canvas.width = margin * 2 + cols * cellW;
  canvas.height = margin * 2 + rowsUsed * pitch;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const placed: Array<{ label: string; key: string; x: number; y: number; w: number; h: number }> = [];
  order.forEach((c, i) => {
    const r = Math.floor(i / cols), col = i % cols;
    const baseY = margin + r * pitch + above;
    const x = Math.round(margin + col * cellW + (cellW - c.w) / 2);
    const y = Math.round(baseY - c.baseOff);
    ctx.drawImage(c.canvas, x, y);
    placed.push({ label: c.label, key: c.key, x, y, w: c.w, h: c.h });
  });
  return { canvas, placed };
}

function findOverlappingBox(boxes: SlicerBox[], p: { x: number; y: number; w: number; h: number }): SlicerBox | null {
  let best: SlicerBox | null = null, bestOv = 0;
  for (const b of boxes) {
    const ox = Math.min(b.x + b.w, p.x + p.w) - Math.max(b.x, p.x);
    const oy = Math.min(b.y + b.h, p.y + p.h) - Math.max(b.y, p.y);
    if (ox <= 0 || oy <= 0) continue;
    if (ox * oy > bestOv) { bestOv = ox * oy; best = b; }
  }
  return best;
}

export async function runShuffleQABenchmark(params: {
  offCanvas: HTMLCanvasElement;
  boxes: SlicerBox[];
  rowMeta: RowMeta[];
  targetSeq: string;
  settings: SlicerSettings;
  templateCtx: TemplateContext;
  trials?: number;
  onProgress?: (msg: string) => void;
}): Promise<QAConfigResult[]> {
  const { offCanvas, boxes, rowMeta, targetSeq, settings, templateCtx, trials = 5, onProgress } = params;
  const roleByRow = new Map<number, RowMeta>();
  rowMeta.forEach(rm => roleByRow.set(rm.rowIndex, rm));

  const truthBoxes = boxes.filter(b => {
    const rm = roleByRow.get(b.rowIndex ?? 0);
    if (rm && rm.role === 'ignore') return false;
    return !!(b.char || '').trim();
  });
  if (truthBoxes.length < 2) return [];

  const imgW = offCanvas.width, imgH = offCanvas.height;
  const crops: CropSample[] = truthBoxes
    .map(b => {
      const x = Math.max(0, Math.floor(b.x)), y = Math.max(0, Math.floor(b.y));
      const w = Math.max(1, Math.min(imgW - x, Math.ceil(b.w)));
      const h = Math.max(1, Math.min(imgH - y, Math.ceil(b.h)));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d')!.drawImage(offCanvas, x, y, w, h, 0, 0, w, h);
      const rm = roleByRow.get(b.rowIndex ?? 0);
      const baseOff = rm ? Math.max(0, Math.min(h, rm.baselineY - y)) : h;
      const key = recTokenKey(b.char);
      return key ? { canvas: c, w, h, baseOff, label: b.char.trim(), key } : null;
    })
    .filter((x): x is CropSample => x !== null);

  const activeRows = new Set(truthBoxes.map(b => b.rowIndex ?? 0)).size;
  const nRows = Math.max(1, Math.min(4, activeRows));
  const qaSettings: SlicerSettings = { ...settings, labelMode: settings.labelMode === 'position' ? 'shape' : settings.labelMode };

  const configs = [
    { name: 'Semua contoh (dipelajari + proyek + font referensi)', disableLearned: false, disableProject: false },
    { name: 'Font referensi saja (tanpa kalibrasi)', disableLearned: true, disableProject: true }
  ];

  const results: QAConfigResult[] = [];
  for (const cfg of configs) {
    let correct = 0, total = 0;
    const mis: Record<string, number> = {};
    for (let t = 0; t < trials; t++) {
      onProgress?.(`QA berjalan… ${cfg.name} · percobaan ${t + 1}/${trials}`);
      const rng = qaRng(1 + t * 7919);
      const sheet = buildShuffledCanvas(crops, nRows, rng);
      const cca = runCCADetection(sheet.canvas, qaSettings, { targetTokens: targetSeq.split(/\s+/).filter(Boolean) });
      const flatRowMeta: RowMeta[] = Array.from({ length: cca.rowCount }, (_, ri) => ({
        rowIndex: ri,
        baselineY: 0,
        manualBaseline: false,
        role: 'mixed',
        manualRole: false,
        rowHeightPx: cca.rowHeights[ri] || 40,
        scaleOverride: null
      }));
      recognizeBoxesByShape({
        offCanvas: sheet.canvas,
        boxes: cca.boxes,
        rowMeta: flatRowMeta,
        targetSeq: crops.map(c => c.label).join(' '),
        settings: qaSettings,
        templateCtx: { ...templateCtx, disableLearned: cfg.disableLearned, disableProject: cfg.disableProject }
      });
      sheet.placed.forEach(p => {
        total++;
        const box = findOverlappingBox(cca.boxes, p);
        const got = box && (box.char || '').trim() ? recTokenKey(box.char) : null;
        if (got === p.key) correct++;
        else {
          const k = `${p.label} → ${box ? box.char || '?' : '(tak terdeteksi)'}`;
          mis[k] = (mis[k] || 0) + 1;
        }
      });
      await new Promise(r => setTimeout(r, 0));
    }
    results.push({
      name: cfg.name,
      accuracy: total ? correct / total : 0,
      correct,
      total,
      misreads: Object.entries(mis).sort((a, b) => b[1] - a[1]).slice(0, 12),
      noiseStolen: 0,
      noiseTotal: 0,
      droppedHandled: 0,
      droppedTotal: 0
    });
  }
  return results;
}
