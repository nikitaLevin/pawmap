import { type Interest, INTERESTS, INTERESTS_MAX } from '@pawmap/shared-types';

import { ChipPicker } from '@/shared/forms/chip-picker';

import { INTEREST_LABELS } from './interest-labels';

interface InterestPickerProps {
  readonly value: readonly Interest[];
  readonly onChange: (next: Interest[]) => void;
  readonly error?: string | undefined;
}

/** The shared interest list as chips, at most {@link INTERESTS_MAX}. */
export function InterestPicker(props: InterestPickerProps) {
  return (
    <ChipPicker
      legend="Interests"
      options={INTERESTS}
      labels={INTEREST_LABELS}
      max={INTERESTS_MAX}
      {...props}
    />
  );
}
