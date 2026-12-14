import { type ExecutionContext, Injectable } from '@nestjs/common';
import { type Request, type Response } from 'express';

import { requestResponseOf } from '../graphql/request-context.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

/**
 * `JwtAuthGuard` for resolvers: passport reads the bearer token from the Express request in
 * the GraphQL context and puts the principal on it, where `@CurrentUser()` finds it. Failures
 * are the same generic `UNAUTHENTICATED`.
 */
@Injectable()
export class GqlAuthGuard extends JwtAuthGuard {
  override getRequest(context: ExecutionContext): Request {
    return requestResponseOf(context).req;
  }

  // Not in passport's typings, but called next to getRequest at runtime.
  getResponse(context: ExecutionContext): Response {
    return requestResponseOf(context).res;
  }
}
