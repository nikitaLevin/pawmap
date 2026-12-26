import { type Metadata } from 'next';

import { AuthCard } from '@/features/auth/auth-card';
import { ResetPasswordForm } from '@/features/auth/reset-password-form';

// The token is in the fragment, which no request carries; no-referrer (also sent as a header,
// config/http.ts) keeps the page's own URL out of every request it makes.
export const metadata: Metadata = { title: 'Choose a new password', referrer: 'no-referrer' };

export default function ResetPasswordPage() {
  return (
    <AuthCard
      title="Choose a new password"
      description="Every device signed in to your account will be signed out."
    >
      <ResetPasswordForm />
    </AuthCard>
  );
}
