import { ExecutionContext, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UsersService } from 'src/users/users.service';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  const reflector = { getAllAndOverride: jest.fn() };
  const usersService = { findOneWithRoles: jest.fn() };
  const guard = new RolesGuard(
    reflector as unknown as Reflector,
    usersService as unknown as UsersService,
  );
  const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({ user: { sub: 'user-id' } }),
    }),
  } as unknown as ExecutionContext;

  afterEach(() => jest.clearAllMocks());

  it('allows the request when no role is required', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(usersService.findOneWithRoles).not.toHaveBeenCalled();
  });

  it('allows a user holding one of the required roles', async () => {
    reflector.getAllAndOverride.mockReturnValue(['admin']);
    usersService.findOneWithRoles.mockResolvedValue({
      roles: [{ name: 'admin' }],
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('denies a user without the required role', async () => {
    reflector.getAllAndOverride.mockReturnValue(['admin']);
    usersService.findOneWithRoles.mockResolvedValue({ roles: [] });

    await expect(guard.canActivate(context)).resolves.toBe(false);
  });

  it('denies (instead of 404) when the token user no longer exists', async () => {
    reflector.getAllAndOverride.mockReturnValue(['admin']);
    usersService.findOneWithRoles.mockRejectedValue(new NotFoundException());

    await expect(guard.canActivate(context)).resolves.toBe(false);
  });
});
