import type { DatabaseSync } from 'node:sqlite';
import { hashPassword, passwordProblem, verifyPassword, type ScryptCost } from './passwords.ts';

/**
 * The accounts. They are made on the server with the `users` command, never from the web: the site is
 * public, and an open sign-up would let anyone use it.
 */
export interface User {
  id: number;
  username: string;
}

/** Lower-case letters, digits, dot, dash, underscore; 2 to 32 characters. */
const USERNAME = /^[a-z0-9._-]{2,32}$/;

/** A username as typed, the way it is stored: trimmed, lower case. */
export function normalUsername(typed: string): string {
  return typed.trim().toLowerCase();
}

export function validUsername(username: string): boolean {
  return USERNAME.test(username);
}

export async function createUser(database: DatabaseSync, typedName: string, password: string, now: Date, cost?: ScryptCost): Promise<User> {
  const username = normalUsername(typedName);
  if (!validUsername(username)) throw new Error('A username is 2 to 32 lower-case letters, digits, dots, dashes or underscores.');
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem === 'tooShort' ? 'The password is too short (10 characters at least).' : 'The password is too long.');
  if (findUser(database, username)) throw new Error(`The user ${username} already exists.`);
  const hash = await hashPassword(password, cost);
  const result = database.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)').run(username, hash, now.toISOString());
  return { id: Number(result.lastInsertRowid), username };
}

export function findUser(database: DatabaseSync, username: string): User | undefined {
  const row = database.prepare('SELECT id, username FROM users WHERE username = ?').get(normalUsername(username));
  return row ? { id: Number(row.id), username: String(row.username) } : undefined;
}

export function listUsers(database: DatabaseSync): User[] {
  return database
    .prepare('SELECT id, username FROM users ORDER BY username')
    .all()
    .map((row) => ({ id: Number(row.id), username: String(row.username) }));
}

/**
 * The user whose password this is, or undefined. An unknown username costs a hash like a known one, so
 * that the time taken doesn't tell which usernames exist.
 */
export async function checkPassword(database: DatabaseSync, username: string, password: string): Promise<User | undefined> {
  const row = database.prepare('SELECT id, username, password_hash FROM users WHERE username = ?').get(normalUsername(username));
  const stored = row ? String(row.password_hash) : await unknownUserHash();
  const matches = await verifyPassword(password, stored);
  return row && matches ? { id: Number(row.id), username: String(row.username) } : undefined;
}

/** A hash of no one's password, at the default cost, for unknown usernames; made once, when first needed. */
let unknownUser: Promise<string> | undefined;
function unknownUserHash(): Promise<string> {
  unknownUser ??= hashPassword('no such user');
  return unknownUser;
}

/** Sets a user's password, and signs them out everywhere but the session kept. */
export async function setPassword(database: DatabaseSync, userId: number, password: string, keepSessionHash?: string, cost?: ScryptCost): Promise<void> {
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  const hash = await hashPassword(password, cost);
  database.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, userId);
  database.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash IS NOT ?').run(userId, keepSessionHash ?? null);
}

/** Removes a user, with their sessions and records. */
export function removeUser(database: DatabaseSync, userId: number): void {
  database.prepare('DELETE FROM users WHERE id = ?').run(userId);
}
