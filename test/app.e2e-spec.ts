import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { createPublicKey } from 'crypto';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/app.setup';
import { UsersService } from 'src/users/users.service';

describe('Auth flow (e2e)', () => {
  let app: INestApplication;
  let usersService: UsersService;
  const username = `e2e-user-${Date.now()}`;
  const password = 'Str0ng!Pass';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = configureApp(moduleFixture.createNestApplication());
    await app.init();

    usersService = moduleFixture.get(UsersService);
  });

  afterAll(async () => {
    for (const name of [username, `${username}-new`]) {
      const user = await usersService.findByUsername(name).catch(() => null);
      if (user) await usersService.removePermanently(user.id);
    }

    await app.close();
  });

  it('signs up a new user without returning tokens or the password hash', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({ name: 'E2E User', username, password })
      .expect(202);

    expect(Object.keys(response.body)).toEqual(['message']);
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('answers a duplicate signup exactly like a new one', async () => {
    const fresh = await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({ name: 'E2E Dup', username: `${username}-new`, password })
      .expect(202);
    const duplicate = await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({ name: 'E2E Dup', username, password })
      .expect(202);

    expect(duplicate.body).toEqual(fresh.body);
    const user = await usersService.findByUsername(username);
    expect(user.name).toBe('E2E User');
  });

  it('signs in with valid credentials', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/signin')
      .send({ username, password })
      .expect(201);

    expect(response.body).toHaveProperty('accessToken');
    expect(response.body).toHaveProperty('refreshToken');
  });

  it('signs access tokens that relying parties verify with the JWKS', async () => {
    const { body: tokens } = await request(app.getHttpServer())
      .post('/api/auth/signin')
      .send({ username, password })
      .expect(201);
    const { body: jwks } = await request(app.getHttpServer())
      .get('/api/.well-known/jwks.json')
      .expect(200);

    const header = JSON.parse(
      Buffer.from(tokens.accessToken.split('.')[0], 'base64url').toString(),
    );
    const jwk = jwks.keys.find(
      (key: { kid: string }) => key.kid === header.kid,
    );
    expect(jwk).toBeDefined();
    expect(jwk).not.toHaveProperty('d');
    expect(header.alg).toBe(jwk.alg);

    const payload = await new JwtService().verifyAsync(tokens.accessToken, {
      publicKey: createPublicKey({ key: jwk, format: 'jwk' }).export({
        type: 'spki',
        format: 'pem',
      }) as string,
      algorithms: [jwk.alg],
      issuer: 'sidp',
      audience: 'sidp',
    });
    expect(payload).toMatchObject({ username, iss: 'sidp', aud: 'sidp' });
  });

  it('rejects an access token signed with HS256', async () => {
    const forged = await new JwtService().signAsync(
      { sub: 'x', username, sid: 'x' },
      {
        secret: 'any-secret-of-at-least-32-characters!!',
        issuer: 'sidp',
        audience: 'sidp',
      },
    );
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${forged}`)
      .expect(401);
  });

  it('rejects signin with an invalid password', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/signin')
      .send({ username, password: 'wrong-password' })
      .expect(401);
  });

  it('refreshes tokens with a valid refresh token and rejects the logged-out session afterwards', async () => {
    const signInResponse = await request(app.getHttpServer())
      .post('/api/auth/signin')
      .send({ username, password })
      .expect(201);

    const { refreshToken, accessToken } = signInResponse.body;

    const refreshResponse = await request(app.getHttpServer())
      .get('/api/auth/refresh')
      .set('Authorization', `Bearer ${refreshToken}`)
      .expect(200);

    expect(refreshResponse.body).toHaveProperty('accessToken');
    expect(refreshResponse.body).toHaveProperty('refreshToken');

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/auth/refresh')
      .set('Authorization', `Bearer ${refreshToken}`)
      .expect(403);
  });
});
