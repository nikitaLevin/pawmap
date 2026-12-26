import { useId } from 'react';

import { cn } from '@/shared/lib/cn';

interface ChipPickerProps<T extends string> {
  readonly legend: string;
  readonly options: readonly T[];
  readonly labels: Readonly<Record<T, string>>;
  readonly max: number;
  readonly value: readonly T[];
  readonly onChange: (next: T[]) => void;
  readonly error?: string | undefined;
}

/**
 * Checkbox chips for a shared value list (interests, temperaments). Once `max` are picked, the
 * others are disabled (the shared schema refuses more anyway); picked ones stay removable.
 */
export function ChipPicker<T extends string>({
  legend,
  options,
  labels,
  max,
  value,
  onChange,
  error,
}: ChipPickerProps<T>) {
  const hintId = useId();
  const errorId = useId();
  const full = value.length >= max;
  const toggle = (option: T, checked: boolean): void => {
    onChange(checked ? [...value, option] : value.filter((picked) => picked !== option));
  };
  return (
    <fieldset
      className="grid gap-2"
      aria-describedby={error === undefined ? hintId : `${hintId} ${errorId}`}
    >
      <legend className="text-sm font-semibold">{legend}</legend>
      <p id={hintId} className="text-sm text-muted-foreground">
        {`${String(value.length)} of ${String(max)} picked`}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const checked = value.includes(option);
          return (
            <label
              key={option}
              className={cn(
                'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                checked ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
                !checked && full ? 'cursor-not-allowed opacity-50' : undefined,
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={checked}
                disabled={!checked && full}
                onChange={(event) => {
                  toggle(option, event.target.checked);
                }}
              />
              {labels[option]}
            </label>
          );
        })}
      </div>
      {error === undefined ? null : (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
