'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { emailTokenSchema, passwordSchema } from '@pawmap/shared-types';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { ApiRequestError } from '@/shared/api/api-error';
import { FormAlert, FormField } from '@/shared/forms/form-field';
import { lengthMessage } from '@/shared/forms/length-message';
import { Button } from '@/shared/ui/button';

import { createEmailFlowsApi, type EmailFlowsApi } from './email-flows-api';
import { submitErrorMessage } from './form-errors';
import { useLinkToken } from './link-token';

/** The shared password rules; the token comes from the link, not from a field. */
const newPasswordSchema = z.object({ newPassword: passwordSchema });
type NewPasswordValues = z.infer<typeof newPasswordSchema>;

const newPasswordErrorMap: z.core.$ZodErrorMap = (issue) =>
  lengthMessage(issue, 'Enter a new password.');

const INVALID_LINK = 'This reset link is invalid or has expired. Links work once, for 30 minutes.';

interface ResetPasswordFormProps {
  readonly api?: EmailFlowsApi;
}

export function ResetPasswordForm({ api }: ResetPasswordFormProps) {
  const [flows] = useState(() => api ?? createEmailFlowsApi());
  const token = useLinkToken();
  const [linkRefused, setLinkRefused] = useState(false);
  const [done, setDone] = useState(false);

  if (token === undefined) {
    // Server render and hydration: the link is read in the browser only.
    return null;
  }
  if (token === null || !emailTokenSchema.safeParse(token).success || linkRefused) {
    return <InvalidResetLink />;
  }
  if (done) {
    return (
      <p role="status" className="rounded-md border border-border p-3 text-sm">
        Your password was changed and every device was signed out.{' '}
        <Link
          href="/login"
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          Log in
        </Link>{' '}
        with the new one.
      </p>
    );
  }
  return (
    <NewPasswordForm
      onSubmit={async (newPassword) => {
        await flows.resetPassword({ token, newPassword });
        setDone(true);
      }}
      onLinkRefused={() => {
        setLinkRefused(true);
      }}
    />
  );
}

interface NewPasswordFormProps {
  readonly onSubmit: (newPassword: string) => Promise<void>;
  readonly onLinkRefused: () => void;
}

function NewPasswordForm({ onSubmit, onLinkRefused }: NewPasswordFormProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordValues>({
    resolver: zodResolver(newPasswordSchema, { error: newPasswordErrorMap }),
  });

  const submit = handleSubmit(async ({ newPassword }) => {
    setSubmitError(null);
    try {
      await onSubmit(newPassword);
    } catch (error: unknown) {
      if (error instanceof ApiRequestError && error.code === 'INVALID_TOKEN') {
        onLinkRefused();
        return;
      }
      setSubmitError(submitErrorMessage(error));
    }
  });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void submit(event);
      }}
      className="grid gap-4"
    >
      <FormAlert message={submitError} />
      <FormField
        id="reset-new-password"
        label="New password"
        type="password"
        autoComplete="new-password"
        error={errors.newPassword?.message}
        {...register('newPassword')}
      />
      <Button type="submit" size="lg" disabled={isSubmitting}>
        {isSubmitting ? 'Saving…' : 'Set new password'}
      </Button>
    </form>
  );
}

function InvalidResetLink() {
  return (
    <div className="grid gap-4">
      <FormAlert message={INVALID_LINK} />
      <p className="text-center text-sm">
        <Link
          href="/forgot-password"
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          Request a new link
        </Link>
      </p>
    </div>
  );
}
