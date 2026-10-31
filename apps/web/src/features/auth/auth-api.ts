import {
  type AuthSession,
  authSessionSchema,
  type LoginInput,
  type RegisterInput,
} from '@pawmap/shared-types';
import { z } from 'zod';

import { requestJson } from '@/shared/api/request-json';

/** The REST auth routes (PLAN §5.2). The refresh token travels only in the httpOnly cookie. */
export interface AuthApi {
  readonly register: (input: RegisterInput) => Promise<AuthSession>;
  readonly login: (input: LoginInput) => Promise<AuthSession>;
  readonly refresh: () => Promise<AuthSession>;
  readonly logout: () => Promise<void>;
}

export function createAuthApi(baseUrl = ''): AuthApi {
  const post = <T extends z.ZodType>(path: string, schema: T, body?: unknown) =>
    requestJson(`/api/v1/auth/${path}`, {
      method: 'POST',
      schema,
      baseUrl,
      ...(body === undefined ? {} : { body }),
    });
  return {
    register: (input) => post('register', authSessionSchema, input),
    login: (input) => post('login', authSessionSchema, input),
    refresh: () => post('refresh', authSessionSchema),
    logout: async () => {
      await post('logout', z.null());
    },
  };
}
