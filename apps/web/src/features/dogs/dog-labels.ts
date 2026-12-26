import {
  type Breed,
  type DogSize,
  type DogSociability,
  type Temperament,
} from '@pawmap/shared-types';

/** Display names for the shared value lists; the record types make a missing one a type error. */
export const BREED_LABELS: Readonly<Record<Breed, string>> = {
  mixed: 'Mixed',
  other: 'Other',
  australian_shepherd: 'Australian Shepherd',
  beagle: 'Beagle',
  bernese_mountain_dog: 'Bernese Mountain Dog',
  bichon_frise: 'Bichon Frisé',
  border_collie: 'Border Collie',
  boxer: 'Boxer',
  cavalier_king_charles_spaniel: 'Cavalier King Charles Spaniel',
  chihuahua: 'Chihuahua',
  cocker_spaniel: 'Cocker Spaniel',
  dachshund: 'Dachshund',
  dalmatian: 'Dalmatian',
  french_bulldog: 'French Bulldog',
  german_shepherd: 'German Shepherd',
  golden_retriever: 'Golden Retriever',
  great_dane: 'Great Dane',
  greyhound: 'Greyhound',
  havanese: 'Havanese',
  husky: 'Husky',
  jack_russell_terrier: 'Jack Russell Terrier',
  labrador_retriever: 'Labrador Retriever',
  labradoodle: 'Labradoodle',
  maltese: 'Maltese',
  miniature_schnauzer: 'Miniature Schnauzer',
  pomeranian: 'Pomeranian',
  poodle: 'Poodle',
  pug: 'Pug',
  rhodesian_ridgeback: 'Rhodesian Ridgeback',
  rottweiler: 'Rottweiler',
  shiba_inu: 'Shiba Inu',
  shih_tzu: 'Shih Tzu',
  staffordshire_bull_terrier: 'Staffordshire Bull Terrier',
  vizsla: 'Vizsla',
  weimaraner: 'Weimaraner',
  west_highland_white_terrier: 'West Highland White Terrier',
  whippet: 'Whippet',
  yorkshire_terrier: 'Yorkshire Terrier',
};

export const SIZE_LABELS: Readonly<Record<DogSize, string>> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  giant: 'Giant',
};

export const SOCIABILITY_LABELS: Readonly<Record<DogSociability, string>> = {
  friendly: 'Friendly',
  selective: 'Selective',
  not_friendly: 'Not friendly',
};

export const TEMPERAMENT_LABELS: Readonly<Record<Temperament, string>> = {
  playful: 'Playful',
  calm: 'Calm',
  energetic: 'Energetic',
  gentle: 'Gentle',
  curious: 'Curious',
  shy: 'Shy',
  independent: 'Independent',
  cuddly: 'Cuddly',
  protective: 'Protective',
  vocal: 'Vocal',
};

const MONTHS_PER_YEAR = 12;

function plural(count: number, unit: string): string {
  return `${String(count)} ${unit}${count === 1 ? '' : 's'}`;
}

/**
 * The age shown for a `YYYY-MM-DD` birth date (PLAN §1.1: "birth date, shown as age"), in
 * whole months under a year and whole years after; `null` when the date is unknown. A date
 * after `today` (entered in a time zone ahead of this one) counts as under a month.
 */
export function dogAge(birthDate: string | null, today: Date): string | null {
  if (birthDate === null) {
    return null;
  }
  const [year = 0, month = 1, day = 1] = birthDate.split('-').map(Number);
  const months =
    (today.getFullYear() - year) * MONTHS_PER_YEAR +
    (today.getMonth() + 1 - month) -
    (today.getDate() < day ? 1 : 0);
  if (months < 1) {
    return 'Under a month';
  }
  return months < MONTHS_PER_YEAR
    ? plural(months, 'month')
    : plural(Math.floor(months / MONTHS_PER_YEAR), 'year');
}
