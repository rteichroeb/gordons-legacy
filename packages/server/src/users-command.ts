import { join, resolve } from 'node:path';
import { createUser, findUser, listUsers, removeUser, setPassword } from './accounts.ts';
import { openDatabase } from './database.ts';

/**
 * Manages the accounts, on the server: there is no sign-up on the site.
 *
 *     node src/users-command.ts add <username>        asks for the password twice
 *     node src/users-command.ts password <username>   sets a new password, signs out every device
 *     node src/users-command.ts list
 *     node src/users-command.ts remove <username>     with everything the account saved
 *
 * In the container: `docker exec -it gordons-legacy node src/users-command.ts add ryland`. The database
 * is the server's (`GL_DATA`).
 */
/** Characters typed or piped in and not yet used by a prompt: piped input can bring several lines at once. */
let typedAhead = '';

const [command, name] = process.argv.slice(2);
const database = openDatabase(join(resolve(process.env.GL_DATA ?? 'data'), 'gordons-legacy.sqlite'));

try {
  if (command === 'list') {
    for (const user of listUsers(database)) console.log(user.username);
  } else if (command === 'add' && name) {
    const password = await newPassword();
    const user = await createUser(database, name, password, new Date());
    console.log(`Added ${user.username}.`);
  } else if (command === 'password' && name) {
    const user = findUser(database, name);
    if (!user) throw new Error(`No user ${name}.`);
    await setPassword(database, user.id, await newPassword());
    console.log(`Password set for ${user.username}; every device must sign in again.`);
  } else if (command === 'remove' && name) {
    const user = findUser(database, name);
    if (!user) throw new Error(`No user ${name}.`);
    if ((await prompt(`Remove ${user.username} and everything the account saved? Type the username to confirm: `, false)) !== user.username) {
      throw new Error('Not removed.');
    }
    removeUser(database, user.id);
    console.log(`Removed ${user.username}.`);
  } else {
    console.log('Usage: users-command.ts add <username> | password <username> | list | remove <username>');
    process.exitCode = 2;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

async function newPassword(): Promise<string> {
  const first = await prompt('Password (10 characters at least): ', true);
  if ((await prompt('Again: ', true)) !== first) throw new Error('The two passwords differ.');
  return first;
}

/** Reads a line from the terminal, or from piped input; `hidden` doesn't echo it. */
function prompt(question: string, hidden: boolean): Promise<string> {
  const input = process.stdin;
  process.stdout.write(question);
  return new Promise((resolvePrompt, reject) => {
    const raw = hidden && input.isTTY;
    if (raw) input.setRawMode(true);
    input.setEncoding('utf8');
    const finish = (value: string | Error) => {
      input.off('data', onData);
      input.off('end', onEnd);
      if (raw) input.setRawMode(false);
      input.pause();
      // A visible line was echoed by the terminal, its Enter included; a hidden one was not.
      if (raw) process.stdout.write('\n');
      if (value instanceof Error) reject(value);
      else resolvePrompt(value);
    };
    const take = (): boolean => {
      let line = '';
      for (let index = 0; index < typedAhead.length; index++) {
        const character = typedAhead[index]!;
        if (character === '\u0003') {
          finish(new Error('Cancelled.'));
          return true;
        }
        if (character === '\r' || character === '\n') {
          // A CR LF pair ends one line, not two.
          const next = character === '\r' && typedAhead[index + 1] === '\n' ? index + 2 : index + 1;
          typedAhead = typedAhead.slice(next);
          finish(line);
          return true;
        }
        if (character === '\u007f' || character === '\b') line = line.slice(0, -1);
        else line += character;
      }
      return false;
    };
    const onData = (chunk: string) => {
      typedAhead += chunk;
      take();
    };
    const onEnd = () => finish(new Error('No more input.'));
    if (take()) return;
    input.on('data', onData);
    input.on('end', onEnd);
    input.resume();
  });
}
