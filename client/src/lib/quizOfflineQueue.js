// Lightweight IndexedDB queue for backing up unsaved quiz answers during temporary
// connectivity loss. MongoDB remains the authoritative store.

const DB_NAME = 'sms_quiz_backup_v1';
const STORE_NAME = 'pending_answers';

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putPendingAnswer(attemptId, questionId, payload) {
  try {
    const db = await openDb();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        key: `${attemptId}:${questionId}`,
        attemptId: String(attemptId),
        questionId: String(questionId),
        payload,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal fallback
  }
}

export async function removePendingAnswer(attemptId, questionId, maxRevision = null) {
  try {
    const db = await openDb();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const key = `${attemptId}:${questionId}`;
      if (maxRevision === null || maxRevision === undefined) {
        store.delete(key);
      } else {
        const getReq = store.get(key);
        getReq.onsuccess = () => {
          const existing = getReq.result;
          if (!existing) return;
          const queuedRev = existing?.payload?.clientRevision ?? 0;
          // Only delete if no newer local revision was queued while the network request was in flight.
          if (queuedRev <= maxRevision) {
            store.delete(key);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function getPendingAnswers(attemptId) {
  try {
    const db = await openDb();
    if (!db) return [];
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const all = req.result || [];
        resolve(all.filter((item) => item.attemptId === String(attemptId)));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function clearPendingAnswers(attemptId) {
  const items = await getPendingAnswers(attemptId);
  await Promise.all(items.map((item) => removePendingAnswer(attemptId, item.questionId)));
}
