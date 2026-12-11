import { HttpException } from '@nestjs/common';
import {
  LOCKOUT_WINDOW_MS,
  LoginAttemptsService,
  MAX_FAILED_LOGINS,
} from './login-attempts.service';

describe('LoginAttemptsService', () => {
  let now: number;
  let service: LoginAttemptsService;

  beforeEach(() => {
    now = 1_000_000;
    service = new LoginAttemptsService();
    service.now = () => now;
  });

  const fail = (username: string, times: number) => {
    for (let i = 0; i < times; i++) service.recordFailure(username);
  };

  it('allows sign-in below the limit', () => {
    fail('alice', MAX_FAILED_LOGINS - 1);
    expect(() => service.assertNotLocked('alice')).not.toThrow();
  });

  it('locks the username at the limit, whatever the case', () => {
    fail('Alice', MAX_FAILED_LOGINS);
    expect(() => service.assertNotLocked('alice')).toThrow(HttpException);
  });

  it('does not lock other usernames', () => {
    fail('alice', MAX_FAILED_LOGINS);
    expect(() => service.assertNotLocked('bob')).not.toThrow();
  });

  it('unlocks once the window has passed', () => {
    fail('alice', MAX_FAILED_LOGINS);
    now += LOCKOUT_WINDOW_MS + 1;
    expect(() => service.assertNotLocked('alice')).not.toThrow();
  });

  it('clears the count on reset', () => {
    fail('alice', MAX_FAILED_LOGINS);
    service.reset('alice');
    expect(() => service.assertNotLocked('alice')).not.toThrow();
  });
});
