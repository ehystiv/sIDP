import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UsersService } from 'src/users/users.service';
import { IDPRequest } from 'src/auth/idp-request.interface';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) return true;

    const request = context.switchToHttp().getRequest<IDPRequest>();
    // A token can outlive its user (soft-deleted or purged): treat that as
    // "not allowed" (403), not as a 404 on an unrelated route.
    const user = await this.usersService
      .findOneWithRoles(request.user.sub)
      .catch(() => null);
    if (!user) return false;

    return requiredRoles.some((required) =>
      user.roles.some((role) => role.name === required),
    );
  }
}
