import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { UsersService } from 'src/users/users.service';
import { User } from 'src/users/entities/user.entity';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { QueryFailedError } from 'typeorm';
import { ClientInfo, SessionsService } from 'src/sessions/sessions.service';
import { Session } from 'src/sessions/entities/session.entity';
import { AuthDto } from './dto/auth.dto';
import { JwtPayload } from './jwt-payload.type';
import { LoginAttemptsService } from './login-attempts.service';
import { SigningKeysService } from './signing-keys.service';

type Tokens = {
  accessToken: string;
  refreshToken: string;
};

// Precomputed argon2 hash used to equalize verification timing when a
// username does not exist, mitigating user-enumeration via timing.
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$UOxxoqQdCj3LcZF15P50Ow$od95g9tMmoupiIg6xLoqPGfhRq8W0sNi5pQtvqcuTc4';

@Injectable()
export class AuthService {
  constructor(
    private userService: UsersService,
    private sessionsService: SessionsService,
    private jwtService: JwtService,
    private config: ConfigService,
    private loginAttempts: LoginAttemptsService,
    private keys: SigningKeysService,
  ) {}

  /**
   * Creates the account but returns nothing, and behaves the same when the
   * username or email is already taken: the response must not tell a
   * stranger which accounts exist. The new user then signs in.
   */
  async signUp(createUserDto: CreateUserDto): Promise<void> {
    try {
      await this.userService.register(createUserDto);
    } catch (error: unknown) {
      if (!isTakenError(error)) throw error;
      // A successful signup hashes the password: do the same work so the
      // response time does not reveal that the account exists.
      await argon2.hash(createUserDto.password);
    }
  }

  async signIn(data: AuthDto, client: ClientInfo = {}): Promise<Tokens> {
    this.loginAttempts.assertNotLocked(data.username, client.ip);

    const user = await this.userService
      .findByUsername(data.username)
      .catch(() => null);

    // Always run an argon2 verification to avoid leaking whether the username
    // exists via response timing. When the user is missing, verify against a
    // throwaway hash so the comparison cost is comparable.
    const passwordMatches = await argon2
      .verify(user?.password ?? DUMMY_PASSWORD_HASH, data.password)
      .catch(() => false);

    if (!user || !passwordMatches) {
      this.loginAttempts.recordFailure(data.username, client.ip);
      throw new UnauthorizedException('Invalid credentials');
    }

    this.loginAttempts.recordSuccess(data.username, client.ip);

    return this.startSession(user, client);
  }

  async me(userId: string): Promise<User> {
    return this.userService.findOneWithRoles(userId);
  }

  /** Signs out the current device only. */
  async logout(userId: string, sessionId: string): Promise<void> {
    await this.sessionsService.revoke(sessionId, userId);
  }

  async refreshTokens(
    userId: string,
    sessionId: string,
    refreshToken: string,
  ): Promise<Tokens> {
    const result = await this.sessionsService.verifyRefreshToken(
      sessionId,
      userId,
      refreshToken,
    );
    if (result.status !== 'ok') throw new ForbiddenException('Access Denied');

    // The user may have been soft-deleted since the session started.
    const user = await this.userService.findOne(userId).catch(() => null);
    if (!user) throw new ForbiddenException('Access Denied');

    return this.issueTokens(user, result.session);
  }

  listSessions(userId: string): Promise<Session[]> {
    return this.sessionsService.listActive(userId);
  }

  revokeSession(userId: string, sessionId: string): Promise<boolean> {
    return this.sessionsService.revoke(sessionId, userId);
  }

  /** Signs out every other device, keeping the current one. */
  async revokeOtherSessions(userId: string, currentSessionId: string) {
    await this.sessionsService.revokeAllForUser(userId, currentSessionId);
  }

  private async startSession(
    user: Pick<User, 'id' | 'username'>,
    client: ClientInfo,
  ): Promise<Tokens> {
    const session = await this.sessionsService.create(user.id, client);
    return this.issueTokens(user, session);
  }

  /** Signs a new token pair for the session and rotates its refresh token. */
  private async issueTokens(
    user: Pick<User, 'id' | 'username'>,
    session: Pick<Session, 'id' | 'refreshTokenHash'>,
  ): Promise<Tokens> {
    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      sid: session.id,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        privateKey: this.keys.privateKey,
        algorithm: this.keys.algorithm,
        keyid: this.keys.kid,
        issuer: this.keys.issuer,
        audience: this.keys.audience,
        expiresIn: this.config.get<string>(
          'jwt.accessTtl',
        ) as JwtSignOptions['expiresIn'],
      }),
      this.jwtService.signAsync(
        // Unique id so two refresh tokens issued in the same second differ.
        { ...payload, jti: randomUUID() },
        {
          secret: this.config.get<string>('jwt.refresh_secret'),
          expiresIn: this.config.get<string>(
            'jwt.refreshTtl',
          ) as JwtSignOptions['expiresIn'],
        },
      ),
    ]);

    const { exp } = this.jwtService.decode<{ exp: number }>(refreshToken);
    await this.sessionsService.storeRefreshToken(
      session,
      refreshToken,
      new Date(exp * 1000),
    );

    return { accessToken, refreshToken };
  }
}

/** Username or email already in use (checked first, or caught by the DB). */
function isTakenError(error: unknown): boolean {
  return (
    error instanceof BadRequestException ||
    (error instanceof QueryFailedError &&
      (error.driverError as { code?: string } | undefined)?.code === '23505')
  );
}
