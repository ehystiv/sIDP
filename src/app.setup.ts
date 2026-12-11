import {
  ClassSerializerInterceptor,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';

export const API_PREFIX = 'api';

/**
 * Applies the global HTTP configuration (middleware, prefix, pipes, filters,
 * interceptors). Shared by `main.ts` and the e2e tests so both run the app
 * exactly the same way.
 */
export function configureApp(app: INestApplication): INestApplication {
  const config = app.get(ConfigService);

  const trustProxy = config.get<boolean | number | string>('app.trustProxy');
  if (trustProxy !== undefined && trustProxy !== false) {
    // Needed behind a reverse proxy so rate limiting and logs see the real
    // client IP instead of the proxy's.
    (app as NestExpressApplication).set('trust proxy', trustProxy);
  }

  app.use(requestIdMiddleware);
  app.use(helmet());

  const corsOrigin = config.get<string[] | false>('app.corsOrigin');
  if (corsOrigin) {
    app.enableCors({ origin: corsOrigin, credentials: true });
  }

  app.setGlobalPrefix(API_PREFIX);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(
    new LoggingInterceptor(),
    new ClassSerializerInterceptor(app.get(Reflector)),
  );

  return app;
}
