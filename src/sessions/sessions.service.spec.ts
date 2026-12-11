import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Session } from './entities/session.entity';
import { hashToken, SessionsService } from './sessions.service';

describe('SessionsService', () => {
  let service: SessionsService;
  let repository: jest.Mocked<Repository<Session>>;

  const future = () => new Date(Date.now() + 60_000);
  const buildSession = (overrides: Partial<Session> = {}): Session =>
    ({
      id: 'session-id',
      userId: 'user-id',
      refreshTokenHash: hashToken('current-token'),
      previousRefreshTokenHash: hashToken('previous-token'),
      rotatedAt: new Date(),
      revokedAt: null,
      expiresAt: future(),
      ...overrides,
    }) as Session;

  beforeEach(async () => {
    const deleteBuilder = {
      delete: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue(undefined),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionsService,
        {
          provide: getRepositoryToken(Session),
          useValue: {
            create: jest.fn((data) => data),
            save: jest.fn((data) => Promise.resolve({ id: 'new', ...data })),
            update: jest.fn().mockResolvedValue({ affected: 1 }),
            exists: jest.fn(),
            find: jest.fn(),
            findOneBy: jest.fn(),
            createQueryBuilder: jest.fn(() => deleteBuilder),
          },
        },
      ],
    }).compile();

    service = module.get(SessionsService);
    repository = module.get(getRepositoryToken(Session));
    jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
  });

  it('hashes tokens with SHA-256 (64 hex chars)', () => {
    expect(hashToken('abc')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken('abc')).not.toBe(hashToken('abd'));
  });

  it('creates a session that is unusable until a token is stored', async () => {
    const session = await service.create('user-id', {
      userAgent: 'x'.repeat(1000),
      ip: '1.2.3.4',
    });

    expect(session.expiresAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(session.userAgent).toHaveLength(512);
    expect(repository.createQueryBuilder).toHaveBeenCalled();
  });

  describe('verifyRefreshToken', () => {
    it('accepts the current refresh token', async () => {
      repository.findOneBy.mockResolvedValue(buildSession());

      await expect(
        service.verifyRefreshToken('session-id', 'user-id', 'current-token'),
      ).resolves.toMatchObject({ status: 'ok' });
    });

    it.each([
      ['missing', null],
      ['revoked', buildSession({ revokedAt: new Date() })],
      ['expired', buildSession({ expiresAt: new Date(Date.now() - 1000) })],
    ])('rejects a %s session', async (_label, session) => {
      repository.findOneBy.mockResolvedValue(session);

      await expect(
        service.verifyRefreshToken('session-id', 'user-id', 'current-token'),
      ).resolves.toEqual({ status: 'invalid' });
    });

    it('revokes every session of the user when an old token is replayed', async () => {
      repository.findOneBy.mockResolvedValue(buildSession());

      await expect(
        service.verifyRefreshToken('session-id', 'user-id', 'rotated-token'),
      ).resolves.toEqual({ status: 'reused' });
      expect(repository.update).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-id' }),
        { revokedAt: expect.any(Date) },
      );
    });
  });

  it('quietly refuses the token rotated a moment ago (two tabs refreshing)', async () => {
    repository.findOneBy.mockResolvedValue(buildSession());

    await expect(
      service.verifyRefreshToken('session-id', 'user-id', 'previous-token'),
    ).resolves.toEqual({ status: 'invalid' });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('treats the previous token as theft once the grace window is over', async () => {
    repository.findOneBy.mockResolvedValue(
      buildSession({ rotatedAt: new Date(Date.now() - 60_000) }),
    );

    await expect(
      service.verifyRefreshToken('session-id', 'user-id', 'previous-token'),
    ).resolves.toEqual({ status: 'reused' });
  });

  it('remembers the replaced hash on rotation', async () => {
    const expiresAt = future();
    await service.storeRefreshToken(
      { id: 'session-id', refreshTokenHash: 'old-hash' },
      'new-token',
      expiresAt,
    );

    expect(repository.update).toHaveBeenCalledWith(
      { id: 'session-id' },
      expect.objectContaining({
        refreshTokenHash: hashToken('new-token'),
        previousRefreshTokenHash: 'old-hash',
        rotatedAt: expect.any(Date),
        expiresAt,
      }),
    );
  });

  it('reports whether a revoke matched a session', async () => {
    repository.update.mockResolvedValueOnce({ affected: 0 } as never);

    await expect(service.revoke('other', 'user-id')).resolves.toBe(false);
  });
});
