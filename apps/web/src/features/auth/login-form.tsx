'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { loginInputSchema } from '@pawmap/shared-types';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { type z } from 'zod';

import { FormAlert, FormField } from '@/shared/forms/form-field';
import { Button } from '@/shared/ui/button';

import { useAuth } from './auth-provider';
import { authFormErrorMap, submitErrorMessage } from './form-errors';
import { safeNextPath } from './safe-next';

type LoginFields = z.input<typeof loginInputSchema>;
type LoginValues = z.output<typeof loginInputSchema>;

interface LoginFormProps {
  /** The page to return to, from `?next=`; checked to stay on this site. */
  readonly next?: string | undefined;
}

export function LoginForm({ next }: LoginFormProps) {
  const { auth } = useAuth();
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Stays true after success: navigation is not awaited, and a second submit must not run.
  const [done, setDone] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFields, unknown, LoginValues>({
    resolver: zodResolver(loginInputSchema, { error: authFormErrorMap }),
  });

  const onSubmit = handleSubmit(async (input) => {
    setSubmitError(null);
    try {
      await auth.login(input);
      setDone(true);
      router.replace(safeNextPath(next));
    } catch (error: unknown) {
      setSubmitError(submitErrorMessage(error));
    }
  });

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
        id="login-email"
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <FormField
        id="login-password"
        label="Password"
        type="password"
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password')}
      />
      <p className="-mt-2 text-right text-sm">
        <Link
          href="/forgot-password"
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          Forgot password?
        </Link>
      </p>
      <Button type="submit" size="lg" disabled={isSubmitting || done}>
        {isSubmitting || done ? 'Logging in…' : 'Log in'}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        New to Caniva?{' '}
        <Link
          href="/register"
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </form>
  );
}
