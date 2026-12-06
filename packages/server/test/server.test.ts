import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createUser } from '../src/accounts.ts';
import { openDatabase } from '../src/database.ts';
import { MAXIMUM_FAILURES } from '../src/login-throttle.ts';
import { hashPassword, verifyPassword } from '../src/passwords.ts';
import { filePath } from '../src/static-files.ts';
import { createHandler } from '../src/server.ts';

/*
 * The server as a browser meets it: a site with a page, an asset and the manifest, one account, and
 * requests over HTTP. Hashes use a low scrypt cost here, to keep the tests fast; the cost is part of
 * each hash, so the server checks them as it would real ones.
 */
const CHEAP = { N: 2 ** 10, r: 8, p: 1 };
const PASSWORD = 'correct horse battery';

let folder: string;
let server: Server;
let base: string;

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'gl-server-'));
  const site = join(folder, 'site');
  mkdirSync(join(site, 'assets'), { recursive: true });
  writeFileSync(join(site, 'index.html'), '<!doctype html><title>app</title>');
  writeFileSync(join(site, 'assets', 'app-1234.js'), 'console.log(1)');
  writeFileSync(join(site, 'manifest.webmanifest'), '{"name":"Gordon\'s Legacy"}');
  writeFileSync(join(site, 'icon.svg'), '<svg/>');
  const database = openDatabase(join(folder, 'test.sqlite'));
  await createUser(database, 'Ryland', PASSWORD, new Date(), CHEAP);
  await createUser(database, 'other', PASSWORD, new Date(), CHEAP);
  await createUser(database, 'friend', PASSWORD, new Date(), CHEAP);
  server = createServer(createHandler({ database, siteDirectory: site }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  rmSync(folder, { recursive: true, force: true });
});

/** A request as the site's own page makes it: same origin, the session cookie if given. */
function call(
  path: string,
  init: { method?: string; body?: unknown; cookie?: string; origin?: string | null; headers?: Record<string, string> } = {},
): Promise<Response> {
  const headers: Record<string, string> = { ...init.headers };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.cookie) headers.Cookie = init.cookie;
  if (init.origin !== null) headers.Origin = init.origin ?? base;
  return fetch(base + path, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers,
    redirect: 'manual',
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
}

async function signIn(username = 'ryland', password = PASSWORD): Promise<string> {
  const response = await call('/api/login', { body: { username, password } });
  expect(response.status).toBe(200);
  return response.headers.get('set-cookie')!.split(';')[0]!;
}

describe('signed out', () => {
  test('the app sends the browser to the sign-in page, which comes back to it', async () => {
    const response = await call('/');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/login?next=%2F');
    expect((await call('/login')).status).toBe(200);
  });

  test("the app's files are refused; the manifest and icon, for Add to Home Screen, are not", async () => {
    expect((await call('/assets/app-1234.js')).status).toBe(401);
    expect((await call('/api/records?since=0')).status).toBe(401);
    expect((await call('/manifest.webmanifest')).status).toBe(200);
    expect((await call('/icon.svg')).status).toBe(200);
  });
});

describe('signing in', () => {
  test('a wrong password is refused, a right one gives a session cookie that opens the app', async () => {
    expect((await call('/api/login', { body: { username: 'ryland', password: 'wrong password' } })).status).toBe(401);
    const cookie = await signIn('  Ryland ');
    const page = await call('/', { cookie });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('<title>app</title>');
    expect(await (await call('/api/session', { cookie })).json()).toEqual({ username: 'ryland' });
  });

  test('the cookie is HttpOnly and SameSite, and Secure behind HTTPS', async () => {
    const response = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base, 'X-Forwarded-Proto': 'https' },
      body: JSON.stringify({ username: 'ryland', password: PASSWORD }),
    });
    expect(response.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
  });

  test('a write from another site, or with no origin, is refused', async () => {
    expect((await call('/api/login', { body: { username: 'ryland', password: PASSWORD }, origin: 'https://elsewhere.example' })).status).toBe(403);
    expect((await call('/api/login', { body: { username: 'ryland', password: PASSWORD }, origin: null })).status).toBe(403);
  });

  test('after too many wrong passwords, even the right one waits', async () => {
    // From an address of its own (as Cloudflare names it), so that the other tests' address isn't held up.
    const headers = { 'CF-Connecting-IP': '203.0.113.7' };
    for (let attempt = 0; attempt < MAXIMUM_FAILURES; attempt++) {
      await call('/api/login', { body: { username: 'other', password: `guess ${attempt}` }, headers });
    }
    const response = await call('/api/login', { body: { username: 'other', password: PASSWORD }, headers });
    expect(response.status).toBe(429);
    expect(((await response.json()) as { retryAfterSeconds: number }).retryAfterSeconds).toBeGreaterThan(0);
  });

  test('signing out ends the session', async () => {
    const cookie = await signIn();
    expect((await call('/api/logout', { method: 'POST', cookie })).status).toBe(200);
    expect((await call('/api/session', { cookie })).status).toBe(401);
  });

  test('changing the password needs the current one, and signs out the other devices', async () => {
    const phone = await signIn();
    const laptop = await signIn();
    expect((await call('/api/password', { cookie: phone, body: { current: 'not it at all', next: 'a new long password' } })).status).toBe(403);
    expect((await call('/api/password', { cookie: phone, body: { current: PASSWORD, next: 'short' } })).status).toBe(400);
    expect((await call('/api/password', { cookie: phone, body: { current: PASSWORD, next: 'a new long password' } })).status).toBe(200);
    expect((await call('/api/session', { cookie: phone })).status).toBe(200);
    expect((await call('/api/session', { cookie: laptop })).status).toBe(401);
    await signIn('ryland', 'a new long password');
    expect((await call('/api/password', { cookie: phone, body: { current: 'a new long password', next: PASSWORD } })).status).toBe(200);
  });
});

describe("an account's records", () => {
  test('what one device writes, another reads; a removal is passed on too', async () => {
    const phone = await signIn();
    const laptop = await signIn();
    const pushed = await call('/api/records', {
      cookie: phone,
      body: { changes: [{ store: 'library', id: 'fury', body: { id: 'fury', name: 'Fury 40.0 gr' }, base: null }] },
    });
    const { applied } = (await pushed.json()) as { applied: Array<{ revision: number }> };
    expect(applied).toHaveLength(1);

    const read = (await (await call('/api/records?since=0', { cookie: laptop })).json()) as { records: Array<{ id: string; body: unknown; revision: number }> };
    expect(read.records).toEqual([{ store: 'library', id: 'fury', body: { id: 'fury', name: 'Fury 40.0 gr' }, revision: applied[0]!.revision }]);

    await call('/api/records', { cookie: laptop, body: { changes: [{ store: 'library', id: 'fury', body: null, base: applied[0]!.revision }] } });
    const after = (await (await call(`/api/records?since=${applied[0]!.revision}`, { cookie: phone })).json()) as { records: Array<{ body: unknown }> };
    expect(after.records.map((record) => record.body)).toEqual([null]);
  });

  test('a change made from a stale copy comes back as a conflict, with what the server holds', async () => {
    const cookie = await signIn();
    const first = (await (await call('/api/records', { cookie, body: { changes: [{ store: 'inventory', id: 'n555', body: { id: 'n555', count: 1 }, base: null }] } })).json()) as {
      applied: Array<{ revision: number }>;
    };
    const revision = first.applied[0]!.revision;
    await call('/api/records', { cookie, body: { changes: [{ store: 'inventory', id: 'n555', body: { id: 'n555', count: 2 }, base: revision }] } });
    const stale = (await (await call('/api/records', { cookie, body: { changes: [{ store: 'inventory', id: 'n555', body: { id: 'n555', count: 3 }, base: revision }] } })).json()) as {
      applied: unknown[];
      conflicts: Array<{ body: unknown }>;
    };
    expect(stale.applied).toEqual([]);
    expect(stale.conflicts.map((conflict) => conflict.body)).toEqual([{ id: 'n555', count: 2 }]);
  });

  test("one account never sees another's records", async () => {
    const mine = await signIn();
    await call('/api/records', { cookie: mine, body: { changes: [{ store: 'firearms', id: 'hmr', body: { id: 'hmr' }, base: null }] } });
    const theirs = await signIn('friend');
    const read = (await (await call('/api/records?since=0', { cookie: theirs })).json()) as { records: unknown[] };
    expect(read.records).toEqual([]);
    // Nor can a friend's device write into it: the record of the same id is the friend's own.
    const written = (await (await call('/api/records', { cookie: theirs, body: { changes: [{ store: 'firearms', id: 'hmr', body: { id: 'hmr', name: 'theirs' }, base: null }] } })).json()) as {
      conflicts: unknown[];
    };
    expect(written.conflicts).toEqual([]);
  });

  test('a malformed change is refused whole', async () => {
    const cookie = await signIn();
    const response = await call('/api/records', { cookie, body: { changes: [{ store: 'secrets', id: 'x', body: null, base: null }] } });
    expect(response.status).toBe(400);
    const mismatched = await call('/api/records', { cookie, body: { changes: [{ store: 'library', id: 'a', body: { id: 'b' }, base: null }] } });
    expect(mismatched.status).toBe(400);
  });
});

describe('files', () => {
  test('a path that leaves the site folder names no file', () => {
    expect(filePath('/srv/site', '/../etc/passwd')).toBe('/srv/site/etc/passwd');
    expect(filePath('/srv/site', '/%2e%2e/%2e%2e/etc/passwd')).toBe('/srv/site/etc/passwd');
    expect(filePath('/srv/site', '/assets/../index.html')).toBe('/srv/site/index.html');
    expect(filePath('/srv/site', '/')).toBe('/srv/site/index.html');
    expect(filePath('/srv/site', '/%00')).toBeUndefined();
  });
});

describe('passwords', () => {
  test('a hash checks its password and no other, and carries its cost', async () => {
    const hash = await hashPassword(PASSWORD, CHEAP);
    expect(hash.startsWith('scrypt$1024$8$1$')).toBe(true);
    expect(await verifyPassword(PASSWORD, hash)).toBe(true);
    expect(await verifyPassword('correct horse battery ', hash)).toBe(false);
    expect(await verifyPassword(PASSWORD, 'not a hash')).toBe(false);
  });
});
