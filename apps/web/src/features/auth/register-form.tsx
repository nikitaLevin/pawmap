'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { registerInputSchema } from '@pawmap/shared-types';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { type z } from 'zod';

import { FormAlert, FormField } from '@/shared/forms/form-field';
import { Button } from '@/shared/ui/button';

import { useAuth } from './auth-provider';
import { authFormErrorMap, submitErrorMessage } from './form-errors';
import { HOME_PATH } from './safe-next';

type RegisterFields = z.input<typeof registerInputSchema>;
type RegisterValues = z.output<typeof registerInputSchema>;

export function RegisterForm() {
  const { auth } = useAuth();
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Stays true after success: navigation is not awaited, and a second submit must not run.
  const [done, setDone] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFields, unknown, RegisterValues>({
    resolver: zodResolver(registerInputSchema, { error: authFormErrorMap }),
  });

  const onSubmit = handleSubmit(async (input) => {
    setSubmitError(null);
    try {
      await auth.register(input);
      setDone(true);
      router.replace(HOME_PATH);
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
        id="register-name"
        label="Your name"
        autoComplete="name"
        error={errors.displayName?.message}
        {...register('displayName')}
      />
      <FormField
        id="register-email"
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <FormField
        id="register-password"
        label="Password"
        type="password"
        autoComplete="new-password"
        error={errors.password?.message}
        {...register('password')}
      />
      <Button type="submit" size="lg" disabled={isSubmitting || done}>
        {isSubmitting || done ? 'Creating account…' : 'Create account'}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link
          href="/login"
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          Log in
        </Link>
      </p>
    </form>
  );
}
