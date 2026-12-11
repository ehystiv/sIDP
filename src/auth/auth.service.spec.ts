import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { QueryFailedError } from 'typeorm';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { SessionsService } from '../sessions/sessions.service';
import { Session } from '../sessions/entities/session.entity';
import { User } from '../users/entities/user.entity';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { AuthDto } from './dto/auth.dto';
import {
  LoginAttemptsService,
  MAX_FAILED_LOGINS_PER_IP,
} from './login-attempts.service';
import { SigningKeysService } from './signing-keys.service';

jest.mock('argon2', () => ({
  hash: jest.fn(),
  verify: jest.fn(),
}));

const mockedArgon2 = argon2 as jest.Mocked<typeof argon2>;

describe('AuthService', () => {
  let service: AuthService;
  let usersService: jest.Mocked<UsersService>;
  let sessionsService: jest.Mocked<SessionsService>;
  let jwtService: jest.Mocked<JwtService>;

  const mockUser: User = {
    id: 'user-id',
    name: 'John Doe',
    username: 'johndoe',
    email: null,
    password: 'hashed-password',
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    roles: [],
  };
  const session = { id: 'session-id', refreshTokenHash: 'old' } as Session;
  const client = { userAgent: 'jest', ip: '127.0.0.1' };
  const refreshExp = 1_900_000_000;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        LoginAttemptsService,
        {
          provide: UsersService,
          useValue: {
            register: jest.fn(),
            findByUsername: jest.fn(),
            findOne: jest.fn(),
            findOneWithRoles: jest.fn(),
          },
        },
        {
          provide: SessionsService,
          useValue: {
            create: jest.fn(),
            storeRefreshToken: jest.fn(),
            verifyRefreshToken: jest.fn(),
            revoke: jest.fn(),
            revokeAllForUser: jest.fn(),
            listActive: jest.fn(),
          },
        },
        {
          provide: SigningKeysService,
          useValue: {
            privateKey: 'private-key',
            algorithm: 'ES256',
            kid: 'kid',
            issuer: 'sidp',
            audience: 'sidp',
          },
        },
        {
          provide: JwtService,
          useValue: { signAsync: jest.fn(), decode: jest.fn() },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'jwt.refresh_secret') return 'refresh-secret';
              if (key === 'jwt.accessTtl') return '15m';
              if (key === 'jwt.refreshTtl') return '7d';
              return undefined;
            }),
          },
        },
      ],
    }).compile();

    service = module.get(AuthService);
    usersService = module.get(UsersService);
    sessionsService = module.get(SessionsService);
    jwtService = module.get(JwtService);

    jwtService.signAsync.mockImplementation((payload, options) =>
      Promise.resolve(`token-${(options as { expiresIn: string }).expiresIn}`),
    );
    jwtService.decode.mockReturnValue({ exp: refreshExp });
    sessionsService.create.mockResolvedValue(session);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const expectTokensStored = () =>
    expect(sessionsService.storeRefreshToken).toHaveBeenCalledWith(
      session,
      'token-7d',
      new Date(refreshExp * 1000),
    );

  describe('signUp', () => {
    const dto: CreateUserDto = {
      name: 'John Doe',
      username: 'johndoe',
      password: 'password123',
    };

    it('registers the user without opening a session', async () => {
      usersService.register.mockResolvedValue(mockUser);

      await expect(service.signUp(dto)).resolves.toBeUndefined();

      expect(usersService.register).toHaveBeenCalledWith(dto);
      expect(sessionsService.create).not.toHaveBeenCalled();
    });

    it.each([
      ['a taken username', new BadRequestException('Username already exists')],
      ['a taken email', new BadRequestException('Email already exists')],
      [
        'a unique violation',
        new QueryFailedError('INSERT', [], { code: '23505' } as never),
      ],
    ])(
      'answers %s like a success, after the same hashing work',
      async (_case, error) => {
        usersService.register.mockRejectedValue(error);
        mockedArgon2.hash.mockResolvedValue('hash' as never);

        await expect(service.signUp(dto)).resolves.toBeUndefined();

        expect(mockedArgon2.hash).toHaveBeenCalledWith(dto.password);
        expect(sessionsService.create).not.toHaveBeenCalled();
      },
    );

    it('propagates unexpected errors', async () => {
      usersService.register.mockRejectedValue(new Error('db down'));

      await expect(service.signUp(dto)).rejects.toThrow('db down');
    });
  });

  describe('signIn', () => {
    const dto: AuthDto = { username: 'johndoe', password: 'password123' };

    it('throws UnauthorizedException when the user does not exist', async () => {
      usersService.findByUsername.mockRejectedValue(new Error('not found'));
      mockedArgon2.verify.mockResolvedValue(false as never);

      await expect(service.signIn(dto)).rejects.toThrow(UnauthorizedException);
      expect(mockedArgon2.verify).toHaveBeenCalled();
    });

    it('throws UnauthorizedException when the password does not match', async () => {
      usersService.findByUsername.mockResolvedValue(mockUser);
      mockedArgon2.verify.mockResolvedValue(false as never);

      await expect(service.signIn(dto)).rejects.toThrow(UnauthorizedException);
      expect(sessionsService.create).not.toHaveBeenCalled();
    });

    it('locks the attacking IP after too many failures, even with the right password', async () => {
      usersService.findByUsername.mockResolvedValue(mockUser);
      mockedArgon2.verify.mockResolvedValue(false as never);
      const attacker = { ip: '6.6.6.6' };
      for (let i = 0; i < MAX_FAILED_LOGINS_PER_IP; i++) {
        await expect(service.signIn(dto, attacker)).rejects.toThrow(
          UnauthorizedException,
        );
      }

      mockedArgon2.verify.mockResolvedValue(true as never);
      await expect(service.signIn(dto, attacker)).rejects.toMatchObject({
        status: 429,
      });
      expect(sessionsService.create).not.toHaveBeenCalled();

      // The owner, on another IP, is not locked out.
      await expect(service.signIn(dto, client)).resolves.toBeDefined();
    });

    it('puts the session id in both tokens', async () => {
      usersService.findByUsername.mockResolvedValue(mockUser);
      mockedArgon2.verify.mockResolvedValue(true as never);

      await service.signIn(dto, client);

      for (const [payload] of jwtService.signAsync.mock.calls) {
        expect(payload).toMatchObject({ sub: 'user-id', sid: 'session-id' });
      }
    });

    it('opens a new session when credentials are valid', async () => {
      usersService.findByUsername.mockResolvedValue(mockUser);
      mockedArgon2.verify.mockResolvedValue(true as never);

      const result = await service.signIn(dto, client);

      expect(result).toEqual({
        accessToken: 'token-15m',
        refreshToken: 'token-7d',
      });
      expect(sessionsService.create).toHaveBeenCalledWith('user-id', client);
      expectTokensStored();
    });
  });

  describe('logout', () => {
    it('revokes only the current session', async () => {
      await service.logout('user-id', 'session-id');

      expect(sessionsService.revoke).toHaveBeenCalledWith(
        'session-id',
        'user-id',
      );
      expect(sessionsService.revokeAllForUser).not.toHaveBeenCalled();
    });
  });

  describe('refreshTokens', () => {
    it.each(['invalid', 'reused'] as const)(
      'throws ForbiddenException when the token is %s',
      async (status) => {
        sessionsService.verifyRefreshToken.mockResolvedValue({ status });

        await expect(
          service.refreshTokens('user-id', 'session-id', 'refresh-token'),
        ).rejects.toThrow(ForbiddenException);
        expect(sessionsService.storeRefreshToken).not.toHaveBeenCalled();
      },
    );

    it('throws ForbiddenException when the user no longer exists', async () => {
      sessionsService.verifyRefreshToken.mockResolvedValue({
        status: 'ok',
        session,
      });
      usersService.findOne.mockRejectedValue(new Error('not found'));

      await expect(
        service.refreshTokens('user-id', 'session-id', 'refresh-token'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rotates the refresh token of the same session', async () => {
      sessionsService.verifyRefreshToken.mockResolvedValue({
        status: 'ok',
        session,
      });
      usersService.findOne.mockResolvedValue(mockUser);

      const result = await service.refreshTokens(
        'user-id',
        'session-id',
        'refresh-token',
      );

      expect(sessionsService.verifyRefreshToken).toHaveBeenCalledWith(
        'session-id',
        'user-id',
        'refresh-token',
      );
      expect(sessionsService.create).not.toHaveBeenCalled();
      expect(result).toEqual({
        accessToken: 'token-15m',
        refreshToken: 'token-7d',
      });
      expectTokensStored();
    });
  });

  describe('sessions', () => {
    it('revokes every other session', async () => {
      await service.revokeOtherSessions('user-id', 'session-id');

      expect(sessionsService.revokeAllForUser).toHaveBeenCalledWith(
        'user-id',
        'session-id',
      );
    });
  });
});
