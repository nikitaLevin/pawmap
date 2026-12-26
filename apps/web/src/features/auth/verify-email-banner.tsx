'use client';

import { EMAIL_RESEND_COOLDOWN_S } from '@pawmap/shared-types';
import { useEffect, useState } from 'react';
import { z } from 'zod';

import { ApiRequestError } from '@/shared/api/api-error';
import { Button } from '@/shared/ui/button';

import { useAuth } from './auth-provider';
import { submitErrorMessage } from './form-errors';

const SECOND_MS = 1_000;
const SENT_MESSAGE = 'Sent. Check your inbox.';
const LIMITED_MESSAGE =
  'You asked for a link just now. Wait a minute, or try again tomorrow if you sent several.';

interface VerifyEmailBannerProps {
  /** Empty in the browser (same origin); tests pass one. */
  readonly baseUrl?: string;
}

/**
 * Shown in the signed-in area until the address is verified (PLAN §7). Resending starts a
 * countdown that matches the API's cooldown, so the button never invites a refused request.
 */
export function VerifyEmailBanner({ baseUrl = '' }: VerifyEmailBannerProps) {
  const { state, auth } = useAuth();
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const secondsLeft = useCountdown();

  if (state.status !== 'authenticated' || state.session.user.emailVerified) {
    return null;
  }

  const resend = async (): Promise<void> => {
    setSending(true);
    setMessage(null);
    try {
      await auth.authorizedRequest('/api/v1/auth/verify-email/resend', {
        method: 'POST',
        schema: z.null(),
        baseUrl,
      });
      setMessage(SENT_MESSAGE);
      secondsLeft.start(EMAIL_RESEND_COOLDOWN_S);
    } catch (error: unknown) {
      if (error instanceof ApiRequestError && error.code === 'RATE_LIMITED') {
        setMessage(LIMITED_MESSAGE);
        secondsLeft.start(EMAIL_RESEND_COOLDOWN_S);
      } else {
        setMessage(submitErrorMessage(error));
      }
    } finally {
      setSending(false);
    }
  };

  const waiting = secondsLeft.value > 0;
  return (
    <section
      aria-label="Confirm your email"
      className="grid gap-2 border-b border-border bg-muted p-3 text-sm"
    >
      <p>
        Confirm your email address to meet other owners. We sent a link to{' '}
        <span className="font-semibold">{state.session.user.email}</span>.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={sending || waiting}
          onClick={() => {
            void resend();
          }}
        >
          {waiting ? `Resend in ${String(secondsLeft.value)} s` : 'Resend email'}
        </Button>
        {/* A polite live region, like role="status", without adding a second status role to
            pages that have their own (the map's location pill). */}
        <p aria-live="polite" aria-atomic="true" data-testid="verify-email-banner-message">
          {message}
        </p>
      </div>
    </section>
  );
}

/** Seconds until another resend is allowed, ticking down once a second. */
function useCountdown(): { readonly value: number; readonly start: (seconds: number) => void } {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endsAt === null) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNow(Date.now());
    }, SECOND_MS);
    return () => {
      clearInterval(timer);
    };
  }, [endsAt]);

  const value = endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / SECOND_MS));
  return {
    value,
    start: (seconds) => {
      const startedAt = Date.now();
      setNow(startedAt);
      setEndsAt(startedAt + seconds * SECOND_MS);
    },
  };
}
