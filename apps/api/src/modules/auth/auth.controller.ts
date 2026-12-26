import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiCookieAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { days, hours, minutes, seconds, SkipThrottle, Throttle } from '@nestjs/throttler';
import {
  type AuthSession,
  authSessionSchema,
  EMAIL_RESEND_COOLDOWN_S,
  EMAIL_RESEND_DAILY_MAX,
  type ForgotPasswordInput,
  forgotPasswordInputSchema,
  type LoginInput,
  loginInputSchema,
  type RegisterInput,
  registerInputSchema,
  type ResetPasswordInput,
  resetPasswordInputSchema,
  type VerifyEmailInput,
  verifyEmailInputSchema,
} from '@pawmap/shared-types';
import { type Request, type Response } from 'express';
import { z } from 'zod';

import { type AuthPrincipal } from '../../common/auth/auth-principal.js';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard.js';
import { UnauthenticatedError } from '../../common/errors/domain-error.js';
import { openApiEnvelope, OPENAPI_FAILURE, openApiInput } from '../../common/http/openapi.js';
import { EMAIL_THROTTLER, IP_THROTTLER } from '../../common/throttling/throttling.module.js';
import { clientIp } from '../../common/throttling/trackers.js';
import { RateLimitPerUser } from '../../common/throttling/user-rate-limit.guard.js';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe.js';
import { AuthService } from './auth.service.js';
import { EmailVerificationService } from './email/email-verification.service.js';
import { PasswordResetService } from './email/password-reset.service.js';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './refresh-cookie.js';

const SESSION = openApiEnvelope(authSessionSchema);
const NO_DATA = openApiEnvelope(z.null());

/**
 * Request limits per address (PLAN §5.2). Login's per-account limit counts failed attempts only,
 * so it lives in `LoginAttemptLimiter` instead of the request-counting `email` throttler.
 */
const REGISTER_LIMIT = { [IP_THROTTLER]: { limit: 5, ttl: hours(1) } };
const LOGIN_LIMIT = { [IP_THROTTLER]: { limit: 10, ttl: minutes(1) } };
const REFRESH_LIMIT = { [IP_THROTTLER]: { limit: 30, ttl: minutes(1) } };
/** Consuming an emailed token: the secret is 256 bits, so this only bounds the work per address. */
const TOKEN_LIMIT = { [IP_THROTTLER]: { limit: 10, ttl: minutes(15) } };
/** Per address and per address named: the same for registered and unknown emails. */
const FORGOT_LIMIT = {
  [IP_THROTTLER]: { limit: 5, ttl: minutes(15) },
  [EMAIL_THROTTLER]: { limit: 3, ttl: hours(1) },
};
const RESEND_IP_LIMIT = { [IP_THROTTLER]: { limit: 10, ttl: hours(1) } };
const RESEND_COOLDOWN = {
  name: 'verify-resend-cooldown',
  limit: 1,
  ttl: seconds(EMAIL_RESEND_COOLDOWN_S),
};
const RESEND_DAILY = { name: 'verify-resend-daily', limit: EMAIL_RESEND_DAILY_MAX, ttl: days(1) };

/**
 * REST because of the httpOnly refresh cookie (PLAN §2). Access tokens travel in the body and
 * live in the web app's memory only; the refresh token never appears in a body.
 */
@ApiTags('auth')
@ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, schema: OPENAPI_FAILURE })
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly verification: EmailVerificationService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  @Post('register')
  @Throttle(REGISTER_LIMIT)
  @ApiBody({ schema: openApiInput(registerInputSchema) })
  @ApiResponse({ status: HttpStatus.CREATED, schema: SESSION })
  @ApiResponse({ status: HttpStatus.CONFLICT, schema: OPENAPI_FAILURE })
  async register(
    @Body(new ZodValidationPipe(registerInputSchema)) input: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const result = await this.auth.register(input);
    setRefreshCookie(res, result.refreshToken);
    return result.session;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle(LOGIN_LIMIT)
  @SkipThrottle({ [EMAIL_THROTTLER]: true })
  @ApiBody({ schema: openApiInput(loginInputSchema) })
  @ApiResponse({ status: HttpStatus.OK, schema: SESSION })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, schema: OPENAPI_FAILURE })
  async login(
    @Body(new ZodValidationPipe(loginInputSchema)) input: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const result = await this.auth.login(input, clientIp(req));
    setRefreshCookie(res, result.refreshToken);
    return result.session;
  }

  /** Rotates the refresh cookie. A reused (already rotated) cookie revokes its whole family. */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle(REFRESH_LIMIT)
  @ApiCookieAuth()
  @ApiResponse({ status: HttpStatus.OK, schema: SESSION })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, schema: OPENAPI_FAILURE })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    try {
      const result = await this.auth.refresh(readRefreshCookie(req));
      setRefreshCookie(res, result.refreshToken);
      return result.session;
    } catch (error: unknown) {
      // A rejected token is dead for good, so stop the client resending it. On a transient
      // failure (500, 503) the token is still valid and the cookie stays for a retry.
      if (error instanceof UnauthenticatedError) {
        clearRefreshCookie(res);
      }
      throw error;
    }
  }

  /** Revokes the current session's family and clears the cookie. Always succeeds. */
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth()
  @ApiResponse({ status: HttpStatus.OK, schema: NO_DATA })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<null> {
    await this.auth.logout(readRefreshCookie(req));
    clearRefreshCookie(res);
    return null;
  }

  /**
   * Consumes a verification link. Returns no session: an emailed link proves the mailbox, not
   * the password, so the client refreshes to get an access token with `ev: true`.
   */
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @Throttle(TOKEN_LIMIT)
  @ApiBody({ schema: openApiInput(verifyEmailInputSchema) })
  @ApiResponse({ status: HttpStatus.OK, schema: NO_DATA })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, schema: OPENAPI_FAILURE })
  async verifyEmail(
    @Body(new ZodValidationPipe(verifyEmailInputSchema)) input: VerifyEmailInput,
  ): Promise<null> {
    await this.verification.verify(input.token);
    return null;
  }

  /** A new verification link; the previous one stops working. No-op once verified. */
  @Post('verify-email/resend')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle(RESEND_IP_LIMIT)
  // Guards run in order: authenticate first, then count against the account.
  @RateLimitPerUser(RESEND_COOLDOWN, RESEND_DAILY)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiResponse({ status: HttpStatus.ACCEPTED, schema: NO_DATA })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, schema: OPENAPI_FAILURE })
  async resendVerification(@CurrentUser() principal: AuthPrincipal): Promise<null> {
    await this.verification.resend(principal.userId);
    return null;
  }

  /**
   * Always 202 with the same body, whether or not the address is registered (no account
   * enumeration): the request is only queued, and the lookup happens afterwards.
   */
  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle(FORGOT_LIMIT)
  @ApiBody({ schema: openApiInput(forgotPasswordInputSchema) })
  @ApiResponse({ status: HttpStatus.ACCEPTED, schema: NO_DATA })
  async forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordInputSchema)) input: ForgotPasswordInput,
  ): Promise<null> {
    await this.passwordReset.request(input.email);
    return null;
  }

  /** Sets a new password from a reset link and revokes every session of the account. */
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  @Throttle(TOKEN_LIMIT)
  @ApiBody({ schema: openApiInput(resetPasswordInputSchema) })
  @ApiResponse({ status: HttpStatus.OK, schema: NO_DATA })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, schema: OPENAPI_FAILURE })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, schema: OPENAPI_FAILURE })
  async resetPassword(
    @Body(new ZodValidationPipe(resetPasswordInputSchema)) input: ResetPasswordInput,
  ): Promise<null> {
    await this.passwordReset.reset(input.token, input.newPassword);
    return null;
  }
}
