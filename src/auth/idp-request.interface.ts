import { Request } from 'express';
import { JwtPayload } from './jwt-payload.type';

export interface UserJwtPayload extends JwtPayload {
  iat: number;
  exp: number;
  /** Only set by the refresh-token strategy. */
  refreshToken?: string;
}

// Extends Express' Request (not the global Fetch API `Request`, which the
// previous version extended by accident).
export interface IDPRequest extends Request {
  user: UserJwtPayload;
}
