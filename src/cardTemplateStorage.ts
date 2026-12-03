import { SavedCardTemplate } from '../types/qr';

const DB_NAME = 'tapzo_card_studio_v1';
const DB_VERSION = 1;
const STORE_NAME = 'saved_templates';
const FALLBACK_LS_KEY = 'tapzo_saved_card_templates_fallback_v1';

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

export async function listSavedCardTemplates(): Promise<SavedCardTemplate[]> {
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

export async function saveCardTemplateRecord(
  template: SavedCardTemplate
): Promise<SavedCardTemplate[]> {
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
    return await listSavedCardTemplates();
  } catch {
    const existing = readFallbackTemplates().filter((t) => t.id !== template.id);
    const updated = sortTemplatesNewestFirst([template, ...existing]);
    writeFallbackTemplates(updated);
    return updated;
  }
}

export async function deleteCardTemplateRecord(
  id: string
): Promise<SavedCardTemplate[]> {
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
    return await listSavedCardTemplates();
  } catch {
    const filtered = readFallbackTemplates().filter((t) => t.id !== id);
    writeFallbackTemplates(filtered);
    return filtered;
  }
}
