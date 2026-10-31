import { type Metadata } from 'next';

import { AuthCard } from '@/features/auth/auth-card';
import { RegisterForm } from '@/features/auth/register-form';

export const metadata: Metadata = { title: 'Create an account' };

export default function RegisterPage() {
  return (
    <AuthCard title="Join pawmap" description="Meet other dog owners on your walks.">
      <RegisterForm />
    </AuthCard>
  );
}
