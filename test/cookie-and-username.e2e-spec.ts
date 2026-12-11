import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/app.setup';
import { UsersService } from 'src/users/users.service';

const COOKIE = 'sidp_refresh';

/** Returns the `sidp_refresh=...` pair from a response's Set-Cookie header. */
function refreshCookie(res: request.Response): string | undefined {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  return header?.find((c) => c.startsWith(`${COOKIE}=`))?.split(';')[0];
}

// Note: signup and signin are throttled to 5 requests per minute each.
describe('Refresh cookie, POST logout, case-insensitive usernames (e2e)', () => {
  let app: INestApplication;
  let usersService: UsersService;

  const username = `e2e-Cookie-${Date.now()}`;
  const password = 'Str0ng!Pass';
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = configureApp(moduleFixture.createNestApplication());
    await app.init();
    usersService = moduleFixture.get(UsersService);

    await http()
      .post('/api/auth/signup')
      .send({ name: 'E2E Cookie', username, password })
      .expect(202);
  });

  afterAll(async () => {
    const user = await usersService
      .findByUsername(username, { withDeleted: true })
      .catch(() => null);
    if (user) await usersService.removePermanently(user.id).catch(() => null);
    await app.close();
  });

  it('stores usernames lowercase and signs in with any casing', async () => {
    const user = await usersService.findByUsername(username);
    expect(user.username).toBe(username.toLowerCase());

    await http()
      .post('/api/auth/signin')
      .send({ username: `  ${username.toUpperCase()} `, password })
      .expect(201);
  });

  it('does not create a second account that differs only by case', async () => {
    await http()
      .post('/api/auth/signup')
      .send({ name: 'Dup', username: username.toUpperCase(), password })
      .expect(202);

    const user = await usersService.findByUsername(username.toUpperCase());
    expect(user.name).toBe('E2E Cookie');
  });

  it('sets the refresh token in an httpOnly, SameSite=Strict cookie', async () => {
    const res = await http()
      .post('/api/auth/signin')
      .send({ username, password })
      .expect(201);

    const header = (res.headers['set-cookie'] as unknown as string[]).find(
      (c) => c.startsWith(`${COOKIE}=`),
    )!;
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/SameSite=Strict/i);
    expect(header).toMatch(/Path=\/api\/auth/i);
    expect(header).toMatch(/Secure/i);
    expect(header).toMatch(/Expires=/i);
  });

  it('refreshes with the cookie alone, rotating it, and logs out via POST', async () => {
    const signin = await http()
      .post('/api/auth/signin')
      .send({ username, password })
      .expect(201);
    const cookie = refreshCookie(signin)!;

    const refreshed = await http()
      .get('/api/auth/refresh')
      .set('Cookie', cookie)
      .expect(200);
    const rotated = refreshCookie(refreshed);
    expect(rotated).toBeDefined();
    expect(rotated).not.toBe(cookie);

    // GET no longer signs out.
    await http()
      .get('/api/auth/logout')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
      .expect(404);

    const logout = await http()
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
      .expect(204);
    // The cookie is cleared.
    expect(refreshCookie(logout)).toBe(`${COOKIE}=`);

    await http().get('/api/auth/refresh').set('Cookie', rotated!).expect(403);
  });
});
