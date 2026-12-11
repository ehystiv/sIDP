import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RolesService } from './roles.service';
import { Role } from './entities/role.entity';
import { User } from 'src/users/entities/user.entity';
import { CreateRoleDto } from './dto/create-role.dto';

describe('RolesService', () => {
  let service: RolesService;
  let roleRepository: jest.Mocked<Repository<Role>>;
  let userRepository: jest.Mocked<Repository<User>>;

  const mockRole: Role = {
    id: 'role-id',
    name: 'editor',
    description: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const adminRole: Role = { ...mockRole, id: 'admin-role-id', name: 'admin' };

  const mockUser: User = {
    id: 'user-id',
    name: 'John Doe',
    username: 'johndoe',
    email: null,
    password: 'hashed-password',
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    roles: [],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        {
          provide: getRepositoryToken(Role),
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
            findAndCount: jest.fn(),
            findOneBy: jest.fn(),
            delete: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(User),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
            count: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<RolesService>(RolesService);
    roleRepository = module.get(getRepositoryToken(Role));
    userRepository = module.get(getRepositoryToken(User));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('creates and saves a new role', async () => {
      const dto: CreateRoleDto = { name: 'editor' };
      roleRepository.create.mockReturnValue(mockRole);
      roleRepository.save.mockResolvedValue(mockRole);

      const result = await service.create(dto);

      expect(roleRepository.create).toHaveBeenCalledWith(dto);
      expect(roleRepository.save).toHaveBeenCalledWith(mockRole);
      expect(result).toEqual(mockRole);
    });
  });

  describe('findAll', () => {
    it('returns a paginated result ordered by name', async () => {
      roleRepository.findAndCount.mockResolvedValue([[mockRole], 1]);

      const result = await service.findAll({ page: 2, limit: 10 });

      expect(roleRepository.findAndCount).toHaveBeenCalledWith({
        skip: 10,
        take: 10,
        order: { name: 'ASC' },
      });
      expect(result).toEqual({
        data: [mockRole],
        total: 1,
        page: 2,
        limit: 10,
      });
    });
  });

  describe('findOne', () => {
    it('returns the role when found', async () => {
      roleRepository.findOneBy.mockResolvedValue(mockRole);

      const result = await service.findOne('role-id');

      expect(roleRepository.findOneBy).toHaveBeenCalledWith({
        id: 'role-id',
      });
      expect(result).toEqual(mockRole);
    });

    it('throws NotFoundException when the role does not exist', async () => {
      roleRepository.findOneBy.mockResolvedValue(null);

      await expect(service.findOne('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('merges the dto into the role and saves it', async () => {
      roleRepository.findOneBy.mockResolvedValue(mockRole);
      roleRepository.save.mockResolvedValue({
        ...mockRole,
        description: 'Updated',
      });

      const result = await service.update('role-id', {
        description: 'Updated',
      });

      expect(roleRepository.save).toHaveBeenCalledWith({
        ...mockRole,
        description: 'Updated',
      });
      expect(result.description).toBe('Updated');
    });

    it('throws NotFoundException when the role does not exist', async () => {
      roleRepository.findOneBy.mockResolvedValue(null);

      await expect(
        service.update('missing-id', { description: 'Updated' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('refuses to rename the admin role', async () => {
      roleRepository.findOneBy.mockResolvedValue({ ...adminRole });

      await expect(
        service.update('admin-role-id', { name: 'root' }),
      ).rejects.toThrow(BadRequestException);
      expect(roleRepository.save).not.toHaveBeenCalled();
    });

    it("allows changing the admin role's description", async () => {
      roleRepository.findOneBy.mockResolvedValue({ ...adminRole });
      roleRepository.save.mockImplementation((role) =>
        Promise.resolve(role as Role),
      );

      await service.update('admin-role-id', {
        name: 'admin',
        description: 'Admins',
      });

      expect(roleRepository.save).toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('refuses to delete the admin role', async () => {
      roleRepository.findOneBy.mockResolvedValue(adminRole);

      await expect(service.remove('admin-role-id')).rejects.toThrow(
        BadRequestException,
      );
      expect(roleRepository.delete).not.toHaveBeenCalled();
    });

    it('deletes the role when found', async () => {
      roleRepository.findOneBy.mockResolvedValue(mockRole);
      roleRepository.delete.mockResolvedValue({ affected: 1, raw: [] });

      const result = await service.remove('role-id');

      expect(roleRepository.delete).toHaveBeenCalledWith({ id: 'role-id' });
      expect(result).toBe(true);
    });

    it('throws NotFoundException when the role does not exist', async () => {
      roleRepository.findOneBy.mockResolvedValue(null);

      await expect(service.remove('missing-id')).rejects.toThrow(
        NotFoundException,
      );
      expect(roleRepository.delete).not.toHaveBeenCalled();
    });
  });

  describe('assignToUser', () => {
    it('adds the role to the user when not already assigned', async () => {
      const user = { ...mockUser, roles: [] };
      userRepository.findOne.mockResolvedValue(user);
      roleRepository.findOneBy.mockResolvedValue(mockRole);
      userRepository.save.mockResolvedValue({
        ...user,
        roles: [mockRole],
      });

      const result = await service.assignToUser('user-id', 'role-id');

      expect(userRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'user-id' },
        relations: { roles: true },
      });
      expect(userRepository.save).toHaveBeenCalledWith({
        ...user,
        roles: [mockRole],
      });
      expect(result.roles).toEqual([mockRole]);
    });

    it('does not duplicate the role when already assigned', async () => {
      const user = { ...mockUser, roles: [mockRole] };
      userRepository.findOne.mockResolvedValue(user);
      roleRepository.findOneBy.mockResolvedValue(mockRole);

      await service.assignToUser('user-id', 'role-id');

      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the user does not exist', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.assignToUser('missing-id', 'role-id'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when the role does not exist', async () => {
      userRepository.findOne.mockResolvedValue({ ...mockUser, roles: [] });
      roleRepository.findOneBy.mockResolvedValue(null);

      await expect(
        service.assignToUser('user-id', 'missing-role-id'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeFromUser', () => {
    it('removes the role from the user', async () => {
      const user = { ...mockUser, roles: [mockRole] };
      userRepository.findOne.mockResolvedValue(user);
      userRepository.save.mockResolvedValue({ ...user, roles: [] });

      const result = await service.removeFromUser('user-id', 'role-id');

      expect(userRepository.save).toHaveBeenCalledWith({
        ...user,
        roles: [],
      });
      expect(result.roles).toEqual([]);
    });

    it('refuses to remove the admin role from the last admin', async () => {
      userRepository.findOne.mockResolvedValue({
        ...mockUser,
        roles: [adminRole],
      });
      userRepository.count.mockResolvedValue(1);

      await expect(
        service.removeFromUser('user-id', 'admin-role-id'),
      ).rejects.toThrow(BadRequestException);
      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it('removes the admin role when another admin remains', async () => {
      const user = { ...mockUser, roles: [adminRole] };
      userRepository.findOne.mockResolvedValue(user);
      userRepository.count.mockResolvedValue(2);
      userRepository.save.mockResolvedValue({ ...user, roles: [] });

      await service.removeFromUser('user-id', 'admin-role-id');

      expect(userRepository.save).toHaveBeenCalledWith({
        ...user,
        roles: [],
      });
    });

    it('throws NotFoundException when the user does not exist', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.removeFromUser('missing-id', 'role-id'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
