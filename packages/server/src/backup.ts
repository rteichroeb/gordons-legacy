import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

/**
 * A daily copy of the database, with SQLite's `VACUUM INTO`, which writes a consistent copy while the
 * server keeps running. The last `keep` copies are kept, named by date (`2026-12-06.sqlite`).
 */
export function backUp(database: DatabaseSync, directory: string, now: Date, keep = 14): string {
  mkdirSync(directory, { recursive: true });
  const path = join(directory, `${now.toISOString().slice(0, 10)}.sqlite`);
  rmSync(path, { force: true });
  database.exec(`VACUUM INTO '${path.replaceAll("'", "''")}'`);
  const copies = readdirSync(directory).filter((name) => /^\d{4}-\d{2}-\d{2}\.sqlite$/.test(name)).sort();
  for (const name of copies.slice(0, Math.max(0, copies.length - keep))) rmSync(join(directory, name));
  return path;
}
