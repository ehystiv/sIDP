import { UnauthorizedException } from '@nestjs/common';
import { SessionsService } from 'src/sessions/sessions.service';
import { AccessTokenStrategy } from './accessToken.strategy';
import { JwtPayload } from '../jwt-payload.type';
import { SigningKeysService } from '../signing-keys.service';

describe('AccessTokenStrategy', () => {
  const sessionsService = { isActive: jest.fn() };
  const strategy = new AccessTokenStrategy(
    {
      publicKeyPem: 'public-key',
      algorithm: 'ES256',
      issuer: 'sidp',
      audience: 'sidp',
    } as unknown as SigningKeysService,
    sessionsService as unknown as SessionsService,
  );
  const payload: JwtPayload = {
    sub: 'user-id',
    username: 'johndoe',
    sid: 'session-id',
  };

  afterEach(() => jest.clearAllMocks());

  it('returns the payload when the session is active', async () => {
    sessionsService.isActive.mockResolvedValue(true);

    await expect(strategy.validate(payload)).resolves.toEqual(payload);
    expect(sessionsService.isActive).toHaveBeenCalledWith(
      'session-id',
      'user-id',
    );
  });

  it('rejects a token whose session was revoked', async () => {
    sessionsService.isActive.mockResolvedValue(false);

    await expect(strategy.validate(payload)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects a token issued before sessions existed (no sid)', async () => {
    await expect(
      strategy.validate({ sub: 'user-id', username: 'johndoe' } as JwtPayload),
    ).rejects.toThrow(UnauthorizedException);
    expect(sessionsService.isActive).not.toHaveBeenCalled();
  });
});
