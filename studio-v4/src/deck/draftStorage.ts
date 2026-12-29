import type { DeckProjectJSON } from '../types/deck';
import type { ProjectJSON } from '../types/studio';

const DB_NAME = 'geelator_typelab_vault_v1';
const DB_VERSION = 1;
const STORE_KV = 'kv';

function openVaultDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openVaultDB();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openVaultDB();
  if (!db) return null;
  return new Promise<T | null>(resolve => {
    try {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export interface CreatorDraftRecord {
  savedAt: string;
  fontName: string;
  glyphCount: number;
  projectJson: string;
}

export interface DeckDraftRecord {
  savedAt: string;
  fontName: string;
  slideCount: number;
  deck: DeckProjectJSON;
}

export interface ArchivedBatchRecord {
  filename: string;
  fontSlug: string;
  version: number;
  createdAt: string;
  imageCount: number;
  zipBytes: Uint8Array;
}

export async function saveCreatorDraft(fontName: string, glyphCount: number, projectJson: string): Promise<void> {
  if (glyphCount <= 0) return;
  await idbSet<CreatorDraftRecord>('draft_creator', {
    savedAt: new Date().toISOString(),
    fontName,
    glyphCount,
    projectJson
  });
}

export async function loadCreatorDraft(): Promise<CreatorDraftRecord | null> {
  return idbGet<CreatorDraftRecord>('draft_creator');
}

export async function saveDeckDraft(deck: DeckProjectJSON): Promise<void> {
  await idbSet<DeckDraftRecord>('draft_deck', {
    savedAt: new Date().toISOString(),
    fontName: deck.globalMeta.fontName,
    slideCount: deck.slides.length,
    deck
  });
}

export async function loadDeckDraft(): Promise<DeckDraftRecord | null> {
  return idbGet<DeckDraftRecord>('draft_deck');
}

export async function saveInboxDirectoryHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  await idbSet('flow_inbox_handle', handle);
}

export async function loadInboxDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  return idbGet<FileSystemDirectoryHandle>('flow_inbox_handle');
}

export function sanitizeFontArchiveSlug(fontName: string): string {
  const clean = (fontName || 'font')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || 'font';
}

export async function nextFontPreviewArchiveVersion(fontName: string): Promise<{
  slug: string;
  version: number;
  filename: string;
}> {
  const slug = sanitizeFontArchiveSlug(fontName);
  const counters = (await idbGet<Record<string, number>>('archive_counters')) || {};
  const nextVer = (counters[slug] || 0) + 1;
  counters[slug] = nextVer;
  await idbSet('archive_counters', counters);
  return {
    slug,
    version: nextVer,
    filename: `${slug}_preview_${nextVer}.zip`
  };
}

export async function storeArchivedBatch(record: ArchivedBatchRecord): Promise<void> {
  const existing = (await idbGet<ArchivedBatchRecord[]>('archived_batches')) || [];
  const next = [record, ...existing].slice(0, 12);
  await idbSet('archived_batches', next);
}

export async function listArchivedBatches(): Promise<ArchivedBatchRecord[]> {
  return (await idbGet<ArchivedBatchRecord[]>('archived_batches')) || [];
}

export type { ProjectJSON };
