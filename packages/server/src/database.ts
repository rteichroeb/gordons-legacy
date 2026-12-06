import { DatabaseSync } from 'node:sqlite';

/**
 * The server's database: Node's built-in SQLite, one file. Three tables:
 *
 * - `users`: the accounts, made with the `users` command (users-command.ts); there is no sign-up.
 * - `sessions`: who is signed in, by the SHA-256 of the session token, never the token itself.
 * - `records`: what each account saved in the app, one row per record of one of the app's stores (its
 *   loads, powders, rifles, stock, settings), its body the record's JSON as the app wrote it. A removed
 *   record keeps its row with no body, so that other devices learn of the removal.
 *
 * `revision` orders every change of every account: a device asks for the changes after the last one it
 * saw, and a write names the revision it started from, so that a change made elsewhere is never
 * overwritten unseen (records.ts).
 */
export function openDatabase(path: string): DatabaseSync {
  const database = new DatabaseSync(path);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS records (
      user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      store TEXT NOT NULL,
      id TEXT NOT NULL,
      body TEXT,
      revision INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, store, id)
    );
    CREATE INDEX IF NOT EXISTS records_by_revision ON records (user_id, revision);
  `);
  return database;
}

/** Runs `work` in one transaction: all of its writes happen, or none. */
export function inTransaction<T>(database: DatabaseSync, work: () => T): T {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    database.exec('COMMIT');
    return result;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
