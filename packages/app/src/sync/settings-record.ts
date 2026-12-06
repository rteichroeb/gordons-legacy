import { remember, remembered } from '../state/browser-storage.ts';
import { memoryStore, type RecordStore } from '../state/indexed-db.ts';
import { SETTINGS_KEY } from '../state/settings.ts';

/**
 * Fork (Ryland): the settings (units, language, engine, folded groups…) seen as one record, so that they
 * follow the account from device to device like its loads (server-sync.ts). They stay where the app
 * keeps them, in the browser's storage; the record is `{ id: 'settings', settings, updatedAt }`, its date
 * kept beside them so that the newer of two devices' settings wins.
 */
export const SETTINGS_ID = 'settings';
const UPDATED_KEY = 'gordons-legacy.settings-updated';

export interface SettingsRecord {
  id: typeof SETTINGS_ID;
  settings: unknown;
  /** When they were last changed on any device, ISO 8601. */
  updatedAt: string;
}

/** Notes that the settings were just changed here; the caller then marks them for sync. */
export function settingsChanged(storage: Storage | undefined, now = new Date()): void {
  remember(storage, UPDATED_KEY, now.toISOString());
}

export function settingsRecordStore(storage: Storage | undefined): RecordStore<SettingsRecord> {
  const read = (): SettingsRecord | undefined => {
    const text = remembered(storage, SETTINGS_KEY);
    if (text === null) return undefined;
    try {
      return { id: SETTINGS_ID, settings: JSON.parse(text) as unknown, updatedAt: remembered(storage, UPDATED_KEY) ?? new Date(0).toISOString() };
    } catch {
      return undefined;
    }
  };
  const write = (record: SettingsRecord) => {
    if (record.id !== SETTINGS_ID) return;
    remember(storage, SETTINGS_KEY, JSON.stringify(record.settings));
    remember(storage, UPDATED_KEY, record.updatedAt);
  };
  // The store's other operations follow from reading and writing the one record; a memory store does
  // the bookkeeping, filled from the browser's storage at each call and written back after.
  const around = async <R>(action: (store: RecordStore<SettingsRecord>) => Promise<R>): Promise<R> => {
    const store = memoryStore<SettingsRecord>();
    const before = read();
    if (before) await store.put(before);
    const result = await action(store);
    const after = (await store.list())[0];
    if (after) write(after);
    else if (before) {
      try {
        storage?.removeItem(SETTINGS_KEY);
      } catch {
        // Storage refused: nothing to remove then.
      }
    }
    return result;
  };
  return {
    list: async () => {
      const record = read();
      return record ? [record] : [];
    },
    put: (record) => around((store) => store.put(record)),
    putAll: (records) => around((store) => store.putAll(records)),
    putIf: (record, unchanged) => around((store) => store.putIf(record, unchanged)),
    putAllIf: (records, unchanged) => around((store) => store.putAllIf(records, unchanged)),
    update: (id, change) => around((store) => store.update(id, change)),
    remove: (id) => around((store) => store.remove(id)),
  };
}
