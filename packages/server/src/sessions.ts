import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { User } from './accounts.ts';

/**
 * Sign-in sessions. The browser holds a random token in an HttpOnly cookie; the database holds only its
 * SHA-256, so that a copy of the database signs no one in.
 *
 * A session lasts 180 days and is renewed when used, so that the phone stays signed in between trips to
 * the range: the app works offline there, and must not find itself signed out when it comes back.
 */
export const SESSION_COOKIE = 'gl_session';
export const SESSION_DAYS = 180;
const DAY = 24 * 60 * 60 * 1000;
/** A session is renewed when used at least a day after its last renewal: not a write per request. */
const RENEWAL = DAY;

export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createSession(database: DatabaseSync, userId: number, now: Date): string {
  const token = randomBytes(32).toString('base64url');
  database
    .prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(tokenHash(token), userId, now.toISOString(), new Date(now.getTime() + SESSION_DAYS * DAY).toISOString());
  return token;
}

/** The user signed in with this token, or undefined when it is unknown or expired. */
export function sessionUser(database: DatabaseSync, token: string | undefined, now: Date): User | undefined {
  if (!token) return undefined;
  const hash = tokenHash(token);
  const row = database
    .prepare('SELECT users.id, users.username, sessions.expires_at FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ?')
    .get(hash);
  if (!row) return undefined;
  const expires = new Date(String(row.expires_at)).getTime();
  if (expires <= now.getTime()) {
    endSession(database, token);
    return undefined;
  }
  if (expires - now.getTime() < SESSION_DAYS * DAY - RENEWAL) {
    database.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(new Date(now.getTime() + SESSION_DAYS * DAY).toISOString(), hash);
  }
  return { id: Number(row.id), username: String(row.username) };
}

export function endSession(database: DatabaseSync, token: string): void {
  database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
}

/** Drops the sessions that have expired, so that the table doesn't grow without end. */
export function forgetExpiredSessions(database: DatabaseSync, now: Date): void {
  database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());
}
