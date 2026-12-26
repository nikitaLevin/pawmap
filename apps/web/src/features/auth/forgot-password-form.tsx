'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordInputSchema } from '@pawmap/shared-types';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { type z } from 'zod';

import { FormAlert, FormField } from '@/shared/forms/form-field';
import { Button } from '@/shared/ui/button';

import { createEmailFlowsApi, type EmailFlowsApi } from './email-flows-api';
import { authFormErrorMap, submitErrorMessage } from './form-errors';

type ForgotFields = z.input<typeof forgotPasswordInputSchema>;
type ForgotValues = z.output<typeof forgotPasswordInputSchema>;

/** The same words whatever the address: the page must not tell who has an account. */
export const CHECK_INBOX_MESSAGE =
  'If an account exists for that address, we have sent it a link to choose a new password. Check your inbox (and spam folder); the link works for 30 minutes.';

interface ForgotPasswordFormProps {
  readonly api?: EmailFlowsApi;
}

export function ForgotPasswordForm({ api }: ForgotPasswordFormProps) {
  const [flows] = useState(() => api ?? createEmailFlowsApi());
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotFields, unknown, ForgotValues>({
    resolver: zodResolver(forgotPasswordInputSchema, { error: authFormErrorMap }),
  });

  const onSubmit = handleSubmit(async ({ email }) => {
    setSubmitError(null);
    try {
      await flows.forgotPassword(email);
      setSent(true);
    } catch (error: unknown) {
      setSubmitError(submitErrorMessage(error));
    }
  });

  if (sent) {
    return (
      <div className="grid gap-4">
        <p role="status" className="rounded-md border border-border p-3 text-sm">
          {CHECK_INBOX_MESSAGE}
        </p>
        <BackToLogin />
      </div>
    );
  }
  return (
    <form
      noValidate
      onSubmit={(event) => {
        void onSubmit(event);
      }}
      className="grid gap-4"
    >
      <FormAlert message={submitError} />
      <FormField
        id="forgot-email"
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <Button type="submit" size="lg" disabled={isSubmitting}>
        {isSubmitting ? 'Sending…' : 'Send reset link'}
      </Button>
      <BackToLogin />
    </form>
  );
}

function BackToLogin() {
  return (
    <p className="text-center text-sm">
      <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
        Back to log in
      </Link>
    </p>
  );
}
