import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import { extractRefreshToken } from '../refresh-cookie';
import { Request } from 'express';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from '../jwt-payload.type';

@Injectable()
export class RefreshTokenStrategy extends PassportStrategy(
  Strategy,
  'jwt-refresh',
) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: extractRefreshToken,
      secretOrKey: config.getOrThrow<string>('jwt.refresh_secret'),
      passReqToCallback: true,
    });
  }

  validate(req: Request, payload: JwtPayload) {
    // Use the same extractor passport-jwt used to verify the token (cookie
    // first, then the Authorization header), so the raw token always matches.
    const refreshToken = extractRefreshToken(req) ?? undefined;
    return { ...payload, refreshToken };
  }
}
