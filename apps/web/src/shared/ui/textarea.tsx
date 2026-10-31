import { type ComponentProps } from 'react';

import { cn } from '@/shared/lib/cn';

import { FIELD_CLASSES } from './field-styles';

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(FIELD_CLASSES, 'min-h-24 py-2.5', className)} {...props} />;
}
