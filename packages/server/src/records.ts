import type { DatabaseSync } from 'node:sqlite';
import { inTransaction } from './database.ts';

/**
 * What each account saved in the app, kept so that every device it signs in on sees the same. The
 * server doesn't read the records: each is the JSON the app's store holds, and the app checks what it
 * reads, as it does with what it reads from the browser's own storage.
 *
 * A device sends its changes with the revision each record had when it last saw it (`base`). A record
 * changed since by another device is not overwritten: the change comes back as a conflict, with the
 * server's version, and the app decides (app: sync/server-sync.ts).
 */

/** The app's stores kept here (app: state/indexed-db.ts), and its settings. */
export const STORES = ['library', 'components', 'firearms', 'inventory', 'settings'] as const;
export type Store = (typeof STORES)[number];

/** Longest record id: the app's are UUIDs or short names. */
const MAXIMUM_ID_LENGTH = 200;
/** Largest record, bytes of JSON: a load with its target photos. */
export const MAXIMUM_RECORD_BYTES = 32 * 1024 * 1024;
/** Records per answer to a device catching up; it asks again for the rest. */
export const PAGE = 200;

export interface RecordChange {
  store: Store;
  id: string;
  /** The record, or null when it was removed. */
  body: unknown;
  /** The revision the device last saw of it, null when it never saw it. */
  base: number | null;
}

export interface StoredRecord {
  store: Store;
  id: string;
  /** The record, or null when it was removed. */
  body: unknown;
  revision: number;
}

/** A device's changes as sent, checked; a message for the first thing wrong. */
export function readChanges(value: unknown): { changes: RecordChange[] } | { problem: string } {
  if (!Array.isArray(value)) return { problem: 'changes must be a list' };
  const changes: RecordChange[] = [];
  for (const [index, item] of value.entries()) {
    const change = item as Partial<Record<keyof RecordChange, unknown>> | null;
    if (typeof change !== 'object' || change === null) return { problem: `change ${index} is not an object` };
    if (!STORES.includes(change.store as Store)) return { problem: `change ${index}: unknown store` };
    if (typeof change.id !== 'string' || change.id === '' || change.id.length > MAXIMUM_ID_LENGTH) return { problem: `change ${index}: bad id` };
    const body = change.body;
    if (body !== null && (typeof body !== 'object' || Array.isArray(body) || (body as { id?: unknown }).id !== change.id)) {
      return { problem: `change ${index}: the body must be null or an object with the change's id` };
    }
    if (change.base !== null && !(Number.isSafeInteger(change.base) && (change.base as number) >= 0)) return { problem: `change ${index}: bad base` };
    changes.push({ store: change.store as Store, id: change.id, body, base: change.base as number | null });
  }
  return { changes };
}

/**
 * Writes a device's changes. Each is written unless the server holds a revision of the record other than
 * the one the device started from; then it is returned in `conflicts`, with what the server holds.
 */
export function pushChanges(
  database: DatabaseSync,
  userId: number,
  changes: readonly RecordChange[],
  now: Date,
): { applied: Array<{ store: Store; id: string; revision: number }>; conflicts: StoredRecord[] } {
  return inTransaction(database, () => {
    const applied: Array<{ store: Store; id: string; revision: number }> = [];
    const conflicts: StoredRecord[] = [];
    const read = database.prepare('SELECT body, revision FROM records WHERE user_id = ? AND store = ? AND id = ?');
    const write = database.prepare(
      `INSERT INTO records (user_id, store, id, body, revision, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, store, id) DO UPDATE SET body = excluded.body, revision = excluded.revision, updated_at = excluded.updated_at`,
    );
    let revision = Number(database.prepare('SELECT COALESCE(MAX(revision), 0) AS latest FROM records').get()!.latest);
    for (const change of changes) {
      const stored = read.get(userId, change.store, change.id);
      // A record the server has never held (or no longer holds) is simply written.
      if (stored && Number(stored.revision) !== change.base) {
        conflicts.push({ store: change.store, id: change.id, body: parseBody(stored.body), revision: Number(stored.revision) });
        continue;
      }
      revision += 1;
      write.run(userId, change.store, change.id, change.body === null ? null : JSON.stringify(change.body), revision, now.toISOString());
      applied.push({ store: change.store, id: change.id, revision });
    }
    return { applied, conflicts };
  });
}

/** The account's records changed after revision `since`, oldest first, a page at a time. */
export function changesSince(database: DatabaseSync, userId: number, since: number): { records: StoredRecord[]; more: boolean } {
  const rows = database
    .prepare('SELECT store, id, body, revision FROM records WHERE user_id = ? AND revision > ? ORDER BY revision LIMIT ?')
    .all(userId, since, PAGE + 1);
  return {
    records: rows.slice(0, PAGE).map((row) => ({ store: String(row.store) as Store, id: String(row.id), body: parseBody(row.body), revision: Number(row.revision) })),
    more: rows.length > PAGE,
  };
}

function parseBody(body: unknown): unknown {
  return body === null || body === undefined ? null : (JSON.parse(String(body)) as unknown);
}
