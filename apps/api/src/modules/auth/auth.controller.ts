import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { hours, minutes, SkipThrottle, Throttle } from '@nestjs/throttler';
import {
  type AuthSession,
  authSessionSchema,
  type LoginInput,
  loginInputSchema,
  type RegisterInput,
  registerInputSchema,
} from '@pawmap/shared-types';
import { type Request, type Response } from 'express';
import { z } from 'zod';

import { UnauthenticatedError } from '../../common/errors/domain-error.js';
import { openApiEnvelope, OPENAPI_FAILURE, openApiInput } from '../../common/http/openapi.js';
import { EMAIL_THROTTLER, IP_THROTTLER } from '../../common/throttling/throttling.module.js';
import { clientIp } from '../../common/throttling/trackers.js';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe.js';
import { AuthService } from './auth.service.js';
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

/**
 * REST because of the httpOnly refresh cookie (PLAN §2). Access tokens travel in the body and
 * live in the web app's memory only; the refresh token never appears in a body.
 */
@ApiTags('auth')
@ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, schema: OPENAPI_FAILURE })
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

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
}
