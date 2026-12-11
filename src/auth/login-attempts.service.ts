import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

/** Failures allowed for one username from one IP. */
export const MAX_FAILED_LOGINS_PER_IP = 10;
/** Failures allowed for one username across all IPs (distributed attack). */
export const MAX_FAILED_LOGINS_PER_USERNAME = 100;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
/** How long an IP stays "known" for a username after a successful sign-in. */
export const KNOWN_IP_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_KNOWN_IPS_PER_USERNAME = 10;
// Bounds memory if an attacker cycles through many usernames or IPs.
const MAX_TRACKED_KEYS = 10_000;

/**
 * Limits password guessing per username without handing attackers an easy
 * way to lock the real owner out:
 *
 * - 10 failures for a username from one IP lock that IP only, so an attacker
 *   on another network cannot lock the owner out.
 * - 100 failures for a username across all IPs (a distributed attack) lock
 *   it for new IPs, but not for IPs where the owner signed in successfully
 *   in the last 30 days.
 *
 * In memory, like the per-IP throttler: each app instance counts on its own,
 * and a restart forgets known IPs.
 */
@Injectable()
export class LoginAttemptsService {
  private readonly failuresByUsernameAndIp = new Map<string, number[]>();
  private readonly failuresByUsername = new Map<string, number[]>();
  private readonly knownIps = new Map<string, Map<string, number>>();

  /** Clock, replaceable in tests. */
  now: () => number = Date.now;

  private user(username: string): string {
    return username.trim().toLowerCase();
  }

  private pair(username: string, ip: string | null | undefined): string {
    return `${this.user(username)}\n${ip ?? 'unknown'}`;
  }

  private recent(map: Map<string, number[]>, key: string): number[] {
    const since = this.now() - LOCKOUT_WINDOW_MS;
    const times = (map.get(key) ?? []).filter((t) => t > since);
    if (times.length > 0) map.set(key, times);
    else map.delete(key);
    return times;
  }

  private push(map: Map<string, number[]>, key: string): void {
    const times = this.recent(map, key);
    times.push(this.now());
    // Re-insert so the Map keeps keys ordered by last failure.
    map.delete(key);
    map.set(key, times);
    evictOldest(map);
  }

  private isKnownIp(username: string, ip: string | null | undefined): boolean {
    if (!ip) return false;
    const seenAt = this.knownIps.get(this.user(username))?.get(ip);
    return seenAt !== undefined && seenAt > this.now() - KNOWN_IP_TTL_MS;
  }

  /** Throws 429 when this username may not be tried from this IP right now. */
  assertNotLocked(username: string, ip?: string | null): void {
    const fromThisIp = this.recent(
      this.failuresByUsernameAndIp,
      this.pair(username, ip),
    ).length;
    const fromAnywhere = this.recent(
      this.failuresByUsername,
      this.user(username),
    ).length;

    if (
      fromThisIp >= MAX_FAILED_LOGINS_PER_IP ||
      (fromAnywhere >= MAX_FAILED_LOGINS_PER_USERNAME &&
        !this.isKnownIp(username, ip))
    ) {
      throw new HttpException(
        'Too many failed sign-in attempts, try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(username: string, ip?: string | null): void {
    this.push(this.failuresByUsernameAndIp, this.pair(username, ip));
    this.push(this.failuresByUsername, this.user(username));
  }

  /**
   * Clears this IP's failures and remembers it as one the owner uses. The
   * username-wide count is kept: an ongoing distributed attack must still be
   * slowed down for every other IP.
   */
  recordSuccess(username: string, ip?: string | null): void {
    this.failuresByUsernameAndIp.delete(this.pair(username, ip));
    if (!ip) return;

    const key = this.user(username);
    const ips = this.knownIps.get(key) ?? new Map<string, number>();
    ips.delete(ip);
    ips.set(ip, this.now());
    evictOldest(ips, MAX_KNOWN_IPS_PER_USERNAME);
    this.knownIps.delete(key);
    this.knownIps.set(key, ips);
    evictOldest(this.knownIps);
  }
}

function evictOldest<K, V>(map: Map<K, V>, max = MAX_TRACKED_KEYS): void {
  while (map.size > max) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) return;
    map.delete(oldest);
  }
}
