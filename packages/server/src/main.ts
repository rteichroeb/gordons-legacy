import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { backUp } from './backup.ts';
import { openDatabase } from './database.ts';
import { createHandler } from './server.ts';
import { forgetExpiredSessions } from './sessions.ts';

/**
 * Starts the server. Settings come from the environment:
 *
 * - `GL_DATA`: the folder of the database (`gordons-legacy.sqlite`) and its daily backups (`backups/`).
 * - `GL_SITE`: the built app, `packages/app/dist`.
 * - `PORT`: the port to listen on, 8080 by default.
 */
const data = resolve(process.env.GL_DATA ?? 'data');
const site = resolve(process.env.GL_SITE ?? 'packages/app/dist');
const port = Number(process.env.PORT ?? 8080);

mkdirSync(data, { recursive: true });
const database = openDatabase(join(data, 'gordons-legacy.sqlite'));

const DAY = 24 * 60 * 60 * 1000;
function dailyChores(): void {
  try {
    forgetExpiredSessions(database, new Date());
    console.log(`Backed up to ${backUp(database, join(data, 'backups'), new Date())}`);
  } catch (error) {
    console.error('Daily chores failed:', error);
  }
}
dailyChores();
setInterval(dailyChores, DAY).unref();

createServer(createHandler({ database, siteDirectory: site })).listen(port, () => {
  console.log(`Gordon's Legacy on port ${port}, app from ${site}, data in ${data}`);
});
