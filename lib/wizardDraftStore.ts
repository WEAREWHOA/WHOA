/**
 * An unfinished listing, kept until they come back to it.
 *
 * WHY THIS IS NOT ON THE SERVER, which is the first thing to justify.
 * A draft is a half-formed thought: a title the artist has not settled
 * on, a price they are still deciding, three photos and a fourth they
 * have not taken yet. Three reasons it stays on the device:
 *
 *   IT MUST NOT REACH THE REVIEW QUEUE. The whole point of a draft is
 *   that nobody has to look at it yet. A server-side draft is a row
 *   somebody eventually has to decide what to do with, and the first
 *   time a reviewer sees a half-finished listing in their queue the
 *   feature has made their job worse rather than the artist's better.
 *
 *   THE PHOTOS ARE THE EXPENSIVE PART AND THEY ARE ALREADY HERE. They
 *   have been cropped and compressed in the browser (lib/imageCrop.ts)
 *   and are sitting in memory as Blobs. Saving them locally is free
 *   and instant. Sending them to the server would hit the same 4.5MB
 *   request cap the submission does, and would fill a bucket with
 *   photographs of things nobody ever listed.
 *
 *   IT IS NOBODY ELSE'S BUSINESS. Work an artist has not chosen to
 *   show us should not be sitting in our database.
 *
 * WHAT THAT COSTS, said plainly rather than hidden: the draft lives in
 * THIS browser on THIS device. Start on a laptop and you cannot finish
 * on a phone. The wizard says so where it offers to restore, because
 * the alternative is somebody losing an afternoon's work to an
 * assumption we never stated.
 *
 * IndexedDB rather than localStorage, because localStorage holds
 * strings and a photo is not one. Storing an image as base64 would
 * cost a third more space and a serialisation of every byte on every
 * save; IndexedDB takes a Blob as it is.
 */

const DB_NAME = "whoa-art-wizard";
const DB_VERSION = 1;
const STORE = "drafts";

/**
 * One draft per artist, not a list.
 *
 * Somebody listing two things at once is doing them one after the
 * other, and a drafts inbox is a second screen to build, explain and
 * maintain for a case nobody has asked for. If that changes, the key
 * is already per-artist and a suffix is all it would take.
 */
function keyFor(code: string): string {
  return code.trim().toUpperCase();
}

/** A photo as it survives being closed and reopened. */
export interface StoredPhoto {
  blob: Blob;
  name: string;
  type: string;
  sourceLongEdge: number;
  bytes: number;
  showsScale: boolean;
}

/**
 * Everything but the photos, as plain data.
 *
 * Deliberately `Record<string, unknown>` rather than the wizard's own
 * Draft type: this file should not have to change every time a field
 * is added to a form it does not own, and what comes back out is
 * merged over a fresh empty draft so a missing field is simply
 * absent rather than broken.
 */
export interface StoredDraft {
  code: string;
  savedAt: number;
  fields: Record<string, unknown>;
  photos: StoredPhoto[];
  /** Which step they were on, so they come back where they left off. */
  step: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB would not open."));
    // A private window, a browser with storage blocked, or a quota
    // refusal all land here rather than throwing synchronously.
    request.onblocked = () => reject(new Error("IndexedDB is blocked."));
  });
}

function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    open().then(
      (db) => {
        let request: IDBRequest<T>;
        try {
          const tx = db.transaction(STORE, mode);
          request = work(tx.objectStore(STORE));
        } catch (err) {
          db.close();
          reject(err);
          return;
        }
        request.onsuccess = () => {
          resolve(request.result);
          db.close();
        };
        request.onerror = () => {
          reject(request.error ?? new Error("The draft could not be reached."));
          db.close();
        };
      },
      (err) => reject(err),
    );
  });
}

/**
 * Whether drafts can be kept at all.
 *
 * A private window, a browser with site data blocked, or an old
 * engine without IndexedDB all mean no. Asked once and answered
 * honestly, so the wizard can leave the Save button off rather than
 * showing one that does nothing.
 */
export function draftsAvailable(): boolean {
  try {
    return typeof indexedDB !== "undefined";
  } catch {
    return false;
  }
}

/**
 * Write the draft.
 *
 * NEVER THROWS. A failed save must not interrupt somebody typing, and
 * the wizard shows whether the last save worked rather than
 * interrupting to say so. Returns false when nothing was written, so
 * the indicator can tell the truth.
 */
export async function saveDraft(draft: StoredDraft): Promise<boolean> {
  if (!draftsAvailable()) return false;
  try {
    await run("readwrite", (store) => store.put(draft, keyFor(draft.code)));
    return true;
  } catch (err) {
    console.error("Could not save the draft:", err);
    return false;
  }
}

export async function loadDraft(code: string): Promise<StoredDraft | null> {
  if (!draftsAvailable()) return null;
  try {
    const found = await run<StoredDraft | undefined>("readonly", (store) =>
      store.get(keyFor(code)),
    );
    // An empty draft is not worth offering to restore: somebody who
    // opened the form and closed it should not be asked about it.
    if (!found || (found.photos.length === 0 && !hasAnything(found.fields))) return null;
    return found;
  } catch (err) {
    console.error("Could not read the draft:", err);
    return null;
  }
}

export async function clearDraft(code: string): Promise<void> {
  if (!draftsAvailable()) return;
  try {
    await run("readwrite", (store) => store.delete(keyFor(code)));
  } catch (err) {
    console.error("Could not clear the draft:", err);
  }
}

/** Has anything actually been filled in, or is this a blank form? */
function hasAnything(fields: Record<string, unknown>): boolean {
  return Object.entries(fields).some(([key, value]) => {
    // Defaults that are set before anybody touches anything.
    if (key === "processingDays" || key === "promosOptIn" || key === "variants") return false;
    if (typeof value === "string") return value.trim() !== "";
    if (typeof value === "boolean") return value;
    if (Array.isArray(value)) return value.length > 0;
    if (value && typeof value === "object") return Object.keys(value).length > 0;
    return false;
  });
}

/** "Saved 4 minutes ago", for the indicator and the resume prompt. */
export function howLongAgo(savedAt: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - savedAt) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
