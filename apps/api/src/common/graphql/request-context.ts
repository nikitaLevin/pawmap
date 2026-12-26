import { type ExecutionContext } from '@nestjs/common';
import { type GqlContextType, GqlExecutionContext } from '@nestjs/graphql';
import { type Request, type Response } from 'express';

import { type RequestLoaders } from './request-loaders.js';

/** The per-request GraphQL context, built from Apollo's Express integration (graphql-options.ts). */
export interface GraphqlContext {
  readonly req: Request;
  readonly res: Response;
  /** This request's DataLoaders (graphql-options.ts); never shared with another request. */
  readonly loaders: RequestLoaders;
}

/**
 * The Express request and response behind any handler. For GraphQL they live in the context
 * argument; `switchToHttp()` there returns the resolver's root and args instead, so guards,
 * trackers and decorators that serve both transports go through this.
 */
export function requestResponseOf(context: ExecutionContext): Pick<GraphqlContext, 'req' | 'res'> {
  if (context.getType<GqlContextType>() === 'graphql') {
    const { req, res } = GqlExecutionContext.create(context).getContext<GraphqlContext>();
    return { req, res };
  }
  const http = context.switchToHttp();
  return { req: http.getRequest<Request>(), res: http.getResponse<Response>() };
}
