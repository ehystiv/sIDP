import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, timingSafeEqual } from 'crypto';
import { IsNull, MoreThan, Not, Repository } from 'typeorm';
import { Session } from './entities/session.entity';

// Two browser tabs may refresh with the same token at once: the slower one
// presents a token rotated a moment ago. Inside this window that is refused
// quietly instead of being treated as theft.
export const REUSE_GRACE_MS = 30_000;

// Revoked and expired sessions are kept this long (visible for audits).
const STALE_SESSION_RETENTION_DAYS = 30;

export interface ClientInfo {
  userAgent?: string | null;
  ip?: string | null;
}

export type RefreshResult =
  | { status: 'ok'; session: Session }
  | { status: 'invalid' }
  | { status: 'reused' };

/**
 * Refresh tokens are long random JWTs, so a fast SHA-256 is enough to store
 * them safely (unlike passwords, they cannot be brute-forced).
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
  ) {}

  /**
   * Creates a session. It stays unusable (expired) until its first refresh
   * token is stored with `storeRefreshToken`.
   */
  async create(userId: string, client: ClientInfo = {}): Promise<Session> {
    await this.purgeStale(userId);

    const now = new Date();
    const session = this.sessionRepository.create({
      userId,
      // Placeholder until the first refresh token is stored.
      refreshTokenHash: '',
      previousRefreshTokenHash: null,
      rotatedAt: null,
      userAgent: client.userAgent?.slice(0, 512) ?? null,
      ip: client.ip?.slice(0, 64) ?? null,
      lastUsedAt: now,
      expiresAt: now,
      revokedAt: null,
    });
    return this.sessionRepository.save(session);
  }

  async storeRefreshToken(
    session: Pick<Session, 'id' | 'refreshTokenHash'>,
    refreshToken: string,
    expiresAt: Date,
  ): Promise<void> {
    const now = new Date();
    await this.sessionRepository.update(
      { id: session.id },
      {
        refreshTokenHash: hashToken(refreshToken),
        previousRefreshTokenHash: session.refreshTokenHash || null,
        rotatedAt: session.refreshTokenHash ? now : null,
        lastUsedAt: now,
        expiresAt,
      },
    );
  }

  /** True when the session exists, belongs to the user and is still usable. */
  isActive(sessionId: string, userId: string): Promise<boolean> {
    return this.sessionRepository.exists({
      where: {
        id: sessionId,
        userId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
    });
  }

  /**
   * Checks a presented refresh token against its session. A valid JWT whose
   * hash does not match is an old, already rotated token: someone replayed
   * it, so every session of that user is revoked (refresh token reuse
   * detection).
   */
  async verifyRefreshToken(
    sessionId: string,
    userId: string,
    refreshToken: string,
  ): Promise<RefreshResult> {
    const session = await this.sessionRepository.findOneBy({
      id: sessionId,
      userId,
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      return { status: 'invalid' };
    }

    const presented = hashToken(refreshToken);

    if (!safeEqual(session.refreshTokenHash, presented)) {
      const justRotated =
        session.previousRefreshTokenHash !== null &&
        safeEqual(session.previousRefreshTokenHash, presented) &&
        session.rotatedAt !== null &&
        Date.now() - session.rotatedAt.getTime() < REUSE_GRACE_MS;
      if (justRotated) return { status: 'invalid' };

      this.logger.warn(
        `Refresh token reuse detected for user ${userId}, session ${sessionId}: revoking all sessions`,
      );
      await this.revokeAllForUser(userId);
      return { status: 'reused' };
    }

    return { status: 'ok', session };
  }

  listActive(userId: string): Promise<Session[]> {
    return this.sessionRepository.find({
      where: {
        userId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      order: { lastUsedAt: 'DESC' },
    });
  }

  /** Revokes one session of the user. Returns false if there was none. */
  async revoke(sessionId: string, userId: string): Promise<boolean> {
    const result = await this.sessionRepository.update(
      { id: sessionId, userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    return !!result.affected;
  }

  /**
   * Deletes the user's sessions that expired or were revoked more than
   * STALE_SESSION_RETENTION_DAYS ago, so the table does not grow forever.
   */
  private async purgeStale(userId: string): Promise<void> {
    const cutoff = new Date(
      Date.now() - STALE_SESSION_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    );
    await this.sessionRepository
      .createQueryBuilder()
      .delete()
      .where('"userId" = :userId', { userId })
      .andWhere('("expiresAt" < :cutoff OR "revokedAt" < :cutoff)', { cutoff })
      .execute();
  }

  /** Revokes every session of the user, optionally keeping one. */
  async revokeAllForUser(userId: string, exceptSessionId?: string) {
    await this.sessionRepository.update(
      exceptSessionId
        ? { userId, revokedAt: IsNull(), id: Not(exceptSessionId) }
        : { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }
}
