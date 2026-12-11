import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { SessionsService } from 'src/sessions/sessions.service';
import { JwtPayload } from '../jwt-payload.type';
import { SigningKeysService } from '../signing-keys.service';

@Injectable()
export class AccessTokenStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    keys: SigningKeysService,
    private readonly sessionsService: SessionsService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: keys.publicKeyPem,
      // Pin the algorithm: never accept HS* tokens signed with the public key.
      algorithms: [keys.algorithm],
      issuer: keys.issuer,
      audience: keys.audience,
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
