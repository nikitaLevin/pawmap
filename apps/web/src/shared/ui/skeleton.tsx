import { type ComponentProps } from 'react';

import { cn } from '@/shared/lib/cn';

/** Loading placeholder. Decorative, so screen readers skip it; announce loading elsewhere. */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-muted motion-reduce:animate-none', className)}
      {...props}
    />
  );
}
