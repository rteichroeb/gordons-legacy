import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { checkPassword, setPassword, type User } from './accounts.ts';
import { loginPage } from './login-page.ts';
import { LoginThrottle } from './login-throttle.ts';
import { passwordProblem } from './passwords.ts';
import { changesSince, pushChanges, readChanges } from './records.ts';
import { createSession, endSession, SESSION_COOKIE, SESSION_DAYS, sessionUser, tokenHash } from './sessions.ts';
import { sendFile } from './static-files.ts';

/**
 * The HTTP side: the sign-in page, the account and records API, and the app's files, which only a
 * signed-in browser gets. Everything else the app does happens in the browser.
 *
 * | Route | |
 * |---|---|
 * | `GET /login` | The sign-in page. |
 * | `POST /api/login` | `{username, password}` → sets the session cookie. |
 * | `POST /api/logout` | Ends the session. |
 * | `GET /api/session` | `{username}`, or 401 when signed out. |
 * | `POST /api/password` | `{current, next}`: changes the password, signs out the other devices. |
 * | `GET /api/records?since=N` | The account's records changed after revision N (records.ts). |
 * | `POST /api/records` | `{changes}`: writes a device's changes; returns what was applied and the conflicts. |
 *
 * Writes must come from the site's own pages: a POST whose Origin is another site is refused, and the
 * session cookie is SameSite=Lax, so another site can't act with it.
 */
export interface ServerOptions {
  database: DatabaseSync;
  /** The built app (packages/app/dist). */
  siteDirectory: string;
  now?: () => Date;
}

/** Served to anyone: what "Add to Home Screen" and the sign-in page need, and nothing of the app. */
const PUBLIC_FILES = new Set(['/manifest.webmanifest', '/icon.svg']);
const SMALL_BODY = 16 * 1024;
const RECORDS_BODY = 64 * 1024 * 1024;

export function createHandler(options: ServerOptions): (request: IncomingMessage, response: ServerResponse) => Promise<void> {
  const { database, siteDirectory } = options;
  const now = options.now ?? (() => new Date());
  const throttle = new LoginThrottle();

  return async (request, response) => {
    try {
      securityHeaders(response);
      const url = new URL(request.url ?? '/', 'http://localhost');
      const path = url.pathname;
      const method = request.method ?? 'GET';
      const token = cookies(request)[SESSION_COOKIE];

      if (path.startsWith('/api/')) {
        if (method !== 'GET' && !sameOrigin(request)) return json(response, 403, { error: 'origin' });
        await api(request, response, method, path, url, token);
        return;
      }
      if (method !== 'GET' && method !== 'HEAD') return json(response, 405, { error: 'method' });
      if (path === '/login') {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(method === 'HEAD' ? undefined : loginPage());
        return;
      }
      if (!PUBLIC_FILES.has(path) && !sessionUser(database, token, now())) {
        // A page asked for goes to the sign-in page, which comes back here; anything else is refused.
        if (path === '/' || path.endsWith('.html')) {
          response.writeHead(302, { Location: `/login?next=${encodeURIComponent(path + url.search)}`, 'Cache-Control': 'no-store' });
          response.end();
        } else {
          json(response, 401, { error: 'signedOut' });
        }
        return;
      }
      if (!(await sendFile(response, siteDirectory, path, method === 'HEAD'))) json(response, 404, { error: 'notFound' });
    } catch (error) {
      const tooLarge = (error as { status?: number }).status === 413;
      if (!tooLarge) console.error(error);
      if (!response.headersSent) json(response, tooLarge ? 413 : 500, { error: tooLarge ? 'tooLarge' : 'server' });
      else response.destroy();
    }
  };

  async function api(request: IncomingMessage, response: ServerResponse, method: string, path: string, url: URL, token: string | undefined): Promise<void> {
    const route = `${method} ${path}`;
    if (route === 'POST /api/login') return login(request, response);
    if (route === 'POST /api/logout') {
      if (token) endSession(database, token);
      response.setHeader('Set-Cookie', sessionCookie(request, '', 0));
      return json(response, 200, {});
    }
    const user = sessionUser(database, token, now());
    if (!user) return json(response, 401, { error: 'signedOut' });
    if (route === 'GET /api/session') return json(response, 200, { username: user.username });
    if (route === 'POST /api/password') return changePassword(request, response, user, token!);
    if (route === 'GET /api/records') {
      const since = Number(url.searchParams.get('since') ?? '0');
      if (!Number.isSafeInteger(since) || since < 0) return json(response, 400, { error: 'since' });
      return json(response, 200, changesSince(database, user.id, since));
    }
    if (route === 'POST /api/records') {
      const body = await readJson(request, RECORDS_BODY);
      const read = readChanges((body as { changes?: unknown } | undefined)?.changes);
      if ('problem' in read) return json(response, 400, { error: 'changes', problem: read.problem });
      return json(response, 200, pushChanges(database, user.id, read.changes, now()));
    }
    json(response, 404, { error: 'notFound' });
  }

  async function login(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = (await readJson(request, SMALL_BODY)) as { username?: unknown; password?: unknown } | undefined;
    const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const keys = [`user:${username}`, `address:${clientAddress(request)}`];
    const wait = throttle.waitFor(keys, now().getTime());
    if (wait > 0) return json(response, 429, { error: 'throttled', retryAfterSeconds: Math.ceil(wait / 1000) });
    const user = username && password ? await checkPassword(database, username, password) : undefined;
    if (!user) {
      throttle.fail(keys, now().getTime());
      return json(response, 401, { error: 'wrong' });
    }
    throttle.succeed(keys);
    response.setHeader('Set-Cookie', sessionCookie(request, createSession(database, user.id, now()), SESSION_DAYS * 24 * 60 * 60));
    json(response, 200, { username: user.username });
  }

  async function changePassword(request: IncomingMessage, response: ServerResponse, user: User, token: string): Promise<void> {
    const body = (await readJson(request, SMALL_BODY)) as { current?: unknown; next?: unknown } | undefined;
    const current = typeof body?.current === 'string' ? body.current : '';
    const next = typeof body?.next === 'string' ? body.next : '';
    const keys = [`user:${user.username}`];
    if (throttle.waitFor(keys, now().getTime()) > 0) return json(response, 429, { error: 'throttled' });
    if (!(await checkPassword(database, user.username, current))) {
      throttle.fail(keys, now().getTime());
      return json(response, 403, { error: 'wrong' });
    }
    const problem = passwordProblem(next);
    if (problem) return json(response, 400, { error: problem });
    await setPassword(database, user.id, next, tokenHash(token));
    json(response, 200, {});
  }
}

function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

function securityHeaders(response: ServerResponse): void {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('X-Robots-Tag', 'noindex');
}

/** Reads a JSON body of at most `limit` bytes; undefined when it is not JSON. Too long a body throws. */
async function readJson(request: IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > limit) throw Object.assign(new Error('body too large'), { status: 413 });
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    return undefined;
  }
}

function cookies(request: IncomingMessage): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) result[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return result;
}

/** Secure when the browser came over HTTPS (Cloudflare and the proxy say so); local tests use plain HTTP. */
function sessionCookie(request: IncomingMessage, token: string, maxAgeSeconds: number): string {
  const secure = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

/** A write must come from a page of this site: its Origin's host is the one asked. */
function sameOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

/** The browser's address: Cloudflare's header, else the proxy's, else the connection's. */
function clientAddress(request: IncomingMessage): string {
  const cloudflare = request.headers['cf-connecting-ip'];
  if (typeof cloudflare === 'string' && cloudflare) return cloudflare;
  const forwarded = request.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded) return forwarded.split(',')[0]!.trim();
  return request.socket.remoteAddress ?? 'unknown';
}
