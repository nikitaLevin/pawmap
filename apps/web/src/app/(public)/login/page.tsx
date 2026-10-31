import { type Metadata } from 'next';

import { AuthCard } from '@/features/auth/auth-card';
import { LoginForm } from '@/features/auth/login-form';

export const metadata: Metadata = { title: 'Log in' };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next } = await searchParams;
  return (
    <AuthCard title="Welcome back" description="Log in to see who is out walking.">
      <LoginForm next={typeof next === 'string' ? next : undefined} />
    </AuthCard>
  );
}
