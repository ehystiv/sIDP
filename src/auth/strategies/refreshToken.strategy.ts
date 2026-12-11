import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from '../jwt-payload.type';

const extractBearerToken = ExtractJwt.fromAuthHeaderAsBearerToken();

@Injectable()
export class RefreshTokenStrategy extends PassportStrategy(
  Strategy,
  'jwt-refresh',
) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: extractBearerToken,
      secretOrKey: config.getOrThrow<string>('jwt.refresh_secret'),
      passReqToCallback: true,
    });
  }

  validate(req: Request, payload: JwtPayload) {
    // Use the same extractor passport-jwt used to verify the token, so the
    // raw token always matches (the old string replace failed on a
    // lowercase "bearer" scheme).
    const refreshToken = extractBearerToken(req) ?? undefined;
    return { ...payload, refreshToken };
  }
}
