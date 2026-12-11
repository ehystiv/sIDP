import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AuthService } from 'src/auth/auth.service';

/**
 * Signs up over HTTP (202, no tokens), then signs in through the service to
 * get tokens without spending the per-IP sign-in rate limit (5/min).
 */
export async function signupAndSignIn(
  app: INestApplication,
  user: { name?: string; username: string; password: string; email?: string },
): Promise<{ accessToken: string; refreshToken: string }> {
  await request(app.getHttpServer())
    .post('/api/auth/signup')
    .send({ name: 'E2E', ...user })
    .expect(202);

  return app
    .get(AuthService)
    .signIn(
      { username: user.username, password: user.password },
      { ip: 'e2e-helper' },
    );
}
