import type { FlowInboxItem, SlideConfig } from '../types/deck';
import { downloadBlob } from '../engine/fontCompiler';
import {
  nextFontPreviewArchiveVersion,
  saveInboxDirectoryHandle,
  storeArchivedBatch,
  type ArchivedBatchRecord
} from './draftStorage';
import { createZipArchive, extractZipArchive, type ZipEntry } from './zipCodec';

export interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: 'downloads' | 'documents' | 'desktop' | 'pictures';
  }) => Promise<FileSystemDirectoryHandle>;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp)$/i;
const ARCHIVE_IGNORE_RE = /_preview_\d+\.zip$/i;

export function isFileSystemWatchSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
}

export async function pickFlowInboxDirectory(): Promise<FileSystemDirectoryHandle | null> {
  const win = window as DirectoryPickerWindow;
  if (!win.showDirectoryPicker) return null;
  const handle = await win.showDirectoryPicker({
    id: 'geelator-flow-inbox',
    mode: 'readwrite',
    startIn: 'downloads'
  });
  await saveInboxDirectoryHandle(handle);
  return handle;
}

export async function verifyDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  readWrite = false
): Promise<boolean> {
  try {
    const h = handle as unknown as {
      queryPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
      requestPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
    };
    const mode = readWrite ? 'readwrite' : 'read';
    if (h.queryPermission) {
      const cur = await h.queryPermission({ mode });
      if (cur === 'granted') return true;
    }
    if (h.requestPermission) {
      const req = await h.requestPermission({ mode });
      return req === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

function uint8ToDataUrl(bytes: Uint8Array, filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || 'png';
  const mime =
    ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : ext === 'webp'
        ? 'image/webp'
        : 'image/png';
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

export function dataUrlToUint8(dataUrl: string): { bytes: Uint8Array; ext: string } {
  const comma = dataUrl.indexOf(',');
  const header = comma >= 0 ? dataUrl.slice(0, comma) : '';
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  const ext = header.includes('jpeg') || header.includes('jpg')
    ? 'jpg'
    : header.includes('webp')
      ? 'webp'
      : 'png';
  return { bytes: out, ext };
}

export type InboxSortMode = 'auto' | 'time' | 'name';

const NUMBERED_FILENAME_RE = /(?:^0*\d+[\s._-]|(?:slide|img|image|scene|bg|mockup)[\s._-]?\d+|\(\d+\))/i;

/**
 * Smart sorting for downloaded files:
 * - 'time': Always sort by download timestamp (lastModified ascending), ideal when downloading 1..12 from Google Flow!
 * - 'name': Natural alphanumeric sort by filename.
 * - 'auto': Uses filename sort ONLY if files actually carry sequential numbering (e.g. `01_cover.png`, `Image (1).jpg`);
 *           otherwise (e.g. random Google Flow UUID/hash names) automatically falls back to download timestamp order!
 */
export function sortIncomingFiles<T extends { name: string; lastModified: number }>(
  files: T[],
  mode: InboxSortMode = 'auto'
): T[] {
  const copy = [...files];
  if (mode === 'time') {
    return copy.sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name, undefined, { numeric: true }));
  }
  if (mode === 'name') {
    return copy.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  }
  const numberedCount = copy.filter(f => NUMBERED_FILENAME_RE.test(f.name)).length;
  const looksNumbered = copy.length > 0 && numberedCount >= Math.ceil(copy.length * 0.6);
  if (looksNumbered) {
    return copy.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  }
  return copy.sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export async function ingestFilesToInboxItems(
  files: File[],
  sortMode: InboxSortMode = 'auto'
): Promise<FlowInboxItem[]> {
  const sorted = sortIncomingFiles(files, sortMode);

  const out: FlowInboxItem[] = [];
  for (const file of sorted) {
    if (ARCHIVE_IGNORE_RE.test(file.name)) continue;

    if (/\.zip$/i.test(file.name)) {
      try {
        const zipBytes = new Uint8Array(await file.arrayBuffer());
        const entries = extractZipArchive(zipBytes)
          .filter(e => IMAGE_EXT_RE.test(e.name))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
        for (const entry of entries) {
          const shortName = entry.name.split('/').pop() || entry.name;
          out.push({
            id: `inbox_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
            name: shortName,
            dataUrl: uint8ToDataUrl(entry.data, shortName),
            addedAt: Date.now(),
            assignedSlideId: null
          });
        }
      } catch (err) {
        console.warn('Skipping unreadable ZIP in Flow-Inbox:', file.name, err);
      }
      continue;
    }

    if (IMAGE_EXT_RE.test(file.name) || file.type.startsWith('image/')) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length < 64) continue; // Ignore incomplete temp download stubs
      out.push({
        id: `inbox_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        dataUrl: uint8ToDataUrl(bytes, file.name),
        addedAt: file.lastModified || Date.now(),
        assignedSlideId: null
      });
    }
  }
  return out;
}

/**
 * Polls a connected `Flow-Inbox` FileSystemDirectoryHandle for newly landed files
 * that are not yet in `seenSignatures`.
 */
export async function pollFlowInboxDirectory(
  dirHandle: FileSystemDirectoryHandle,
  seenSignatures: Set<string>,
  sortMode: InboxSortMode = 'auto'
): Promise<{ newItems: FlowInboxItem[]; rawFilenames: string[] }> {
  const newFiles: File[] = [];
  const rawFilenames: string[] = [];

  const iter = (dirHandle as unknown as {
    values: () => AsyncIterable<FileSystemHandle>;
  }).values();

  for await (const entry of iter) {
    if (entry.kind !== 'file') continue;
    if (ARCHIVE_IGNORE_RE.test(entry.name)) continue;
    if (!IMAGE_EXT_RE.test(entry.name) && !/\.zip$/i.test(entry.name)) continue;

    try {
      const file = await (entry as FileSystemFileHandle).getFile();
      if (file.size < 128) continue; // Still downloading
      const sig = `${file.name}::${file.size}::${file.lastModified}`;
      if (seenSignatures.has(sig)) continue;
      seenSignatures.add(sig);
      newFiles.push(file);
      rawFilenames.push(entry.name);
    } catch {
      // Ignore transient lock while browser finishes writing download
    }
  }

  if (!newFiles.length) return { newItems: [], rawFilenames: [] };
  const newItems = await ingestFilesToInboxItems(newFiles, sortMode);
  return { newItems, rawFilenames };
}

/**
 * Archives all current slide / inbox custom background images into `<namafont>_preview_<N>.zip`
 * (e.g. `valkyrie_preview_1.zip`, then `valkyrie_preview_2.zip`), writes it directly into the
 * connected Flow-Inbox folder (and cleans loose images so batch N+1 starts clean), or triggers
 * browser download if no writable folder handle is connected!
 */
export async function archiveCurrentBatchAndReset(opts: {
  fontName: string;
  slides: SlideConfig[];
  inboxItems: FlowInboxItem[];
  dirHandle: FileSystemDirectoryHandle | null;
  trackedRawFilenames: string[];
}): Promise<{
  archiveFilename: string;
  archivedCount: number;
  savedToFolder: boolean;
  record: ArchivedBatchRecord;
}> {
  const { fontName, slides, inboxItems, dirHandle, trackedRawFilenames } = opts;
  const entries: ZipEntry[] = [];
  const usedDataUrls = new Set<string>();

  // 1. Collect slide backgrounds in slide order first
  slides.forEach((sl, idx) => {
    if (sl.background.source === 'image' && sl.background.imageDataUrl) {
      const { bytes, ext } = dataUrlToUint8(sl.background.imageDataUrl);
      const num = String(idx + 1).padStart(2, '0');
      const safeKind = sl.kind.replace(/[^a-z0-9]+/gi, '-');
      entries.push({
        name: `slide_${num}_${safeKind}.${ext}`,
        data: bytes
      });
      usedDataUrls.add(sl.background.imageDataUrl);
    }
  });

  // 2. Include any unassigned inbox items too so nothing is lost
  inboxItems.forEach((item, idx) => {
    if (!usedDataUrls.has(item.dataUrl)) {
      const { bytes, ext } = dataUrlToUint8(item.dataUrl);
      entries.push({
        name: `extra_${String(idx + 1).padStart(2, '0')}_${item.name.replace(/[^A-Za-z0-9._-]+/g, '_') || `bg.${ext}`}`,
        data: bytes
      });
    }
  });

  if (!entries.length) {
    throw new Error('Belum ada gambar background yang terunduh untuk diarsipkan.');
  }

  const { slug, version, filename } = await nextFontPreviewArchiveVersion(fontName);
  const zipBytes = createZipArchive(entries);
  let savedToFolder = false;

  if (dirHandle) {
    try {
      const canWrite = await verifyDirectoryPermission(dirHandle, true);
      if (canWrite) {
        const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(new Blob([zipBytes.buffer as ArrayBuffer]));
        await writable.close();
        savedToFolder = true;

        // Clean loose raw files from Flow-Inbox so next batch starts completely fresh
        const removable = dirHandle as unknown as { removeEntry?: (name: string) => Promise<void> };
        if (typeof removable.removeEntry === 'function') {
          for (const rawName of trackedRawFilenames) {
            if (rawName === filename || ARCHIVE_IGNORE_RE.test(rawName)) continue;
            try {
              await removable.removeEntry(rawName);
            } catch {
              // Non-fatal if file already moved by user
            }
          }
        }
      }
    } catch (err) {
      console.warn('Direct write to Flow-Inbox folder failed, falling back to browser download:', err);
    }
  }

  if (!savedToFolder) {
    downloadBlob(new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' }), filename);
  }

  const record: ArchivedBatchRecord = {
    filename,
    fontSlug: slug,
    version,
    createdAt: new Date().toISOString(),
    imageCount: entries.length,
    zipBytes
  };
  await storeArchivedBatch(record);

  return {
    archiveFilename: filename,
    archivedCount: entries.length,
    savedToFolder,
    record
  };
}

export async function restoreImagesFromArchiveZip(zipBytes: Uint8Array): Promise<FlowInboxItem[]> {
  const entries = extractZipArchive(zipBytes)
    .filter(e => IMAGE_EXT_RE.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  return entries.map(e => {
    const shortName = e.name.split('/').pop() || e.name;
    return {
      id: `restored_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      name: shortName,
      dataUrl: uint8ToDataUrl(e.data, shortName),
      addedAt: Date.now(),
      assignedSlideId: null
    };
  });
}
