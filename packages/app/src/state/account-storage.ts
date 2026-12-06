import { browserStorage, remember, remembered } from './browser-storage.ts';

/**
 * Fork (Ryland): which account this browser is signed in as, remembered so that the app starts in that
 * account's data at once, offline too (at the range), before the server has been asked.
 *
 * Each account keeps its own copy of its records in its own IndexedDB database, so that two accounts
 * signed in on one device never see each other's loads. A browser never signed in (the app served
 * without accounts, or the single-file copy) keeps using the database it always had.
 */
const ACCOUNT_KEY = 'gordons-legacy.account';
/** The database of a browser with no account: the app's own, from before accounts. */
export const LOCAL_DATABASE = 'gordons-legacy';

export function signedInAccount(storage: Storage | undefined = browserStorage()): string | undefined {
  return remembered(storage, ACCOUNT_KEY) ?? undefined;
}

export function rememberAccount(storage: Storage | undefined, username: string | undefined): void {
  if (username !== undefined) {
    remember(storage, ACCOUNT_KEY, username);
    return;
  }
  try {
    storage?.removeItem(ACCOUNT_KEY);
  } catch {
    // Storage refused: the account is forgotten when the browser lets go of the page anyway.
  }
}

/** The IndexedDB database that holds an account's records on this device. */
export function databaseName(account: string | undefined): string {
  return account === undefined ? LOCAL_DATABASE : `${LOCAL_DATABASE}~${account}`;
}
