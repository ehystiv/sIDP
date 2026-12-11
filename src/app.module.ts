import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import * as Joi from 'joi';
import { DataSourceOptions } from 'typeorm';
import { join } from 'path';
import { UsersModule } from './users/users.module';
import configuration from './config/configuration';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { RolesModule } from './roles/roles.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: '.env',
      isGlobal: true,
      load: [configuration],
      validationSchema: Joi.object({
        PORT: Joi.number().default(3000),
        HOST: Joi.string().default('0.0.0.0'),
        CORS_ORIGIN: Joi.string().allow('').optional(),
        TRUST_PROXY: Joi.string().allow('').optional(),
        SIGNUP_ENABLED: Joi.boolean().default(false),
        SWAGGER_ENABLED: Joi.boolean().empty('').optional(),
        DATABASE_HOST: Joi.string().required(),
        DATABASE_PORT: Joi.number().default(5432),
        DATABASE_NAME: Joi.string().required(),
        DATABASE_USERNAME: Joi.string().required(),
        DATABASE_PASSWORD: Joi.string().required(),
        DATABASE_SYNCHRONIZE: Joi.boolean().default(false),
        DATABASE_MIGRATIONS_RUN: Joi.boolean().default(false),
        JWT_SECRET: Joi.string().min(32).required(),
        // Reusing the access secret would let a refresh token pass as an
        // access token (and vice versa), since both carry the same claims.
        JWT_REFRESH_SECRET: Joi.string()
          .min(32)
          .required()
          .invalid(Joi.ref('JWT_SECRET'))
          .messages({
            'any.invalid': 'JWT_REFRESH_SECRET must differ from JWT_SECRET',
          }),
        JWT_ACCESS_TTL: Joi.string().default('15m'),
        JWT_REFRESH_TTL: Joi.string().default('7d'),
      }),
    }),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60000, limit: 100 }],
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) =>
        config.getOrThrow<DataSourceOptions>('database'),
      inject: [ConfigService],
    }),
    UsersModule,
    AuthModule,
    HealthModule,
    RolesModule,
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', 'frontend', 'dist'),
      exclude: ['/api', '/api/*splat', '/docs', '/docs/*splat'],
    }),
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
