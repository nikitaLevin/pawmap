'use client';

import { emailTokenSchema } from '@pawmap/shared-types';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { ApiRequestError } from '@/shared/api/api-error';
import { FormAlert } from '@/shared/forms/form-field';

import { useAuth } from './auth-provider';
import { createEmailFlowsApi, type EmailFlowsApi } from './email-flows-api';
import { submitErrorMessage } from './form-errors';
import { useLinkToken } from './link-token';

const INVALID_LINK =
  'This verification link is invalid or has expired. Log in and send a new link from the banner at the top of the app.';

type Outcome =
  | { readonly status: 'checking' }
  | { readonly status: 'verified' }
  | { readonly status: 'invalid' }
  | { readonly status: 'failed'; readonly message: string };

interface VerifyEmailScreenProps {
  readonly api?: EmailFlowsApi;
}

/**
 * Consumes the link as soon as the page opens. A session this tab already holds is refreshed,
 * so its access token carries the verified address (the API reads `ev` from the database).
 */
export function VerifyEmailScreen({ api }: VerifyEmailScreenProps) {
  const [flows] = useState(() => api ?? createEmailFlowsApi());
  const { auth } = useAuth();
  const token = useLinkToken();
  const usable = token !== undefined && token !== null && emailTokenSchema.safeParse(token).success;
  const [result, setResult] = useState<Outcome>({ status: 'checking' });
  // StrictMode runs effects twice; the link must be sent once.
  const sent = useRef(false);

  useEffect(() => {
    if (!usable || sent.current) {
      return;
    }
    sent.current = true;
    void verify(flows, token).then(async (outcome) => {
      setResult(outcome);
      if (outcome.status === 'verified' && auth.getState().status === 'authenticated') {
        await auth.refreshAccessToken().catch(() => undefined);
      }
    });
  }, [usable, token, flows, auth]);

  const outcome: Outcome = token === undefined || usable ? result : { status: 'invalid' };
  switch (outcome.status) {
    case 'checking':
      return <p role="status">Checking your link…</p>;
    case 'verified':
      return (
        <div className="grid gap-4">
          <p role="status" className="rounded-md border border-border p-3 text-sm">
            Your email is verified.
          </p>
          <Link
            href="/home"
            className="text-center font-semibold text-primary underline-offset-4 hover:underline"
          >
            Continue to pawmap
          </Link>
        </div>
      );
    case 'invalid':
      return <FormAlert message={INVALID_LINK} />;
    case 'failed':
      return <FormAlert message={outcome.message} />;
  }
}

async function verify(flows: EmailFlowsApi, token: string): Promise<Outcome> {
  try {
    await flows.verifyEmail(token);
    return { status: 'verified' };
  } catch (error: unknown) {
    if (error instanceof ApiRequestError && error.code === 'INVALID_TOKEN') {
      return { status: 'invalid' };
    }
    return { status: 'failed', message: submitErrorMessage(error) };
  }
}
