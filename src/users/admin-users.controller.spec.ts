import { Test, TestingModule } from '@nestjs/testing';
import { AdminUsersController } from './admin-users.controller';
import { UsersService } from './users.service';
import { RolesGuard } from 'src/common/guards/roles.guard';

describe('AdminUsersController', () => {
  let controller: AdminUsersController;
  let service: jest.Mocked<UsersService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminUsersController],
      providers: [
        {
          provide: UsersService,
          useValue: {
            register: jest.fn(),
            update: jest.fn(),
            resetPassword: jest.fn(),
            restore: jest.fn(),
            remove: jest.fn(),
            removePermanently: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get(AdminUsersController);
    service = module.get(UsersService);
  });

  afterEach(() => jest.clearAllMocks());

  it('creates users through register (uniqueness checks + hashing)', async () => {
    const dto = { name: 'Jane', username: 'jane', password: 'Str0ng!Pass' };
    service.register.mockResolvedValue({ id: 'id' } as never);

    await controller.create(dto);

    expect(service.register).toHaveBeenCalledWith(dto);
  });

  it('updates any user', async () => {
    service.update.mockResolvedValue({} as never);

    await controller.update('user-id', { name: 'New' });

    expect(service.update).toHaveBeenCalledWith('user-id', { name: 'New' });
  });

  it('resets the password', async () => {
    service.resetPassword.mockResolvedValue(true);

    await controller.resetPassword('user-id', { newPassword: 'N3w!Strong' });

    expect(service.resetPassword).toHaveBeenCalledWith('user-id', 'N3w!Strong');
  });

  it.each([
    ['restore', 'restore'],
    ['remove', 'remove'],
    ['removePermanently', 'removePermanently'],
  ] as const)('%s delegates to the service', async (method, serviceMethod) => {
    service[serviceMethod].mockResolvedValue(true);

    await controller[method]('user-id');

    expect(service[serviceMethod]).toHaveBeenCalledWith('user-id');
  });
});
