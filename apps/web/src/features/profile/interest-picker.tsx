import { type Interest, INTERESTS, INTERESTS_MAX } from '@pawmap/shared-types';
import { useId } from 'react';

import { cn } from '@/shared/lib/cn';

import { INTEREST_LABELS } from './interest-labels';

interface InterestPickerProps {
  readonly value: readonly Interest[];
  readonly onChange: (next: Interest[]) => void;
  readonly error?: string | undefined;
}

/**
 * Checkbox chips for the shared interest list. Once the maximum is picked, the others are
 * disabled (the shared schema refuses more anyway); picked ones stay removable.
 */
export function InterestPicker({ value, onChange, error }: InterestPickerProps) {
  const hintId = useId();
  const errorId = useId();
  const full = value.length >= INTERESTS_MAX;
  const toggle = (interest: Interest, checked: boolean): void => {
    onChange(checked ? [...value, interest] : value.filter((picked) => picked !== interest));
  };
  return (
    <fieldset
      className="grid gap-2"
      aria-describedby={error === undefined ? hintId : `${hintId} ${errorId}`}
    >
      <legend className="text-sm font-semibold">Interests</legend>
      <p id={hintId} className="text-sm text-muted-foreground">
        {`${String(value.length)} of ${String(INTERESTS_MAX)} picked`}
      </p>
      <div className="flex flex-wrap gap-2">
        {INTERESTS.map((interest) => {
          const checked = value.includes(interest);
          return (
            <label
              key={interest}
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
                  toggle(interest, event.target.checked);
                }}
              />
              {INTEREST_LABELS[interest]}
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
