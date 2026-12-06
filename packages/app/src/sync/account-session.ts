import { databaseName, LOCAL_DATABASE, rememberAccount } from '../state/account-storage.ts';
import { remember, remembered } from '../state/browser-storage.ts';
import { deleteDatabase, indexedDbStore, type RecordStore } from '../state/indexed-db.ts';
import { SETTINGS_KEY } from '../state/settings.ts';
import { SETTINGS_ID } from './settings-record.ts';
import type { ServerSync, SyncedStore } from './server-sync.ts';

/**
 * Fork (Ryland): the app's side of signing in. The sign-in page itself is the server's
 * (packages/server/src/login-page.ts); the app asks the server who is signed in when it starts, and
 * follows: to the sign-in page when no one is, to the account's own data when it is someone else than
 * the browser remembered.
 */
export type SessionCheck =
  | { state: 'signedIn'; username: string }
  /** The server says no one is signed in. */
  | { state: 'signedOut' }
  /** The server couldn't be reached: offline, at the range. The app goes on with the account it remembers. */
  | { state: 'offline' }
  /** Served without accounts (the development server, or a copy hosted elsewhere): nothing to do. */
  | { state: 'noServer' };

export const API = './api/';

export async function checkSession(fetch: (url: string, init?: RequestInit) => Promise<Response>): Promise<SessionCheck> {
  let response: Response;
  try {
    response = await fetch(`${API}session`, { credentials: 'same-origin', cache: 'no-store' });
  } catch {
    return { state: 'offline' };
  }
  if (response.status === 401) return { state: 'signedOut' };
  if (!response.ok) return { state: 'noServer' };
  try {
    const answer = (await response.json()) as { username?: unknown };
    return typeof answer.username === 'string' ? { state: 'signedIn', username: answer.username } : { state: 'noServer' };
  } catch {
    // A page in place of the API's answer: a server that only serves files.
    return { state: 'noServer' };
  }
}

/** The sign-in page, asked to come back to this page. */
export function signInAddress(location: Pick<Location, 'pathname' | 'search'>): string {
  return `./login?next=${encodeURIComponent(location.pathname + location.search)}`;
}

/** Where an account's sync state is kept in the browser's storage. */
export function syncStateKey(account: string): string {
  return `gordons-legacy.sync~${account}`;
}

const ADOPTED_KEY = 'gordons-legacy.adopted';

/**
 * The first time a browser signs in, what it had saved before accounts existed (its loads, powders,
 * rifles and stock) goes into the account, so that nothing is left behind on the device: records the
 * account already has are kept as they are. Done once per browser; the records stay in the old database
 * too.
 */
export async function bringInLocalRecords(storage: Storage | undefined, sync: ServerSync, factory: IDBFactory = indexedDB): Promise<number> {
  if (remembered(storage, ADOPTED_KEY) !== null) return 0;
  let brought = 0;
  for (const name of ['library', 'components', 'firearms', 'inventory'] as const satisfies readonly SyncedStore[]) {
    const old = await indexedDbStore<{ id: string }>(name, factory, LOCAL_DATABASE).list();
    const account: RecordStore<{ id: string }> = sync.tracked(name);
    const present = new Set((await account.list()).map((record) => record.id));
    const missing = old.filter((record) => !present.has(record.id));
    if (missing.length > 0) await account.putAll(missing);
    brought += missing.length;
  }
  // The settings go up only if the account has none yet: they keep their date, so the account's wins.
  if (remembered(storage, SETTINGS_KEY) !== null) sync.markChanged('settings', SETTINGS_ID);
  remember(storage, ADOPTED_KEY, new Date().toISOString());
  return brought;
}

/**
 * Signs out: ends the session on the server, and removes the account's copy from this device, so that
 * the next person on it sees nothing of it. The caller first makes sure nothing waits to be sent.
 */
export async function signOut(
  storage: Storage | undefined,
  account: string,
  fetch: (url: string, init?: RequestInit) => Promise<Response>,
  factory: IDBFactory = indexedDB,
): Promise<void> {
  await fetch(`${API}logout`, { method: 'POST', credentials: 'same-origin' }).catch(() => undefined);
  await deleteDatabase(databaseName(account), factory);
  try {
    storage?.removeItem(syncStateKey(account));
  } catch {
    // Storage refused: the state is unreadable anyway.
  }
  rememberAccount(storage, undefined);
}

/** Changes the password; the server signs out the account's other devices. */
export async function changePassword(
  fetch: (url: string, init?: RequestInit) => Promise<Response>,
  current: string,
  next: string,
): Promise<'changed' | 'wrong' | 'tooShort' | 'tooLong' | 'throttled' | 'failed'> {
  try {
    const response = await fetch(`${API}password`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current, next }),
    });
    if (response.ok) return 'changed';
    const answer = (await response.json().catch(() => ({}))) as { error?: string };
    if (answer.error === 'wrong' || answer.error === 'tooShort' || answer.error === 'tooLong' || answer.error === 'throttled') return answer.error;
    return 'failed';
  } catch {
    return 'failed';
  }
}
