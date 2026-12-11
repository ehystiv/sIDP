import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { SessionsService } from 'src/sessions/sessions.service';
import { JwtPayload } from '../jwt-payload.type';

@Injectable()
export class AccessTokenStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly sessionsService: SessionsService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow<string>('jwt.secret'),
    });
  }

  /**
   * Rejects the token as soon as its session is revoked (logout, password
   * change, account deletion), instead of waiting for it to expire. Tokens
   * issued before sessions existed carry no `sid` and are rejected too.
   */
  async validate(payload: JwtPayload) {
    if (
      !payload.sid ||
      !(await this.sessionsService.isActive(payload.sid, payload.sub))
    ) {
      throw new UnauthorizedException('Session expired or revoked');
    }
    return payload;
  }
}
