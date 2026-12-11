import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Request } from 'express';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SignupEnabledGuard } from '../common/guards/signup-enabled.guard';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { AuthDto } from './dto/auth.dto';
import { IDPRequest } from './idp-request.interface';

describe('AuthController', () => {
  let controller: AuthController;
  let service: jest.Mocked<AuthService>;

  const httpReq = {
    get: () => 'jest',
    ip: '127.0.0.1',
  } as unknown as Request;
  const userReq = {
    user: { sub: 'user-id', username: 'johndoe', sid: 'session-id' },
  } as unknown as IDPRequest;

  const tokens = { accessToken: 'access-token', refreshToken: 'refresh-token' };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            signUp: jest.fn(),
            signIn: jest.fn(),
            refreshTokens: jest.fn(),
            logout: jest.fn(),
            listSessions: jest.fn(),
            revokeSession: jest.fn(),
            revokeOtherSessions: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(SignupEnabledGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthController>(AuthController);
    service = module.get(AuthService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('signup', () => {
    it('delegates to the service and returns tokens', async () => {
      const dto: CreateUserDto = {
        name: 'John Doe',
        username: 'johndoe',
        password: 'password123',
      };
      service.signUp.mockResolvedValue(tokens);

      const result = await controller.signup(dto, httpReq);

      expect(service.signUp).toHaveBeenCalledWith(dto, {
        userAgent: 'jest',
        ip: '127.0.0.1',
      });
      expect(result).toEqual(tokens);
    });
  });

  describe('signin', () => {
    it('delegates to the service and returns tokens', async () => {
      const dto: AuthDto = { username: 'johndoe', password: 'password123' };
      service.signIn.mockResolvedValue(tokens);

      const result = await controller.signin(dto, httpReq);

      expect(service.signIn).toHaveBeenCalledWith(dto, {
        userAgent: 'jest',
        ip: '127.0.0.1',
      });
      expect(result).toEqual(tokens);
    });
  });

  describe('refreshTokens', () => {
    it('extracts sub and refreshToken from the request and delegates to the service', async () => {
      service.refreshTokens.mockResolvedValue(tokens);
      const req = {
        user: {
          sub: 'user-id',
          username: 'johndoe',
          sid: 'session-id',
          refreshToken: 'raw-token',
        },
      } as unknown as IDPRequest;

      const result = await controller.refreshTokens(req);

      expect(service.refreshTokens).toHaveBeenCalledWith(
        'user-id',
        'session-id',
        'raw-token',
      );
      expect(result).toEqual(tokens);
    });
  });

  it('rejects a refresh request without a raw refresh token', () => {
    const req = {
      user: { sub: 'user-id', username: 'johndoe' },
    } as unknown as IDPRequest;

    expect(() => controller.refreshTokens(req)).toThrow(ForbiddenException);
    expect(service.refreshTokens).not.toHaveBeenCalled();
  });

  describe('logout', () => {
    it('signs out the current session', async () => {
      service.logout.mockResolvedValue(undefined);

      await controller.logout(userReq);

      expect(service.logout).toHaveBeenCalledWith('user-id', 'session-id');
    });
  });

  describe('sessions', () => {
    it('lists the sessions and flags the current one', async () => {
      service.listSessions.mockResolvedValue([
        { id: 'session-id' },
        { id: 'other-id' },
      ] as never);

      const result = await controller.sessions(userReq);

      expect(result.map((s) => [s.id, s.current])).toEqual([
        ['session-id', true],
        ['other-id', false],
      ]);
    });

    it('throws NotFoundException when revoking an unknown session', async () => {
      service.revokeSession.mockResolvedValue(false);

      await expect(
        controller.revokeSession('other-id', userReq),
      ).rejects.toThrow(NotFoundException);
    });

    it('revokes all other sessions', async () => {
      await controller.revokeOtherSessions(userReq);

      expect(service.revokeOtherSessions).toHaveBeenCalledWith(
        'user-id',
        'session-id',
      );
    });
  });
});
