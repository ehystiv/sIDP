import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SignupEnabledGuard } from './signup-enabled.guard';

const guardWith = (enabled: boolean | undefined) =>
  new SignupEnabledGuard({
    get: () => enabled,
  } as unknown as ConfigService);

describe('SignupEnabledGuard', () => {
  it('allows signup when enabled', () => {
    expect(guardWith(true).canActivate()).toBe(true);
  });

  it.each([false, undefined])('rejects signup when set to %s', (value) => {
    expect(() => guardWith(value).canActivate()).toThrow(ForbiddenException);
  });
});
