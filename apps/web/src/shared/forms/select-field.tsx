import { type ComponentProps } from 'react';

import { Label } from '@/shared/ui/label';
import { NativeSelect } from '@/shared/ui/native-select';

interface SelectOption {
  readonly value: string;
  readonly label: string;
}

interface SelectFieldProps extends ComponentProps<'select'> {
  readonly id: string;
  readonly label: string;
  readonly options: readonly SelectOption[];
  /** The first, empty choice while nothing is picked. */
  readonly placeholder: string;
  readonly error?: string | undefined;
}

/** A labelled native select whose error is announced with it, like `FormField`. */
export function SelectField({
  id,
  label,
  options,
  placeholder,
  error,
  ...selectProps
}: SelectFieldProps) {
  const errorId = `${id}-error`;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={error === undefined ? undefined : errorId}
        {...selectProps}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </NativeSelect>
      {error === undefined ? null : (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
