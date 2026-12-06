import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/**
 * Password hashes, with Node's scrypt. The stored form carries its own cost parameters,
 * `scrypt$N$r$p$salt$hash` (salt and hash in base64), so that the cost can be raised later and old
 * hashes still verify.
 *
 * The default cost is OWASP's recommendation for scrypt (N = 2^17, r = 8, p = 1: 128 MiB, a few hundred
 * milliseconds): slow enough to make guessing a stolen hash expensive, fast enough for a sign-in.
 */
export interface ScryptCost {
  N: number;
  r: number;
  p: number;
}

export const DEFAULT_COST: ScryptCost = { N: 2 ** 17, r: 8, p: 1 };
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;

/** The shortest password accepted. Length matters more than character classes (NIST SP 800-63B). */
export const MINIMUM_PASSWORD_LENGTH = 10;
/** The longest: scrypt takes any length, but a megabyte-long "password" is only a way to waste time. */
export const MAXIMUM_PASSWORD_LENGTH = 200;

function derive(password: string, salt: Buffer, cost: ScryptCost): Promise<Buffer> {
  // scrypt needs 128·N·r bytes; Node refuses above `maxmem` (32 MiB by default).
  const maxmem = 256 * cost.N * cost.r;
  return new Promise((resolve, reject) =>
    scrypt(password.normalize('NFC'), salt, KEY_LENGTH, { ...cost, maxmem }, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

export async function hashPassword(password: string, cost: ScryptCost = DEFAULT_COST): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, cost);
  return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64'), key.toString('base64')].join('$');
}

/** Whether `password` is the one hashed in `stored`; false for a hash it can't read. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = parts.slice(1, 4).map(Number) as [number, number, number];
  if (![N, r, p].every((value) => Number.isInteger(value) && value > 0)) return false;
  const expected = Buffer.from(parts[5]!, 'base64');
  const key = await derive(password, Buffer.from(parts[4]!, 'base64'), { N, r, p });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Why a new password is refused, or undefined when it is accepted. */
export function passwordProblem(password: string): 'tooShort' | 'tooLong' | undefined {
  const length = [...password].length;
  if (length < MINIMUM_PASSWORD_LENGTH) return 'tooShort';
  if (length > MAXIMUM_PASSWORD_LENGTH) return 'tooLong';
  return undefined;
}
