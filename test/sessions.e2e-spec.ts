import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/app.setup';
import { UsersService } from 'src/users/users.service';

// Note: signin is throttled to 5 requests per minute; this file uses 5.
describe('Device sessions (e2e)', () => {
  let app: INestApplication;
  let usersService: UsersService;

  const username = `e2e-sessions-${Date.now()}`;
  const password = 'Str0ng!Pass';

  const http = () => request(app.getHttpServer());
  const signin = (userAgent: string) =>
    http()
      .post('/api/auth/signin')
      .set('User-Agent', userAgent)
      .send({ username, password })
      .expect(201)
      .then((res) => res.body as { accessToken: string; refreshToken: string });
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = configureApp(moduleFixture.createNestApplication());
    await app.init();
    usersService = moduleFixture.get(UsersService);

    await http()
      .post('/api/auth/signup')
      .send({ name: 'E2E Sessions', username, password })
      .expect(201);
  });

  afterAll(async () => {
    const user = await usersService
      .findByUsername(username, { withDeleted: true })
      .catch(() => null);
    if (user) await usersService.removePermanently(user.id);
    await app.close();
  });

  it('keeps several devices signed in, and logout signs out only one', async () => {
    const laptop = await signin('laptop');
    const phone = await signin('phone');

    const { body: sessions } = await http()
      .get('/api/auth/sessions')
      .set(auth(laptop.accessToken))
      .expect(200);
    const agents = sessions.map((s: { userAgent: string }) => s.userAgent);
    expect(agents).toEqual(expect.arrayContaining(['laptop', 'phone']));
    expect(sessions[0]).not.toHaveProperty('refreshTokenHash');
    expect(
      sessions.filter((s: { current: boolean }) => s.current),
    ).toHaveLength(1);

    await http()
      .post('/api/auth/logout')
      .set(auth(laptop.accessToken))
      .expect(204);

    // The laptop's access token stops working at once, not after 15 minutes.
    await http().get('/api/auth/me').set(auth(laptop.accessToken)).expect(401);
    await http()
      .get('/api/auth/refresh')
      .set(auth(laptop.refreshToken))
      .expect(403);

    // The phone is untouched.
    await http().get('/api/auth/me').set(auth(phone.accessToken)).expect(200);
    await http()
      .get('/api/auth/refresh')
      .set(auth(phone.refreshToken))
      .expect(200);
  });

  it('revokes every session when a rotated refresh token is replayed', async () => {
    const device = await signin('device');

    const { body: first } = await http()
      .get('/api/auth/refresh')
      .set(auth(device.refreshToken))
      .expect(200);

    // Replaying the token just replaced is refused quietly (two tabs may
    // refresh at the same moment)...
    await http()
      .get('/api/auth/refresh')
      .set(auth(device.refreshToken))
      .expect(403);
    await http().get('/api/auth/me').set(auth(first.accessToken)).expect(200);

    const { body: rotated } = await http()
      .get('/api/auth/refresh')
      .set(auth(first.refreshToken))
      .expect(200);

    // ...but a token two rotations old can only be a stolen copy.
    await http()
      .get('/api/auth/refresh')
      .set(auth(device.refreshToken))
      .expect(403);

    // Even the legitimate, rotated tokens are now dead.
    await http().get('/api/auth/me').set(auth(rotated.accessToken)).expect(401);
    await http()
      .get('/api/auth/refresh')
      .set(auth(rotated.refreshToken))
      .expect(403);
  });

  it('signs out other devices on request and on password change', async () => {
    const a = await signin('a');
    const b = await signin('b');

    await http()
      .delete('/api/auth/sessions')
      .set(auth(a.accessToken))
      .expect(200);
    await http().get('/api/auth/me').set(auth(b.accessToken)).expect(401);
    await http().get('/api/auth/me').set(auth(a.accessToken)).expect(200);

    const { id } = await usersService.findByUsername(username);
    await http()
      .patch(`/api/users/${id}/password`)
      .set(auth(a.accessToken))
      .send({ currentPassword: password, newPassword: 'N3w!Strong' })
      .expect(200);
    await http().get('/api/auth/me').set(auth(a.accessToken)).expect(401);
  });
});
