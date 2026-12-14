import { type ComponentProps } from 'react';

import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';

interface FormFieldProps extends ComponentProps<'input'> {
  readonly id: string;
  readonly label: string;
  readonly error?: string | undefined;
}

/** A labelled input whose error is announced with it (`aria-describedby`). */
export function FormField({ id, label, error, ...inputProps }: FormFieldProps) {
  const errorId = `${id}-error`;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={error === undefined ? undefined : errorId}
        {...inputProps}
      />
      {error === undefined ? null : (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** A failed submit, announced to screen readers as soon as it appears. */
export function FormAlert({ message }: { readonly message: string | null }) {
  if (message === null) {
    return null;
  }
  return (
    <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">
      {message}
    </p>
  );
}
