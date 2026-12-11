import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

export const MAX_FAILED_LOGINS = 10;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
// Bounds memory if an attacker cycles through many usernames.
const MAX_TRACKED_USERNAMES = 10_000;

/**
 * Counts failed sign-ins per username, so a distributed attack (many IPs,
 * each under the per-IP rate limit) cannot brute-force one account.
 *
 * In memory, like the per-IP throttler: with several app instances each one
 * counts on its own. The trade-off is that an attacker can lock a username
 * for up to LOCKOUT_WINDOW_MS; the real owner can still sign in after that.
 */
@Injectable()
export class LoginAttemptsService {
  private readonly failures = new Map<string, number[]>();

  /** Clock, replaceable in tests. */
  now: () => number = Date.now;

  private key(username: string): string {
    return username.trim().toLowerCase();
  }

  private recent(key: string): number[] {
    const since = this.now() - LOCKOUT_WINDOW_MS;
    const times = (this.failures.get(key) ?? []).filter((t) => t > since);
    if (times.length > 0) this.failures.set(key, times);
    else this.failures.delete(key);
    return times;
  }

  /** Throws 429 when the username has too many recent failures. */
  assertNotLocked(username: string): void {
    if (this.recent(this.key(username)).length >= MAX_FAILED_LOGINS) {
      throw new HttpException(
        'Too many failed sign-in attempts, try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(username: string): void {
    const key = this.key(username);
    const times = this.recent(key);
    times.push(this.now());
    // Re-insert so the Map keeps keys ordered by last failure.
    this.failures.delete(key);
    this.failures.set(key, times);

    if (this.failures.size > MAX_TRACKED_USERNAMES) {
      const oldest = this.failures.keys().next().value;
      if (oldest !== undefined) this.failures.delete(oldest);
    }
  }

  reset(username: string): void {
    this.failures.delete(this.key(username));
  }
}
