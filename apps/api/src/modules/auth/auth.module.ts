import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';

import { type Env } from '../../config/env.js';
import { ENV } from '../../config/env.module.js';
import { TRANSACTION_RUNNER, TypeOrmTransactionRunner } from '../../infra/db/transaction-runner.js';
import { NotificationsQueue } from '../../infra/queue/notifications.queue.js';
import { UsersModule } from '../users/users.module.js';
import { AccessTokenService } from './access-token.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { EMAIL_SENDER } from './email/email-sender.js';
import { EmailTokenEntity } from './email/email-token.entity.js';
import { EmailTokenService } from './email/email-token.service.js';
import {
  EMAIL_TOKENS_REPOSITORY,
  TypeOrmEmailTokensRepository,
} from './email/email-tokens.repository.js';
import { EmailVerificationService } from './email/email-verification.service.js';
import { PasswordResetRequestProcessor } from './email/password-reset-request.processor.js';
import {
  BullPasswordResetRequests,
  PASSWORD_RESET_REQUESTS,
  PASSWORD_RESET_REQUESTS_QUEUE,
} from './email/password-reset-requests.js';
import { PasswordResetService } from './email/password-reset.service.js';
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
    TypeOrmModule.forFeature([RefreshTokenEntity, EmailTokenEntity]),
    BullModule.registerQueue({ name: PASSWORD_RESET_REQUESTS_QUEUE }),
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
    { provide: EMAIL_TOKENS_REPOSITORY, useClass: TypeOrmEmailTokensRepository },
    { provide: EMAIL_SENDER, useExisting: NotificationsQueue },
    { provide: PASSWORD_RESET_REQUESTS, useClass: BullPasswordResetRequests },
    EmailTokenService,
    EmailVerificationService,
    PasswordResetService,
    PasswordResetRequestProcessor,
    AccessTokenService,
    RefreshTokenService,
    AuthService,
    JwtStrategy,
  ],
})
export class AuthModule {}
