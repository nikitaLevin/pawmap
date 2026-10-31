import { type ComponentProps } from 'react';

import { cn } from '@/shared/lib/cn';

import { FIELD_CLASSES } from './field-styles';

export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return <input type={type} className={cn(FIELD_CLASSES, 'min-h-11 py-2', className)} {...props} />;
}
