import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';

import { type Env } from '../../config/env.js';
import { ENV } from '../../config/env.module.js';
import { TRANSACTION_RUNNER, TypeOrmTransactionRunner } from '../../infra/db/transaction-runner.js';
import { UsersModule } from '../users/users.module.js';
import { AccessTokenService } from './access-token.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { deriveJwtKeys, JWT_KEYS } from './jwt-keys.js';
import { LOGIN_ATTEMPT_LIMITER, RedisLoginAttemptLimiter } from './login-attempt-limiter.js';
import { JwtStrategy } from './jwt.strategy.js';
import { Argon2PasswordHasher, PASSWORD_HASHER } from './password-hasher.js';
import { RefreshTokenEntity } from './refresh-token.entity.js';
import { RefreshTokenService } from './refresh-token.service.js';
import {
  REFRESH_TOKENS_REPOSITORY,
  TypeOrmRefreshTokensRepository,
} from './refresh-tokens.repository.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([RefreshTokenEntity]),
    PassportModule,
    // Keys are passed per call (AccessTokenService, JwtStrategy), so no module-level secret.
    JwtModule.register({}),
    UsersModule,
  ],
  controllers: [AuthController],
  providers: [
    {
      provide: JWT_KEYS,
      inject: [ENV],
      useFactory: (env: Env) => deriveJwtKeys(env.JWT_PRIVATE_KEY),
    },
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    { provide: LOGIN_ATTEMPT_LIMITER, useClass: RedisLoginAttemptLimiter },
    { provide: REFRESH_TOKENS_REPOSITORY, useClass: TypeOrmRefreshTokensRepository },
    { provide: TRANSACTION_RUNNER, useClass: TypeOrmTransactionRunner },
    AccessTokenService,
    RefreshTokenService,
    AuthService,
    JwtStrategy,
  ],
})
export class AuthModule {}
