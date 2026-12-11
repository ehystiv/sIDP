import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository, UpdateResult } from 'typeorm';
import * as argon2 from 'argon2';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { User } from './entities/user.entity';
import {
  Paginated,
  PaginationQueryDto,
} from '../common/dto/pagination-query.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private userRepository: Repository<User>,
  ) {}

  create(createUserDto: CreateUserDto): Promise<User> {
    const user = this.userRepository.create(createUserDto);

    return this.userRepository.save(user);
  }

  async findAll(
    { page = 1, limit = 20 }: PaginationQueryDto,
    trashed = false,
  ): Promise<Paginated<User>> {
    const [data, total] = await this.userRepository.findAndCount({
      withDeleted: trashed,
      relations: { roles: true },
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });

    return { data, total, page, limit };
  }

  async findOne(id: string): Promise<User> {
    const user = await this.userRepository.findOneBy({ id });

    if (!user) throw new NotFoundException('User not found');

    return user;
  }

  async findOneWithRoles(id: string): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { id },
      relations: { roles: true },
    });

    if (!user) throw new NotFoundException('User not found');

    return user;
  }

  async findByUsername(
    username: string,
    { withDeleted = false }: { withDeleted?: boolean } = {},
  ): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { username },
      withDeleted,
    });

    if (!user) throw new NotFoundException('User not found');

    return user;
  }

  // Soft-deleted users still hold their username and email in the unique
  // columns, so they must count as taken: otherwise the insert fails later
  // with a database error.
  existsUsername(username: string): Promise<boolean> {
    return this.userRepository.exists({
      where: { username },
      withDeleted: true,
    });
  }

  existsEmail(email: string, excludeUserId?: string): Promise<boolean> {
    return this.userRepository.exists({
      where: excludeUserId ? { email, id: Not(excludeUserId) } : { email },
      withDeleted: true,
    });
  }

  async update(id: string, updateUserDto: UpdateUserDto): Promise<User> {
    const user = await this.findOne(id);

    if (
      updateUserDto.email &&
      (await this.existsEmail(updateUserDto.email, id))
    ) {
      throw new BadRequestException('Email already exists');
    }

    // Keep the entity instance (not a plain spread) so the serializer still
    // strips `password` and `refreshToken` from the response.
    Object.assign(user, updateUserDto);

    return this.userRepository.save(user);
  }

  async changePassword(
    id: string,
    { currentPassword, newPassword }: ChangePasswordDto,
  ): Promise<boolean> {
    const user = await this.findOne(id);

    const matches = await argon2.verify(user.password, currentPassword);
    if (!matches) {
      throw new BadRequestException('Current password is incorrect');
    }

    const hashed = await argon2.hash(newPassword);
    // Invalidate existing sessions on password change by clearing the refresh token.
    await this.userRepository.update(
      { id },
      { password: hashed, refreshToken: null },
    );

    return true;
  }

  updateRefreshToken(
    id: string,
    refreshToken: string | null,
  ): Promise<UpdateResult> {
    return this.userRepository.update({ id }, { refreshToken });
  }

  /**
   * Creates a user from a plain-text password: checks that username and
   * email are free, then hashes the password. Used by both public signup and
   * admin user creation.
   */
  async register(createUserDto: CreateUserDto): Promise<User> {
    const exists = await this.existsUsername(createUserDto.username);
    if (exists) {
      throw new BadRequestException('Username already exists');
    }

    if (createUserDto.email && (await this.existsEmail(createUserDto.email))) {
      throw new BadRequestException('Email already exists');
    }

    const user = this.userRepository.create({
      ...createUserDto,
      password: await argon2.hash(createUserDto.password),
    });

    return this.userRepository.save(user);
  }

  // --- Admin-only operations ---

  async resetPassword(id: string, newPassword: string): Promise<boolean> {
    await this.findOne(id);

    const hashed = await argon2.hash(newPassword);
    // Clear the refresh token so existing sessions are invalidated.
    await this.userRepository.update(
      { id },
      { password: hashed, refreshToken: null },
    );

    return true;
  }

  async restore(id: string): Promise<boolean> {
    const result = await this.userRepository.restore({ id });

    if (!result.affected) throw new NotFoundException('User not found');

    return true;
  }

  async remove(id: string): Promise<boolean> {
    const result = await this.userRepository.softDelete({ id });

    if (!result.affected) throw new NotFoundException('User not found');

    // A deleted user must not be able to mint new tokens. Restoring the
    // account requires a fresh sign-in.
    await this.userRepository.update({ id }, { refreshToken: null });

    return true;
  }

  async removePermanently(id: string): Promise<boolean> {
    const result = await this.userRepository.delete({ id });

    if (!result.affected) throw new NotFoundException('User not found');

    return true;
  }
}
