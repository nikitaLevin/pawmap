import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { type ApiSuccess } from '@pawmap/shared-types';
import { map, type Observable } from 'rxjs';

/** Wraps REST handler results in `{ success: true, data, error: null, meta: null }`. */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    // GraphQL has its own `{ data, errors }` shape and sockets use acks.
    if (context.getType() !== 'http') {
      return next.handle();
    }
    return next.handle().pipe(
      map((data: unknown): ApiSuccess<unknown> => ({
        success: true,
        data: data ?? null,
        error: null,
        meta: null,
      })),
    );
  }
}
