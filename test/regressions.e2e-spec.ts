import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/app.setup';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UsersService } from 'src/users/users.service';
import { User } from 'src/users/entities/user.entity';
import { RolesService } from 'src/roles/roles.service';
import { signupAndSignIn } from './helpers';

// Regression tests for bugs found during the code review.
// Note: signup is throttled to 5 requests per minute; this file uses all 5.
describe('Regressions (e2e)', () => {
  let app: INestApplication;
  let usersService: UsersService;
  let userRepository: Repository<User>;
  let rolesService: RolesService;

  const suffix = Date.now();
  const adminUsername = `e2e-reg-admin-${suffix}`;
  const deletedUsername = `e2e-reg-deleted-${suffix}`;
  const userA = `e2e-reg-a-${suffix}`;
  const userB = `e2e-reg-b-${suffix}`;
  const password = 'Str0ng!Pass';
  const roleName = `e2e-reg-role-${suffix}`;

  let adminToken: string;
  let userAToken: string;
  let userAId: string;
  const createdRoleIds: string[] = [];

  const signup = (username: string, email?: string) =>
    request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({ name: 'E2E', username, password, email });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = configureApp(moduleFixture.createNestApplication());
    await app.init();

    usersService = moduleFixture.get(UsersService);
    userRepository = moduleFixture.get(getRepositoryToken(User));
    rolesService = moduleFixture.get(RolesService);

    adminToken = (
      await signupAndSignIn(app, { username: adminUsername, password })
    ).accessToken;
    const admin = await usersService.findByUsername(adminUsername);
    const adminRole =
      (await rolesService.findByName('admin')) ??
      (await rolesService.create({ name: 'admin' }));
    await rolesService.assignToUser(admin.id, adminRole.id);

    userAToken = (
      await signupAndSignIn(app, {
        username: userA,
        password,
        email: `${userA}@example.com`,
      })
    ).accessToken;
    userAId = (await usersService.findByUsername(userA)).id;
    await signup(userB, `${userB}@example.com`).expect(202);
  });

  afterAll(async () => {
    for (const username of [adminUsername, deletedUsername, userA, userB]) {
      const user = await usersService
        .findByUsername(username, { withDeleted: true })
        .catch(() => null);
      // Direct delete: test cleanup must bypass the last-admin rule.
      if (user) await userRepository.delete({ id: user.id });
    }
    for (const id of createdRoleIds) {
      await rolesService.remove(id).catch(() => null);
    }
    await app.close();
  });

  it('accepts ?trashed=true on GET /users (was 400 "property trashed should not exist")', async () => {
    await request(app.getHttpServer())
      .get('/api/users?trashed=true')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('treats ?trashed=false as false', async () => {
    await signup(deletedUsername).expect(202);
    const { id } = await usersService.findByUsername(deletedUsername);
    await usersService.remove(id);

    const response = await request(app.getHttpServer())
      .get('/api/users?trashed=false&limit=100')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(response.body.data.some((u: { id: string }) => u.id === id)).toBe(
      false,
    );
  });

  it('answers a signup with the username of a soft-deleted user like any other (was 500)', async () => {
    const before = await userRepository.count({ withDeleted: true });
    await signup(deletedUsername).expect(202);
    expect(await userRepository.count({ withDeleted: true })).toBe(before);
  });

  it('returns 400 for a malformed id (was 500 from Postgres)', async () => {
    await request(app.getHttpServer())
      .get('/api/roles/not-a-uuid')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
  });

  it('returns 409 for a duplicate role name (was 500)', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: roleName })
      .expect(201);
    createdRoleIds.push(created.body.id);

    await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: roleName })
      .expect(409);
  });

  it("rejects changing the email to another user's email with 400 (was 500)", async () => {
    await request(app.getHttpServer())
      .patch(`/api/users/${userAId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ email: `${userB}@example.com` })
      .expect(400);
  });

  it('returns the updated user without secrets on PATCH /users/:id', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/api/users/${userAId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Renamed' })
      .expect(200);

    expect(response.body).toMatchObject({ id: userAId, name: 'Renamed' });
    expect(response.body).not.toHaveProperty('password');
    expect(response.body).not.toHaveProperty('refreshToken');
  });

  it('revokes the refresh token when the account is soft-deleted', async () => {
    const { body } = await request(app.getHttpServer())
      .post('/api/auth/signin')
      .send({ username: userB, password })
      .expect(201);
    const { id } = await usersService.findByUsername(userB);

    await request(app.getHttpServer())
      .delete(`/api/users/${id}`)
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);
    await usersService.restore(id);

    await request(app.getHttpServer())
      .get('/api/auth/refresh')
      .set('Authorization', `Bearer ${body.refreshToken}`)
      .expect(403);
  });
});
