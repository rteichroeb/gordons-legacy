import { describe, expect, test } from 'vitest';
import { openDatabase } from '../../server/src/database.ts';
import { changesSince, pushChanges, readChanges } from '../../server/src/records.ts';
import { memoryStore, type RecordStore } from '../src/state/indexed-db.ts';
import { ServerSync, type SyncedStore } from '../src/sync/server-sync.ts';
import { settingsRecordStore } from '../src/sync/settings-record.ts';

/*
 * Fork (Ryland): two devices of one account, his phone and his laptop, each with its own copy of the
 * records, syncing through the server's record logic (packages/server/src/records.ts) on an in-memory
 * database. The phone can be taken offline, as at the range.
 */
type AnyRecord = { id: string } & Record<string, unknown>;

function server() {
  const database = openDatabase(':memory:');
  database.prepare("INSERT INTO users (id, username, password_hash, created_at) VALUES (1, 'ryland', 'x', '2026-12-06')").run();
  return database;
}

function device(database: ReturnType<typeof server>, options: { online?: () => boolean } = {}) {
  const stores = {
    library: memoryStore<AnyRecord>(),
    components: memoryStore<AnyRecord>(),
    firearms: memoryStore<AnyRecord>(),
    inventory: memoryStore<AnyRecord>(),
    settings: settingsRecordStore(fakeStorage()) as unknown as RecordStore<AnyRecord>,
  } satisfies Record<SyncedStore, RecordStore<AnyRecord>>;
  let state: string | null = null;
  const pulled: SyncedStore[][] = [];
  const sync = new ServerSync({
    stores,
    readState: () => state,
    writeState: (text) => (state = text),
    api: '/api/',
    delay: 60_000,
    pulled: (touched) => pulled.push([...touched]),
    conflictCopy: (record) => ({ ...record, id: `${record.id}-copy`, name: `${String(record.name)} (copy)` }),
    fetch: async (url, init) => {
      if (options.online && !options.online()) throw new TypeError('Failed to fetch');
      const path = new URL(url, 'http://server').pathname;
      if (path === '/api/records' && init?.method === 'POST') {
        const read = readChanges((JSON.parse(String(init.body)) as { changes: unknown }).changes);
        if ('problem' in read) return Response.json({ error: read.problem }, { status: 400 });
        return Response.json(pushChanges(database, 1, read.changes, new Date()));
      }
      const since = Number(new URL(url, 'http://server').searchParams.get('since'));
      return Response.json(changesSince(database, 1, since));
    },
  });
  return { stores, sync, library: sync.tracked<AnyRecord>('library'), inventory: sync.tracked<AnyRecord>('inventory'), pulled };
}

function fakeStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  };
}

const fury = { id: 'fury', name: 'Fury 40.0 gr', updatedAt: '2026-12-06T10:00:00Z' };

describe('two devices of one account', () => {
  test('a load saved on the phone is on the laptop after both sync', async () => {
    const database = server();
    const phone = device(database);
    const laptop = device(database);
    await phone.library.put(fury);
    expect(phone.sync.pending).toBe(1);
    await phone.sync.sync();
    expect(phone.sync.pending).toBe(0);
    await laptop.sync.sync();
    expect(await laptop.stores.library.list()).toEqual([fury]);
    expect(laptop.pulled).toEqual([['library']]);
  });

  test('offline at the range, changes wait on the phone and go once it is back online', async () => {
    const database = server();
    let online = false;
    const phone = device(database, { online: () => online });
    await phone.library.put(fury);
    await phone.sync.sync();
    expect(phone.sync.status).toBe('offline');
    expect(phone.sync.pending).toBe(1);
    online = true;
    await phone.sync.sync();
    expect(phone.sync.status).toBe('idle');
    expect(changesSince(database, 1, 0).records.map((record) => record.id)).toEqual(['fury']);
  });

  test('a load changed on both devices is never lost: the server keeps one, the other comes back as a copy', async () => {
    const database = server();
    const phone = device(database);
    const laptop = device(database);
    await phone.library.put(fury);
    await phone.sync.sync();
    await laptop.sync.sync();

    await phone.library.put({ ...fury, name: 'Fury 40.3 gr' });
    await laptop.library.put({ ...fury, name: 'Fury 40.6 gr' });
    await phone.sync.sync();
    await laptop.sync.sync();
    await laptop.sync.sync();
    await phone.sync.sync();

    const names = async (store: RecordStore<AnyRecord>) => (await store.list()).map((record) => record.name).sort();
    expect(await names(laptop.stores.library)).toEqual(['Fury 40.3 gr', 'Fury 40.6 gr (copy)']);
    expect(await names(phone.stores.library)).toEqual(['Fury 40.3 gr', 'Fury 40.6 gr (copy)']);
  });

  test('for the stock, the newer of two changes wins', async () => {
    const database = server();
    const phone = device(database);
    const laptop = device(database);
    const n555 = { id: 'n555', count: 8, updatedAt: '2026-12-06T10:00:00Z' };
    await phone.inventory.put(n555);
    await phone.sync.sync();
    await laptop.sync.sync();

    await laptop.inventory.put({ ...n555, count: 7, updatedAt: '2026-12-06T12:00:00Z' });
    await phone.inventory.put({ ...n555, count: 6, updatedAt: '2026-12-06T11:00:00Z' });
    await laptop.sync.sync();
    await phone.sync.sync();
    expect(await phone.stores.inventory.list()).toEqual([{ ...n555, count: 7, updatedAt: '2026-12-06T12:00:00Z' }]);
  });

  test('a removal reaches the other device; an edit made meanwhile wins over it', async () => {
    const database = server();
    const phone = device(database);
    const laptop = device(database);
    await phone.library.putAll([fury, { id: 'vanguard', name: 'Vanguard', updatedAt: '2026-12-06T10:00:00Z' }]);
    await phone.sync.sync();
    await laptop.sync.sync();

    await laptop.library.remove('vanguard');
    await laptop.library.remove('fury');
    await phone.library.put({ ...fury, name: 'Fury, edited at the range' });
    await laptop.sync.sync();
    await phone.sync.sync();
    await laptop.sync.sync();

    const ids = async (store: RecordStore<AnyRecord>) => (await store.list()).map((record) => `${record.id}:${String(record.name)}`);
    expect(await ids(phone.stores.library)).toEqual(['fury:Fury, edited at the range']);
    expect(await ids(laptop.stores.library)).toEqual(['fury:Fury, edited at the range']);
  });

  test('the settings follow the account', async () => {
    const database = server();
    const phone = device(database);
    const laptop = device(database);
    await phone.sync.tracked<AnyRecord>('settings').put({ id: 'settings', settings: { unitSystem: 'imperial' }, updatedAt: '2026-12-06T10:00:00Z' });
    await phone.sync.sync();
    await laptop.sync.sync();
    expect(await laptop.stores.settings.list()).toEqual([{ id: 'settings', settings: { unitSystem: 'imperial' }, updatedAt: '2026-12-06T10:00:00Z' }]);
    expect(laptop.pulled).toEqual([['settings']]);
  });
});
