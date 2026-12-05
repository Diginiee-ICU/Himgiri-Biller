import { generateSafeUuid } from "@/lib/utils";

const DB_NAME = "himgiri_biller_offline_db";
const STORE_NAME = "offline_sync_queue";
const FALLBACK_KEY = "himgiri_biller_offline_queue_fallback";

export type OfflineActionType = "SAVE_DOCUMENT" | "RECORD_PAYMENT" | "SAVE_PARTY" | "SAVE_PRODUCT";

export interface QueuedOfflineAction {
  id: string;
  type: OfflineActionType;
  orgId: string;
  payload: unknown;
  createdAt: string;
  retryCount: number;
  lastError?: string;
}

function notifyQueueChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("offline-queue-changed"));
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallback(): QueuedOfflineAction[] {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFallback(items: QueuedOfflineAction[]) {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export async function getQueuedOfflineActions(): Promise<QueuedOfflineAction[]> {
  const db = await openDb();
  if (!db) return readFallback();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = (req.result || []) as QueuedOfflineAction[];
      list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      resolve(list);
    };
    req.onerror = () => resolve(readFallback());
  });
}

export async function getOfflineQueueCount(): Promise<number> {
  const items = await getQueuedOfflineActions();
  return items.length;
}

export async function enqueueOfflineAction(
  type: OfflineActionType,
  orgId: string,
  payload: unknown
): Promise<string> {
  const action: QueuedOfflineAction = {
    id: generateSafeUuid(),
    type,
    orgId,
    payload,
    createdAt: new Date().toISOString(),
    retryCount: 0,
  };

  const db = await openDb();
  if (!db) {
    const list = readFallback();
    list.push(action);
    writeFallback(list);
    notifyQueueChanged();
    return action.id;
  }

  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(action);
    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      const list = readFallback();
      list.push(action);
      writeFallback(list);
      resolve();
    };
  });

  notifyQueueChanged();
  return action.id;
}

export async function removeOfflineAction(id: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    writeFallback(readFallback().filter((item) => item.id !== id));
    notifyQueueChanged();
    return;
  }

  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  notifyQueueChanged();
}

export async function syncOfflineQueue(
  executor: (action: QueuedOfflineAction) => Promise<void>
): Promise<{ synced: number; failed: number }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }

  const actions = await getQueuedOfflineActions();
  let synced = 0;
  let failed = 0;

  for (const action of actions) {
    try {
      await executor(action);
      await removeOfflineAction(action.id);
      synced++;
    } catch (err) {
      failed++;
      const db = await openDb();
      const updated: QueuedOfflineAction = {
        ...action,
        retryCount: action.retryCount + 1,
        lastError: err instanceof Error ? err.message : "Sync failed",
      };
      if (db) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).put(updated);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
    }
  }

  notifyQueueChanged();
  return { synced, failed };
}
