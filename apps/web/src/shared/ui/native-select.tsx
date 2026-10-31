import { ChevronDown } from 'lucide-react';
import { type ComponentProps } from 'react';

import { cn } from '@/shared/lib/cn';

import { FIELD_CLASSES } from './field-styles';

/**
 * A styled native `<select>`: on phones it opens the platform picker, which is easier to use
 * than a custom listbox and accessible without extra work.
 */
export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative w-full">
      <select
        className={cn(FIELD_CLASSES, 'min-h-11 cursor-pointer appearance-none pr-10', className)}
        {...props}
      />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}
