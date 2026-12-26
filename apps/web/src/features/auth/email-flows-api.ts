import { z } from 'zod';

import { requestJson } from '@/shared/api/request-json';

export interface ResetPasswordRequest {
  /** The raw `<id>.<secret>` from the link. */
  readonly token: string;
  readonly newPassword: string;
}

/** The public email routes (PLAN §5.2). None returns a session. */
export interface EmailFlowsApi {
  readonly verifyEmail: (token: string) => Promise<void>;
  /** Always answers 202, whether or not the address has an account. */
  readonly forgotPassword: (email: string) => Promise<void>;
  readonly resetPassword: (input: ResetPasswordRequest) => Promise<void>;
}

/** `baseUrl` is empty in the browser (same origin through the rewrites); tests pass one. */
export function createEmailFlowsApi(baseUrl = ''): EmailFlowsApi {
  const post = async (path: string, body: unknown): Promise<void> => {
    await requestJson(`/api/v1/auth/${path}`, { method: 'POST', schema: z.null(), baseUrl, body });
  };
  return {
    verifyEmail: (token) => post('verify-email', { token }),
    forgotPassword: (email) => post('password/forgot', { email }),
    resetPassword: (input) => post('password/reset', input),
  };
}
