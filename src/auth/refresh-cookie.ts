import { CookieOptions, Request } from 'express';
import { ExtractJwt, JwtFromRequestFunction } from 'passport-jwt';

/**
 * The refresh token travels in an httpOnly cookie, so page scripts (and an
 * XSS payload) cannot read it. The cookie is only sent to the auth routes
 * that need it, and never on cross-site requests (SameSite=Strict), which
 * also protects the cookie-based refresh from CSRF.
 */
export const REFRESH_COOKIE = 'sidp_refresh';
export const REFRESH_COOKIE_PATH = '/api/auth';

export function refreshCookieOptions(
  secure: boolean,
  expires?: Date,
): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
    ...(expires ? { expires } : {}),
  };
}

const fromCookie: JwtFromRequestFunction = (req: Request) => {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[
    REFRESH_COOKIE
  ];
  return typeof value === 'string' && value ? value : null;
};

/**
 * Browsers send the refresh token in the cookie; API clients may still send
 * it as `Authorization: Bearer <refresh token>`.
 */
export const extractRefreshToken: JwtFromRequestFunction =
  ExtractJwt.fromExtractors([
    fromCookie,
    ExtractJwt.fromAuthHeaderAsBearerToken(),
  ]);
