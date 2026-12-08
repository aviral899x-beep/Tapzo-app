import { supabase } from '../services/supabaseClient';
import { SavedCardTemplate } from '../types/qr';

const DB_NAME = 'tapzo_card_studio_v1';
const DB_VERSION = 1;
const STORE_NAME = 'saved_templates';
const FALLBACK_LS_KEY = 'tapzo_saved_card_templates_fallback_v1';
const MIGRATED_LS_KEY = 'tapzo_card_studio_sb_migrated_v1';
const TEMPLATE_KIND = 'card_studio';

function sortTemplatesNewestFirst(items: SavedCardTemplate[]): SavedCardTemplate[] {
  return [...items].sort((a, b) => {
    const tA = new Date(a.updatedAt || a.createdAt).getTime() || 0;
    const tB = new Date(b.updatedAt || b.createdAt).getTime() || 0;
    return tB - tA;
  });
}

function readFallbackTemplates(): SavedCardTemplate[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(FALLBACK_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortTemplatesNewestFirst(parsed) : [];
  } catch {
    return [];
  }
}

function writeFallbackTemplates(items: SavedCardTemplate[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore localStorage quota fallback failure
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

function openTemplateDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Failed to open template database.'));
  });
}

async function readLocalTemplates(): Promise<SavedCardTemplate[]> {
  try {
    const db = await openTemplateDatabase();
    return await new Promise<SavedCardTemplate[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as SavedCardTemplate[]) : [];
        resolve(sortTemplatesNewestFirst(rows));
      };
      req.onerror = () =>
        reject(req.error || new Error('Failed to read saved templates.'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    return readFallbackTemplates();
  }
}

async function replaceLocalTemplates(items: SavedCardTemplate[]): Promise<void> {
  const sorted = sortTemplatesNewestFirst(items);
  try {
    const db = await openTemplateDatabase();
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
        reject(tx.error || new Error('Failed to cache saved templates.'));
      };
    });
  } catch {
    writeFallbackTemplates(sorted);
  }
}

async function putLocalTemplate(template: SavedCardTemplate): Promise<SavedCardTemplate[]> {
  try {
    const db = await openTemplateDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(template);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Failed to save template record.'));
      };
    });
    return await readLocalTemplates();
  } catch {
    const existing = readFallbackTemplates().filter((t) => t.id !== template.id);
    const updated = sortTemplatesNewestFirst([template, ...existing]);
    writeFallbackTemplates(updated);
    return updated;
  }
}

async function removeLocalTemplate(id: string): Promise<SavedCardTemplate[]> {
  try {
    const db = await openTemplateDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Failed to delete template record.'));
      };
    });
    return await readLocalTemplates();
  } catch {
    const filtered = readFallbackTemplates().filter((t) => t.id !== id);
    writeFallbackTemplates(filtered);
    return filtered;
  }
}

interface DbTemplateRow {
  id: string;
  template_kind: string;
  name: string;
  payload_json: unknown;
  created_at: string;
  updated_at: string;
}

function hydrateTemplateRow(row: DbTemplateRow): SavedCardTemplate | null {
  const rawPayload =
    row.payload_json && typeof row.payload_json === 'object'
      ? (row.payload_json as Partial<SavedCardTemplate>)
      : null;
  if (!rawPayload || !rawPayload.imageDataUrl || !rawPayload.placement) {
    return null;
  }
  return {
    ...rawPayload,
    id: rawPayload.id || row.id,
    name: rawPayload.name || row.name,
    imageDataUrl: rawPayload.imageDataUrl,
    fileName: rawPayload.fileName || 'template.png',
    width: Number(rawPayload.width) || 1050,
    height: Number(rawPayload.height) || 600,
    placement: rawPayload.placement,
    createdAt: rawPayload.createdAt || row.created_at,
    updatedAt: rawPayload.updatedAt || row.updated_at,
  };
}

export async function listSavedCardTemplates(): Promise<SavedCardTemplate[]> {
  const localItems = await readLocalTemplates();

  try {
    const { data, error } = await supabase
      .from('custom_card_templates')
      .select('id, template_kind, name, payload_json, created_at, updated_at')
      .eq('template_kind', TEMPLATE_KIND)
      .order('updated_at', { ascending: false });

    if (error || !Array.isArray(data)) {
      return localItems;
    }

    const remoteItems = (data as DbTemplateRow[])
      .map(hydrateTemplateRow)
      .filter((item): item is SavedCardTemplate => Boolean(item));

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
    await replaceLocalTemplates(remoteItems);
    return sortTemplatesNewestFirst(remoteItems);
  } catch {
    return localItems;
  }
}

export async function saveCardTemplateRecord(
  template: SavedCardTemplate
): Promise<SavedCardTemplate[]> {
  const localUpdated = await putLocalTemplate(template);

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
      return await listSavedCardTemplates();
    }
  } catch {
    // Keep local IndexedDB copy if Supabase table is not provisioned or offline
  }

  return localUpdated;
}

export async function deleteCardTemplateRecord(
  id: string
): Promise<SavedCardTemplate[]> {
  const localUpdated = await removeLocalTemplate(id);

  try {
    const { error } = await supabase
      .from('custom_card_templates')
      .delete()
      .eq('id', id)
      .eq('template_kind', TEMPLATE_KIND);
    if (!error) {
      markMigratedToSupabase();
      return await listSavedCardTemplates();
    }
  } catch {
    // Keep local deletion if Supabase table is not provisioned or offline
  }

  return localUpdated;
}
