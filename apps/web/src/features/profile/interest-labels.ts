import { type Interest } from '@pawmap/shared-types';

/** Display names for the shared interest values; the record type makes a missing one a type error. */
export const INTEREST_LABELS: Readonly<Record<Interest, string>> = {
  long_walks: 'Long walks',
  hiking: 'Hiking',
  running: 'Running',
  dog_parks: 'Dog parks',
  fetch: 'Fetch',
  swimming: 'Swimming',
  training: 'Training',
  agility: 'Agility',
  puppy_playdates: 'Puppy playdates',
  dog_friendly_cafes: 'Dog-friendly cafés',
  photography: 'Photography',
  travel: 'Travel',
};
