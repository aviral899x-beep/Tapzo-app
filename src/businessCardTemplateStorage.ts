import { supabase } from '../services/supabaseClient';
import { CustomBusinessCardTemplate } from '../types/qr';

const DB_NAME = 'tapzo_business_card_templates_v1';
const DB_VERSION = 1;
const STORE_NAME = 'custom_business_templates';
const FALLBACK_LS_KEY = 'tapzo_custom_business_card_templates_v1';
const MIGRATED_LS_KEY = 'tapzo_biz_card_templates_sb_migrated_v1';
const TEMPLATE_KIND = 'business_card';

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function sortNewestFirst(items: CustomBusinessCardTemplate[]): CustomBusinessCardTemplate[] {
  return [...items].sort((a, b) => {
    const tA = new Date(a.updatedAt || a.createdAt).getTime() || 0;
    const tB = new Date(b.updatedAt || b.createdAt).getTime() || 0;
    return tB - tA;
  });
}

function readFallback(): CustomBusinessCardTemplate[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(FALLBACK_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortNewestFirst(parsed) : [];
  } catch {
    return [];
  }
}

function writeFallback(items: CustomBusinessCardTemplate[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore localStorage quota errors when large templates exist in IndexedDB
  }
}

function hasMigratedToSupabase(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MIGRATED_LS_KEY) === '1';
  } catch {
    return false;
  }
}

function markMigratedToSupabase(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MIGRATED_LS_KEY, '1');
    }
  } catch {
    // Ignore storage restriction
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open custom template store.'));
  });
}

async function readLocalCustomTemplates(): Promise<CustomBusinessCardTemplate[]> {
  try {
    const db = await openDb();
    const idbItems = await new Promise<CustomBusinessCardTemplate[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.getAll();
      getReq.onsuccess = () => {
        const rows = Array.isArray(getReq.result)
          ? (getReq.result as CustomBusinessCardTemplate[])
          : [];
        resolve(sortNewestFirst(rows));
      };
      getReq.onerror = () => reject(getReq.error || new Error('Failed to read custom templates.'));
      tx.oncomplete = () => db.close();
    });
    if (idbItems.length > 0) return idbItems;
    return readFallback();
  } catch {
    return readFallback();
  }
}

async function replaceLocalCustomTemplates(items: CustomBusinessCardTemplate[]): Promise<void> {
  const sorted = sortNewestFirst(items);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const item of sorted) {
        store.put(item);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Failed to cache custom templates.'));
      };
    });
    writeFallback(sorted);
  } catch {
    writeFallback(sorted);
  }
}

async function putLocalCustomTemplate(
  template: CustomBusinessCardTemplate
): Promise<CustomBusinessCardTemplate[]> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(template);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Failed to save custom template.'));
      };
    });
    const list = await readLocalCustomTemplates();
    writeFallback(list);
    return list;
  } catch {
    const existing = readFallback().filter((t) => t.id !== template.id);
    const updated = sortNewestFirst([template, ...existing]);
    writeFallback(updated);
    return updated;
  }
}

async function removeLocalCustomTemplate(id: string): Promise<CustomBusinessCardTemplate[]> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Failed to delete custom template.'));
      };
    });
    const list = await readLocalCustomTemplates();
    writeFallback(list);
    return list;
  } catch {
    const updated = readFallback().filter((t) => t.id !== id);
    writeFallback(updated);
    return updated;
  }
}

interface DbCustomTemplateRow {
  id: string;
  template_kind: string;
  name: string;
  payload_json: unknown;
  created_at: string;
  updated_at: string;
}

function hydrateBusinessTemplateRow(row: DbCustomTemplateRow): CustomBusinessCardTemplate | null {
  const raw =
    row.payload_json && typeof row.payload_json === 'object'
      ? (row.payload_json as Partial<CustomBusinessCardTemplate>)
      : null;
  if (!raw || !raw.frontImageDataUrl) {
    return null;
  }
  return {
    id: raw.id || row.id,
    name: raw.name || row.name,
    shape: raw.shape === 'square' ? 'square' : 'standard',
    frontImageDataUrl: raw.frontImageDataUrl,
    backImageDataUrl: raw.backImageDataUrl || '',
    qrSide: raw.qrSide === 'front' ? 'front' : 'back',
    qrXPct: Number(raw.qrXPct ?? 50),
    qrYPct: Number(raw.qrYPct ?? 48),
    qrSizePct: Number(raw.qrSizePct ?? 44),
    qrFgColor: raw.qrFgColor || '#0F172A',
    qrBgColor: raw.qrBgColor || '#FFFFFF',
    includeQuietPad: raw.includeQuietPad !== false,
    includeSlugLabel: raw.includeSlugLabel !== false,
    slugLabelColor: raw.slugLabelColor === 'dark' ? 'dark' : 'light',
    showTextOverlay: Boolean(raw.showTextOverlay),
    textXPct: Number(raw.textXPct ?? 10),
    textYPct: Number(raw.textYPct ?? 52),
    textColor: raw.textColor || '#FFFFFF',
    textAlign: raw.textAlign === 'center' || raw.textAlign === 'right' ? raw.textAlign : 'left',
    createdAt: raw.createdAt || row.created_at,
    updatedAt: raw.updatedAt || row.updated_at,
  };
}

export async function listCustomBusinessCardTemplates(): Promise<CustomBusinessCardTemplate[]> {
  const localItems = await readLocalCustomTemplates();

  try {
    const { data, error } = await supabase
      .from('custom_card_templates')
      .select('id, template_kind, name, payload_json, created_at, updated_at')
      .eq('template_kind', TEMPLATE_KIND)
      .order('updated_at', { ascending: false });

    if (error || !Array.isArray(data)) {
      return localItems;
    }

    const remoteItems = (data as DbCustomTemplateRow[])
      .map(hydrateBusinessTemplateRow)
      .filter((item): item is CustomBusinessCardTemplate => Boolean(item));

    if (remoteItems.length === 0 && localItems.length > 0 && !hasMigratedToSupabase()) {
      const rows = localItems.map((item) => ({
        id: item.id,
        template_kind: TEMPLATE_KIND,
        name: item.name,
        payload_json: item,
        created_at: item.createdAt || new Date().toISOString(),
        updated_at: item.updatedAt || new Date().toISOString(),
      }));
      const { error: upsertErr } = await supabase
        .from('custom_card_templates')
        .upsert(rows, { onConflict: 'id' });
      if (!upsertErr) {
        markMigratedToSupabase();
      }
      return localItems;
    }

    markMigratedToSupabase();
    await replaceLocalCustomTemplates(remoteItems);
    return sortNewestFirst(remoteItems);
  } catch {
    return localItems;
  }
}

export async function saveCustomBusinessCardTemplate(
  template: CustomBusinessCardTemplate
): Promise<CustomBusinessCardTemplate[]> {
  const localUpdated = await putLocalCustomTemplate(template);

  try {
    const { error } = await supabase.from('custom_card_templates').upsert(
      {
        id: template.id,
        template_kind: TEMPLATE_KIND,
        name: template.name,
        payload_json: template,
        created_at: template.createdAt || new Date().toISOString(),
        updated_at: template.updatedAt || new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (!error) {
      markMigratedToSupabase();
      return await listCustomBusinessCardTemplates();
    }
  } catch {
    // Keep local IndexedDB copy if Supabase table is not provisioned or offline
  }

  return localUpdated;
}

export async function deleteCustomBusinessCardTemplate(
  id: string
): Promise<CustomBusinessCardTemplate[]> {
  const localUpdated = await removeLocalCustomTemplate(id);

  try {
    const { error } = await supabase
      .from('custom_card_templates')
      .delete()
      .eq('id', id)
      .eq('template_kind', TEMPLATE_KIND);
    if (!error) {
      markMigratedToSupabase();
      return await listCustomBusinessCardTemplates();
    }
  } catch {
    // Keep local deletion if Supabase table is not provisioned or offline
  }

  return localUpdated;
}

export async function readAndOptimizeCardImage(
  file: File,
  maxDimension = 1600
): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const validExt = ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp';
  if (!ALLOWED_IMAGE_TYPES.has(file.type) && !validExt) {
    throw new Error('Please upload a PNG, JPG, or WEBP image.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image must be 15 MB or smaller.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Unable to read uploaded image.'));
    };
    reader.onerror = () => reject(new Error('Failed to read uploaded image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode uploaded image.'));
    el.src = rawDataUrl;
  });

  if (img.naturalWidth <= maxDimension && img.naturalHeight <= maxDimension) {
    return rawDataUrl;
  }

  const scale = Math.min(maxDimension / img.naturalWidth, maxDimension / img.naturalHeight);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawDataUrl;
  ctx.drawImage(img, 0, 0, w, h);
  return file.type === 'image/png'
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', 0.92);
}
