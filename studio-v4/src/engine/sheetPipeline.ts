import type {
  BatchSheetItem,
  FontMeta,
  GlyphData,
  PresetGroupId,
  SlicerSettings
} from '../types/studio';
import { runCCADetection } from './cca';
import { computeSheetMetrics } from './metrics';
import { buildSequenceFromGroups, parseTargetSequence } from './presets';
import { assignLabelsByPosition, recognizeBoxesByShape, type TemplateContext } from './recognizer';
import { autoAssignRowRoles } from './rowRoles';

export const DEFAULT_SLICER_SETTINGS: SlicerSettings = {
  thresh: 180,
  minArea: 25,
  padBox: 6,
  forcedRows: 'auto',
  invert: false,
  autoPreset: true,
  autoImportLigatures: true,
  ligatureMerge: true,
  autoRowRoles: true,
  scaleMode: 'perGroup',
  traceStyle: 'geometric',
  subpixelTrace: true,
  italicSnap: true,
  rdpEps: 1.8,
  snapHV: 4,
  curveSmoothness: 0.28,
  lsbDef: 40,
  rsbDef: 40,
  labelMode: 'shape',
  candidateScope: 'target',
  useProjectTemplates: true
};

export function createOffscreenCanvas(img: HTMLImageElement | HTMLCanvasElement): {
  offCanvas: HTMLCanvasElement;
  thumbUrl: string;
  imgW: number;
  imgH: number;
} {
  const imgW = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
  const imgH = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
  const offCanvas = document.createElement('canvas');
  offCanvas.width = imgW;
  offCanvas.height = imgH;
  const octx = offCanvas.getContext('2d', { willReadFrequently: true })!;
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, imgW, imgH);
  octx.drawImage(img, 0, 0);

  // Small crisp thumbnail for Batch Queue card
  const tMax = 120;
  const ts = Math.min(tMax / imgW, tMax / imgH, 1);
  const tc = document.createElement('canvas');
  tc.width = Math.max(1, Math.round(imgW * ts));
  tc.height = Math.max(1, Math.round(imgH * ts));
  tc.getContext('2d')!.drawImage(offCanvas, 0, 0, tc.width, tc.height);
  return { offCanvas, thumbUrl: tc.toDataURL('image/jpeg', 0.72), imgW, imgH };
}

export function loadImageFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Gagal membaca gambar "${file.name}".`));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error(`Gagal membuka file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export interface ProcessSheetParams {
  sheet: BatchSheetItem;
  settings: SlicerSettings;
  meta: FontMeta;
  templateCtx: TemplateContext;
  fromUpload?: boolean;
  forceLigature?: boolean;
  redetectCCA?: boolean;
}

/**
 * Full detection + auto-row-role + shape recognition + metrics pipeline for one sheet.
 * Works identically for single uploads, Full Specimen sheets, and Batch Multi-Upload queues!
 */
export function processSheetPipeline(params: ProcessSheetParams): BatchSheetItem {
  const { sheet, settings, meta, templateCtx, fromUpload, forceLigature, redetectCCA = true } = params;
  let boxes = sheet.boxes.map(b => ({ ...b }));
  let rowMeta = sheet.rowMeta.map(rm => ({ ...rm }));
  let nextBoxId = sheet.nextBoxId;
  let selectedBoxId = sheet.selectedBoxId;
  let targetGroups: PresetGroupId[] = [...sheet.targetGroups];
  let targetSeq = sheet.targetSeq;

  if (redetectCCA) {
    const prevLockedBoxes = fromUpload ? [] : boxes.filter(b => b.locked && (b.char || '').trim());
    const cca = runCCADetection(sheet.offCanvas, settings, {
      cropRect: sheet.cropRect,
      targetTokens: parseTargetSequence(targetSeq),
      forceLigature,
      filename: sheet.name,
      prevLockedBoxes
    });
    boxes = cca.boxes;
    nextBoxId = boxes.length + 1;
    selectedBoxId = boxes.length ? boxes[0].id : null;

    // Initial metrics (row heights & baselines) before role assignment
    const initMetrics = computeSheetMetrics(boxes, fromUpload ? [] : rowMeta, meta, settings.scaleMode, !fromUpload);
    rowMeta = initMetrics.rowMeta;

    // Auto Row-Role & Auto-Preset detection
    if (settings.autoRowRoles) {
      const roleRes = autoAssignRowRoles(
        sheet.offCanvas,
        boxes,
        rowMeta,
        settings,
        templateCtx,
        targetGroups,
        { filename: sheet.name, forceLigature }
      );
      rowMeta = roleRes.rowMeta;
      if (fromUpload && settings.autoPreset && roleRes.recommendedGroups) {
        targetGroups = roleRes.recommendedGroups;
        targetSeq = buildSequenceFromGroups(targetGroups);
      }
    }
  }

  // Run labeling (Shape / Hybrid / Position)
  let summary = sheet.summary;
  if (settings.labelMode === 'position') {
    assignLabelsByPosition(boxes, rowMeta, targetSeq);
    summary = null;
  } else {
    summary = recognizeBoxesByShape({
      offCanvas: sheet.offCanvas,
      boxes,
      rowMeta,
      targetSeq,
      settings,
      templateCtx
    });
  }

  // Final metrics with recognized labels (computes exact baseline & per-group scale override)
  const finalMetrics = computeSheetMetrics(boxes, rowMeta, meta, settings.scaleMode, true);

  return {
    ...sheet,
    boxes,
    rowMeta: finalMetrics.rowMeta,
    unifiedScale: finalMetrics.unifiedScale,
    nextBoxId,
    selectedBoxId: selectedBoxId && boxes.some(b => b.id === selectedBoxId) ? selectedBoxId : (boxes[0]?.id ?? null),
    targetGroups,
    targetSeq,
    summary
  };
}
