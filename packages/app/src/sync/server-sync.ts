import type { RecordStore } from '../state/indexed-db.ts';

/**
 * Fork (Ryland): keeps an account's records the same on every device it signs in on, through the server
 * (packages/server). The app keeps working on its own copy in the browser, offline too (at the range);
 * this sends what changed here when the server can be reached, and brings in what changed elsewhere.
 *
 * - Every write through a store from `tracked()` marks its record as changed (the outbox, kept in the
 *   browser's storage so that a change made offline survives the app being closed).
 * - `sync()` sends the changed records, each with the server revision it was last seen at, then asks for
 *   everything changed on the server since the last revision it saw.
 * - A record changed on the server since this device last saw it comes back as a conflict. A load is never
 *   lost: the server's version takes its place and this device's is kept beside it as a copy. For the
 *   other stores the newer of the two wins (their `updatedAt`), and the server's when neither says. A
 *   removal never wins over an edit: the edited record stays.
 */
export type SyncedStore = 'library' | 'components' | 'firearms' | 'inventory' | 'settings';
export const SYNCED_STORES: readonly SyncedStore[] = ['library', 'components', 'firearms', 'inventory', 'settings'];

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'signedOut' | 'failed';

type AnyRecord = { id: string } & Record<string, unknown>;

/** What sync remembers between visits, per account. */
interface SyncState {
  /** The last server revision brought in. */
  since: number;
  /** The server revision of each record (`store/id`) as last seen. */
  revisions: Record<string, number>;
  /** Records changed here and not yet sent, with a counter raised at every change. */
  outbox: Record<string, number>;
}

interface ServerRecord {
  store: SyncedStore;
  id: string;
  body: AnyRecord | null;
  revision: number;
}

export interface SyncOptions {
  /** The browser's own stores, written to directly when changes come in. */
  stores: Record<SyncedStore, RecordStore<AnyRecord>>;
  /** Reads and writes the state above (the browser's storage, under a key of the account). */
  readState: () => string | null;
  writeState: (text: string) => void;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** Where the API is, ending in a slash (`./api/`). */
  api: string;
  /** Called with the stores that changes came into, so that the app reads them again. */
  pulled: (stores: ReadonlySet<SyncedStore>) => void;
  /** A load kept beside the server's version after a conflict: a new id, a name saying what it is. */
  conflictCopy: (record: AnyRecord) => AnyRecord;
  /** Milliseconds between a change and the sync that sends it. */
  delay?: number;
}

/** Changes sent per request, so that a few loads with photos don't make one huge request. */
const BATCH_BYTES = 8 * 1024 * 1024;

export class ServerSync {
  status: SyncStatus = 'idle';
  lastSynced: Date | undefined;
  private state: SyncState;
  private readonly listeners = new Set<() => void>();
  private running: Promise<void> | undefined;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly options: SyncOptions;

  constructor(options: SyncOptions) {
    this.options = options;
    this.state = readState(options.readState());
  }

  /** How many records changed here wait to be sent. */
  get pending(): number {
    return Object.keys(this.state.outbox).length;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** A store whose writes are sent to the server: the one the app uses. */
  tracked<T extends { id: string }>(name: SyncedStore): RecordStore<T> {
    const store = this.options.stores[name] as unknown as RecordStore<T>;
    const mark = (...ids: string[]) => {
      for (const id of ids) this.markChanged(name, id);
    };
    return {
      list: () => store.list(),
      put: async (record) => {
        await store.put(record);
        mark(record.id);
      },
      putAll: async (records) => {
        await store.putAll(records);
        mark(...records.map((record) => record.id));
      },
      putIf: async (record, unchanged) => {
        const written = await store.putIf(record, unchanged);
        if (written) mark(record.id);
        return written;
      },
      putAllIf: async (records, unchanged) => {
        const written = await store.putAllIf(records, unchanged);
        if (written) mark(...records.map((record) => record.id));
        return written;
      },
      update: async (id, change) => {
        const written = await store.update(id, change);
        if (written !== undefined) mark(id);
        return written;
      },
      remove: async (id) => {
        await store.remove(id);
        mark(id);
      },
    };
  }

  /** Marks a record as changed here (a write that didn't go through `tracked`, like the settings). */
  markChanged(store: SyncedStore, id: string): void {
    const key = keyOf(store, id);
    this.state.outbox[key] = (this.state.outbox[key] ?? 0) + 1;
    this.save();
    this.changed();
    this.schedule();
  }

  /** Syncs soon: several changes in a row go in one sync. */
  schedule(delay = this.options.delay ?? 1500): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.sync();
    }, delay);
  }

  /** Sends what changed here, then brings in what changed elsewhere. One sync at a time; a request during one runs after it. */
  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.syncOnce();
      } while (this.again && this.status === 'idle');
    })().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async syncOnce(): Promise<void> {
    this.status = 'syncing';
    this.changed();
    try {
      await this.push();
      await this.pull();
      this.status = 'idle';
      this.lastSynced = new Date();
    } catch (error) {
      this.status = error instanceof SignedOut ? 'signedOut' : error instanceof TypeError ? 'offline' : 'failed';
      if (this.status === 'failed') console.warn('Sync failed:', error);
    }
    this.changed();
  }

  private async push(): Promise<void> {
    const sent = { ...this.state.outbox };
    let batch: Array<{ key: string; change: { store: SyncedStore; id: string; body: AnyRecord | null; base: number | null } }> = [];
    let bytes = 0;
    for (const key of Object.keys(sent)) {
      const [store, id] = splitKey(key);
      const body = (await this.read(store, id)) ?? null;
      batch.push({ key, change: { store, id, body, base: this.state.revisions[key] ?? null } });
      bytes += body ? JSON.stringify(body).length : 0;
      if (bytes >= BATCH_BYTES) {
        await this.send(batch, sent);
        batch = [];
        bytes = 0;
      }
    }
    if (batch.length > 0) await this.send(batch, sent);
  }

  private async send(
    batch: Array<{ key: string; change: { store: SyncedStore; id: string; body: AnyRecord | null; base: number | null } }>,
    sent: Record<string, number>,
  ): Promise<void> {
    const answer = (await this.request('records', { method: 'POST', body: JSON.stringify({ changes: batch.map((item) => item.change) }) })) as {
      applied: Array<{ store: SyncedStore; id: string; revision: number }>;
      conflicts: ServerRecord[];
    };
    for (const applied of answer.applied) {
      const key = keyOf(applied.store, applied.id);
      this.state.revisions[key] = applied.revision;
      // Changed again while it was being sent: it stays in the outbox, to go with the next sync.
      if (this.state.outbox[key] === sent[key]) delete this.state.outbox[key];
    }
    const touched = new Set<SyncedStore>();
    for (const conflict of answer.conflicts) {
      if (await this.settle(conflict, sent)) touched.add(conflict.store);
    }
    this.save();
    if (touched.size > 0) this.options.pulled(touched);
  }

  /**
   * Settles a record changed both here and on the server. Resolves whether the copy here was changed;
   * when this device's version is to win, it stays in the outbox, to be sent again over the server's.
   */
  private async settle(server: ServerRecord, sent: Record<string, number>): Promise<boolean> {
    const key = keyOf(server.store, server.id);
    const store = this.options.stores[server.store];
    const local = (await this.read(server.store, server.id)) ?? null;
    this.state.revisions[key] = server.revision;
    // Ours wins: an edit over a removal, or the newer of two edits.
    if (local && (!server.body || (server.store !== 'library' && newer(local, server.body)))) {
      this.again = true;
      return false;
    }
    if (this.state.outbox[key] === sent[key]) delete this.state.outbox[key];
    if (local && server.store === 'library' && !sameRecord(local, server.body)) {
      const copy = this.options.conflictCopy(local);
      await store.put(copy);
      this.markChanged('library', copy.id);
    }
    if (server.body) await store.put(server.body);
    else await store.remove(server.id);
    return true;
  }

  private async pull(): Promise<void> {
    const touched = new Set<SyncedStore>();
    for (;;) {
      const page = (await this.request(`records?since=${this.state.since}`)) as { records: ServerRecord[]; more: boolean };
      for (const record of page.records) {
        const key = keyOf(record.store, record.id);
        this.state.since = Math.max(this.state.since, record.revision);
        // Changed here too: the next sync sends it, and the server says whether it conflicts.
        if (this.state.outbox[key] !== undefined || !SYNCED_STORES.includes(record.store)) continue;
        if (this.state.revisions[key] === record.revision) continue;
        const store = this.options.stores[record.store];
        if (record.body) await store.put(record.body);
        else await store.remove(record.id);
        this.state.revisions[key] = record.revision;
        touched.add(record.store);
      }
      this.save();
      if (!page.more) break;
    }
    if (touched.size > 0) this.options.pulled(touched);
  }

  private async read(store: SyncedStore, id: string): Promise<AnyRecord | undefined> {
    let found: AnyRecord | undefined;
    await this.options.stores[store].update(id, (stored) => {
      found = typeof stored === 'object' && stored !== null ? (stored as AnyRecord) : undefined;
      return undefined;
    });
    return found;
  }

  private async request(path: string, init: RequestInit = {}): Promise<unknown> {
    const response = await this.options.fetch(this.options.api + path, {
      ...init,
      credentials: 'same-origin',
      headers: init.body ? { 'Content-Type': 'application/json' } : {},
    });
    if (response.status === 401) throw new SignedOut();
    if (!response.ok) throw new Error(`The server answered ${response.status} to ${path}`);
    return response.json();
  }

  private save(): void {
    this.options.writeState(JSON.stringify(this.state));
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}

/** The session ended (expired, or signed out elsewhere): the user must sign in again. */
class SignedOut extends Error {}

function keyOf(store: SyncedStore, id: string): string {
  return `${store}/${id}`;
}

function splitKey(key: string): [SyncedStore, string] {
  const slash = key.indexOf('/');
  return [key.slice(0, slash) as SyncedStore, key.slice(slash + 1)];
}

function readState(text: string | null): SyncState {
  try {
    const state = JSON.parse(text ?? '') as Partial<SyncState>;
    return {
      since: Number.isSafeInteger(state.since) ? state.since! : 0,
      revisions: typeof state.revisions === 'object' && state.revisions !== null ? state.revisions : {},
      outbox: typeof state.outbox === 'object' && state.outbox !== null ? state.outbox : {},
    };
  } catch {
    return { since: 0, revisions: {}, outbox: {} };
  }
}

/** Whether `first` was saved after `second`, by their `updatedAt` (ISO 8601); false when either has none. */
function newer(first: AnyRecord, second: AnyRecord): boolean {
  return typeof first.updatedAt === 'string' && typeof second.updatedAt === 'string' && first.updatedAt > second.updatedAt;
}

function sameRecord(first: AnyRecord, second: AnyRecord | null): boolean {
  return second !== null && JSON.stringify(first) === JSON.stringify(second);
}
