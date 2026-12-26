import { type Metadata } from 'next';

import { AuthCard } from '@/features/auth/auth-card';
import { VerifyEmailScreen } from '@/features/auth/verify-email-screen';

// The token is in the fragment, which no request carries; no-referrer (also sent as a header,
// config/http.ts) keeps the page's own URL out of every request it makes.
export const metadata: Metadata = { title: 'Verify your email', referrer: 'no-referrer' };

export default function VerifyEmailPage() {
  return (
    <AuthCard title="Verify your email" description="Confirming the address from your link.">
      <VerifyEmailScreen />
    </AuthCard>
  );
}
