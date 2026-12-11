import { CanActivate, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Blocks public self-registration unless SIGNUP_ENABLED=true. */
@Injectable()
export class SignupEnabledGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(): boolean {
    if (!this.config.get<boolean>('app.signupEnabled')) {
      throw new ForbiddenException('Signup is disabled');
    }
    return true;
  }
}
