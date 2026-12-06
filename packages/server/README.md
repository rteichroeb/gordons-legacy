# @gordons-legacy/server

Fork (Ryland). Serves the built app behind its own sign-in, and keeps each account's records (loads,
powders, rifles, stock, settings) so that every device signed in to the account sees the same. The app
works offline on its own copy and syncs when it can reach the server (app: `src/sync/server-sync.ts`).

No dependencies: Node 24's HTTP server, scrypt and built-in SQLite. The sources are TypeScript, run as
they are by a Node build that strips types.

```sh
GL_DATA=data GL_SITE=packages/app/dist PORT=8080 node packages/server/src/main.ts
GL_DATA=data node packages/server/src/users-command.ts add ryland     # asks for the password
```

Accounts are made with the `users` command on the server; there is no sign-up on the site.

| File | Role |
|---|---|
| `src/main.ts` | Entry point: opens the database, starts the server, backs up daily. |
| `src/server.ts` | Routes: the sign-in page, the account and records API, the app's files for signed-in browsers. |
| `src/database.ts` | The SQLite schema: users, sessions, records. |
| `src/accounts.ts` | Users: made, checked, password changed, removed. |
| `src/passwords.ts` | scrypt hashes that carry their cost. |
| `src/sessions.ts` | Session tokens (only their SHA-256 stored), 180 days, renewed when used. |
| `src/login-throttle.ts` | Slows password guessing, per username and per address. |
| `src/login-page.ts` | The sign-in page, in the app's five languages. |
| `src/records.ts` | Each account's records, with revisions, so a stale write comes back as a conflict. |
| `src/static-files.ts` | The app's files, kept inside the site folder. |
| `src/backup.ts` | Daily copy of the database, the last 14 kept. |
| `src/users-command.ts` | `add`, `password`, `list`, `remove` accounts. |

Tests: `test/server.test.ts` (over HTTP) and the app's `test/server-sync.test.ts` (two devices syncing).
