/**
 * Slows down password guessing: after too many failed sign-ins for one username, or from one address,
 * within a window, further attempts are refused until the oldest failure leaves the window. Kept in
 * memory: a restart forgets it, which is harmless, since each guess still costs a scrypt hash.
 */
export const MAXIMUM_FAILURES = 10;
export const WINDOW_MS = 15 * 60 * 1000;

export class LoginThrottle {
  private readonly failures = new Map<string, number[]>();

  /** Milliseconds to wait before another attempt with any of these keys, 0 when one may be made now. */
  waitFor(keys: readonly string[], now: number): number {
    let wait = 0;
    for (const key of keys) {
      const times = this.recent(key, now);
      if (times.length >= MAXIMUM_FAILURES) wait = Math.max(wait, times[times.length - MAXIMUM_FAILURES]! + WINDOW_MS - now);
    }
    return wait;
  }

  fail(keys: readonly string[], now: number): void {
    for (const key of keys) this.failures.set(key, [...this.recent(key, now), now]);
  }

  succeed(keys: readonly string[]): void {
    for (const key of keys) this.failures.delete(key);
  }

  private recent(key: string, now: number): number[] {
    const times = (this.failures.get(key) ?? []).filter((time) => time > now - WINDOW_MS);
    if (times.length === 0) this.failures.delete(key);
    else this.failures.set(key, times);
    return times;
  }
}
