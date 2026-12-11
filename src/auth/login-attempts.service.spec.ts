import { HttpException } from '@nestjs/common';
import {
  KNOWN_IP_TTL_MS,
  LOCKOUT_WINDOW_MS,
  LoginAttemptsService,
  MAX_FAILED_LOGINS_PER_IP,
  MAX_FAILED_LOGINS_PER_USERNAME,
} from './login-attempts.service';

describe('LoginAttemptsService', () => {
  let now: number;
  let service: LoginAttemptsService;

  beforeEach(() => {
    now = 1_000_000_000;
    service = new LoginAttemptsService();
    service.now = () => now;
  });

  const fail = (username: string, ip: string, times: number) => {
    for (let i = 0; i < times; i++) service.recordFailure(username, ip);
  };
  // A distributed attack: each IP stays under the per-IP limit.
  const failFromManyIps = (username: string, times: number) => {
    for (let i = 0; i < times; i++)
      service.recordFailure(username, `10.0.${i}`);
  };
  const locked = (username: string, ip: string) => {
    try {
      service.assertNotLocked(username, ip);
      return false;
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      return true;
    }
  };

  describe('per username and IP', () => {
    it('allows sign-in below the limit', () => {
      fail('alice', '1.1.1.1', MAX_FAILED_LOGINS_PER_IP - 1);
      expect(locked('alice', '1.1.1.1')).toBe(false);
    });

    it('locks the attacking IP at the limit, whatever the case', () => {
      fail('Alice', '1.1.1.1', MAX_FAILED_LOGINS_PER_IP);
      expect(locked('alice', '1.1.1.1')).toBe(true);
    });

    it('does not lock the owner out from another IP', () => {
      fail('alice', '6.6.6.6', MAX_FAILED_LOGINS_PER_IP);
      expect(locked('alice', '1.1.1.1')).toBe(false);
    });

    it('does not lock other usernames', () => {
      fail('alice', '1.1.1.1', MAX_FAILED_LOGINS_PER_IP);
      expect(locked('bob', '1.1.1.1')).toBe(false);
    });

    it('unlocks once the window has passed', () => {
      fail('alice', '1.1.1.1', MAX_FAILED_LOGINS_PER_IP);
      now += LOCKOUT_WINDOW_MS + 1;
      expect(locked('alice', '1.1.1.1')).toBe(false);
    });

    it('clears the IP count on success', () => {
      fail('alice', '1.1.1.1', MAX_FAILED_LOGINS_PER_IP);
      service.recordSuccess('alice', '1.1.1.1');
      expect(locked('alice', '1.1.1.1')).toBe(false);
    });
  });

  describe('across IPs (distributed attack)', () => {
    it('locks the username for new IPs at the limit', () => {
      failFromManyIps('alice', MAX_FAILED_LOGINS_PER_USERNAME);
      expect(locked('alice', '9.9.9.9')).toBe(true);
    });

    it('still lets the owner in from an IP that signed in before', () => {
      service.recordSuccess('alice', '1.1.1.1');
      failFromManyIps('alice', MAX_FAILED_LOGINS_PER_USERNAME);
      expect(locked('alice', '1.1.1.1')).toBe(false);
    });

    it('forgets a known IP after its time to live', () => {
      service.recordSuccess('alice', '1.1.1.1');
      now += KNOWN_IP_TTL_MS + 1;
      failFromManyIps('alice', MAX_FAILED_LOGINS_PER_USERNAME);
      expect(locked('alice', '1.1.1.1')).toBe(true);
    });

    it('keeps the username-wide count after a success', () => {
      failFromManyIps('alice', MAX_FAILED_LOGINS_PER_USERNAME);
      service.recordSuccess('alice', '1.1.1.1');
      expect(locked('alice', '9.9.9.9')).toBe(true);
    });
  });
});
