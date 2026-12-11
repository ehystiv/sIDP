import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as argon2 from 'argon2';
import { UsersService } from './users.service';
import { SessionsService } from '../sessions/sessions.service';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';

jest.mock('argon2', () => ({
  hash: jest.fn(),
  verify: jest.fn(),
}));

const mockedArgon2 = argon2 as jest.Mocked<typeof argon2>;

describe('UsersService', () => {
  let service: UsersService;
  let repository: jest.Mocked<Repository<User>>;
  let sessionsService: jest.Mocked<SessionsService>;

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
        UsersService,
        {
          provide: getRepositoryToken(User),
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
            find: jest.fn(),
            findAndCount: jest.fn(),
            findOne: jest.fn(),
            findOneBy: jest.fn(),
            exists: jest.fn(),
            count: jest.fn(),
            update: jest.fn(),
            softDelete: jest.fn(),
            restore: jest.fn(),
            delete: jest.fn(),
          },
        },
        {
          provide: SessionsService,
          useValue: { revokeAllForUser: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    sessionsService = module.get(SessionsService);
    repository = module.get(getRepositoryToken(User));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('creates and saves a new user', async () => {
      const dto: CreateUserDto = {
        name: 'John Doe',
        username: 'johndoe',
        password: 'password123',
      };
      repository.create.mockReturnValue(mockUser);
      repository.save.mockResolvedValue(mockUser);

      const result = await service.create(dto);

      expect(repository.create).toHaveBeenCalledWith(dto);
      expect(repository.save).toHaveBeenCalledWith(mockUser);
      expect(result).toEqual(mockUser);
    });
  });

  describe('findAll', () => {
    it('returns a paginated, non-deleted result by default', async () => {
      repository.findAndCount.mockResolvedValue([[mockUser], 1]);

      const result = await service.findAll({ page: 1, limit: 20 });

      expect(repository.findAndCount).toHaveBeenCalledWith({
        withDeleted: false,
        relations: { roles: true },
        skip: 0,
        take: 20,
        order: { createdAt: 'DESC' },
      });
      expect(result).toEqual({
        data: [mockUser],
        total: 1,
        page: 1,
        limit: 20,
      });
    });

    it('includes soft-deleted users when trashed is true and paginates', async () => {
      repository.findAndCount.mockResolvedValue([[mockUser], 1]);

      await service.findAll({ page: 2, limit: 10 }, true);

      expect(repository.findAndCount).toHaveBeenCalledWith({
        withDeleted: true,
        relations: { roles: true },
        skip: 10,
        take: 10,
        order: { createdAt: 'DESC' },
      });
    });
  });

  describe('findOne', () => {
    it('returns the user when found', async () => {
      repository.findOneBy.mockResolvedValue(mockUser);

      const result = await service.findOne('user-id');

      expect(repository.findOneBy).toHaveBeenCalledWith({ id: 'user-id' });
      expect(result).toEqual(mockUser);
    });

    it('throws NotFoundException when the user does not exist', async () => {
      repository.findOneBy.mockResolvedValue(null);

      await expect(service.findOne('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findByUsername', () => {
    it('returns the user when found', async () => {
      repository.findOne.mockResolvedValue(mockUser);

      const result = await service.findByUsername('johndoe');

      expect(repository.findOne).toHaveBeenCalledWith({
        where: { username: 'johndoe' },
        withDeleted: false,
      });
      expect(result).toEqual(mockUser);
    });

    it('can include soft-deleted users', async () => {
      repository.findOne.mockResolvedValue(mockUser);

      await service.findByUsername('johndoe', { withDeleted: true });

      expect(repository.findOne).toHaveBeenCalledWith({
        where: { username: 'johndoe' },
        withDeleted: true,
      });
    });

    it('throws NotFoundException when the user does not exist', async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(service.findByUsername('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('existsUsername', () => {
    it('counts soft-deleted users as taken', async () => {
      repository.exists.mockResolvedValue(true);

      const result = await service.existsUsername('johndoe');

      expect(repository.exists).toHaveBeenCalledWith({
        where: { username: 'johndoe' },
        withDeleted: true,
      });
      expect(result).toBe(true);
    });
  });

  describe('register', () => {
    const dto: CreateUserDto = {
      name: 'John Doe',
      username: 'johndoe',
      password: 'Str0ng!Pass',
    };

    it('throws BadRequestException when the username is taken', async () => {
      repository.exists.mockResolvedValueOnce(true);

      await expect(service.register(dto)).rejects.toThrow(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when the email is taken', async () => {
      repository.exists
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      await expect(
        service.register({ ...dto, email: 'john@example.com' }),
      ).rejects.toThrow(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('hashes the password before saving', async () => {
      repository.exists.mockResolvedValue(false);
      mockedArgon2.hash.mockResolvedValue('hashed-password' as never);
      repository.create.mockReturnValue(mockUser);
      repository.save.mockResolvedValue(mockUser);

      const result = await service.register(dto);

      expect(repository.create).toHaveBeenCalledWith({
        ...dto,
        password: 'hashed-password',
      });
      expect(result).toBe(mockUser);
    });
  });

  describe('update', () => {
    it('saves the changes and returns the user entity', async () => {
      repository.findOneBy.mockResolvedValue({ ...mockUser });
      repository.save.mockImplementation((user) =>
        Promise.resolve(user as User),
      );

      const result = await service.update('user-id', { name: 'New Name' });

      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user-id', name: 'New Name' }),
      );
      expect(result.name).toBe('New Name');
    });

    it('throws NotFoundException when the user does not exist', async () => {
      repository.findOneBy.mockResolvedValue(null);

      await expect(
        service.update('missing-id', { name: 'New Name' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when the email belongs to another user', async () => {
      repository.findOneBy.mockResolvedValue({ ...mockUser });
      repository.exists.mockResolvedValue(true);

      await expect(
        service.update('user-id', { email: 'taken@example.com' }),
      ).rejects.toThrow(BadRequestException);
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  describe('changePassword', () => {
    const dto = {
      currentPassword: 'Curr3nt!Pass',
      newPassword: 'N3w!Strong',
    };

    it('rejects when the current password is incorrect', async () => {
      repository.findOneBy.mockResolvedValue(mockUser);
      mockedArgon2.verify.mockResolvedValue(false as never);

      await expect(service.changePassword('user-id', dto)).rejects.toThrow(
        BadRequestException,
      );
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('hashes the new password and signs out every device', async () => {
      repository.findOneBy.mockResolvedValue(mockUser);
      mockedArgon2.verify.mockResolvedValue(true as never);
      mockedArgon2.hash.mockResolvedValue('new-hashed-password' as never);
      repository.update.mockResolvedValue({
        affected: 1,
        raw: [],
        generatedMaps: [],
      });

      await service.changePassword('user-id', dto);

      expect(mockedArgon2.hash).toHaveBeenCalledWith(dto.newPassword);
      expect(repository.update).toHaveBeenCalledWith(
        { id: 'user-id' },
        { password: 'new-hashed-password' },
      );
      expect(sessionsService.revokeAllForUser).toHaveBeenCalledWith('user-id');
    });
  });

  describe('remove', () => {
    it('soft-deletes the user when found', async () => {
      repository.softDelete.mockResolvedValue({
        affected: 1,
        raw: [],
        generatedMaps: [],
      });

      const result = await service.remove('user-id');

      expect(repository.softDelete).toHaveBeenCalledWith({
        id: 'user-id',
      });
      expect(sessionsService.revokeAllForUser).toHaveBeenCalledWith('user-id');
      expect(result).toBe(true);
    });

    it('throws NotFoundException when no rows are affected', async () => {
      repository.softDelete.mockResolvedValue({
        affected: 0,
        raw: [],
        generatedMaps: [],
      });

      await expect(service.remove('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe.each(['remove', 'removePermanently'] as const)(
    '%s on the last admin',
    (method) => {
      it('refuses to delete the only active admin', async () => {
        repository.exists.mockResolvedValue(true);
        repository.count.mockResolvedValue(1);

        await expect(service[method]('user-id')).rejects.toThrow(
          BadRequestException,
        );
        expect(repository.softDelete).not.toHaveBeenCalled();
        expect(repository.delete).not.toHaveBeenCalled();
      });

      it('deletes an admin when another admin remains', async () => {
        repository.exists.mockResolvedValue(true);
        repository.count.mockResolvedValue(2);
        repository.softDelete.mockResolvedValue({
          affected: 1,
          raw: [],
          generatedMaps: [],
        });
        repository.delete.mockResolvedValue({ affected: 1, raw: [] });

        await expect(service[method]('user-id')).resolves.toBe(true);
      });
    },
  );

  describe('removePermanently', () => {
    it('hard-deletes the user when found', async () => {
      repository.delete.mockResolvedValue({
        affected: 1,
        raw: [],
      });

      const result = await service.removePermanently('user-id');

      expect(repository.delete).toHaveBeenCalledWith({ id: 'user-id' });
      expect(result).toBe(true);
    });

    it('throws NotFoundException when no rows are affected', async () => {
      repository.delete.mockResolvedValue({
        affected: 0,
        raw: [],
      });

      await expect(service.removePermanently('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
