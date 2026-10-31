import { type ReactNode } from 'react';

import { Card, CardContent, CardDescription, CardHeader } from '@/shared/ui/card';

interface AuthCardProps {
  readonly title: string;
  readonly description: string;
  readonly children: ReactNode;
}

/** The frame of the login and register pages. */
export function AuthCard({ title, description, children }: AuthCardProps) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center p-4">
      <Card>
        <CardHeader>
          <h1 className="text-2xl font-bold">{title}</h1>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  );
}
