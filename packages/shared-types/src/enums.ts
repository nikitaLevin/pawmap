// Enum-like value lists shared by the API, the worker and the web app (PLAN §3.4).

/** Matches the Postgres `user_role` enum. Roles are never granted through the API (PLAN §5.2). */
export const USER_ROLES = ['user', 'admin'] as const;

export type UserRole = (typeof USER_ROLES)[number];

/** Owner interests a profile picks from (PLAN §1.1); stored as text in `users.interests`. */
export const INTERESTS = [
  'long_walks',
  'hiking',
  'running',
  'dog_parks',
  'fetch',
  'swimming',
  'training',
  'agility',
  'puppy_playdates',
  'dog_friendly_cafes',
  'photography',
  'travel',
] as const;

export type Interest = (typeof INTERESTS)[number];

/** Matches the Postgres `dog_size` enum (PLAN §4). */
export const DOG_SIZES = ['small', 'medium', 'large', 'giant'] as const;

export type DogSize = (typeof DOG_SIZES)[number];

/** How well a dog gets on with other dogs; matches the Postgres `dog_sociability` enum. */
export const DOG_SOCIABILITY = ['friendly', 'selective', 'not_friendly'] as const;

export type DogSociability = (typeof DOG_SOCIABILITY)[number];

/**
 * Breeds an owner picks from; stored as text in `dogs.breed`, so the list can grow without a
 * migration. `mixed` and `other` cover every dog that is not on it.
 */
export const BREEDS = [
  'mixed',
  'other',
  'australian_shepherd',
  'beagle',
  'bernese_mountain_dog',
  'bichon_frise',
  'border_collie',
  'boxer',
  'cavalier_king_charles_spaniel',
  'chihuahua',
  'cocker_spaniel',
  'dachshund',
  'dalmatian',
  'french_bulldog',
  'german_shepherd',
  'golden_retriever',
  'great_dane',
  'greyhound',
  'havanese',
  'husky',
  'jack_russell_terrier',
  'labrador_retriever',
  'labradoodle',
  'maltese',
  'miniature_schnauzer',
  'pomeranian',
  'poodle',
  'pug',
  'rhodesian_ridgeback',
  'rottweiler',
  'shiba_inu',
  'shih_tzu',
  'staffordshire_bull_terrier',
  'vizsla',
  'weimaraner',
  'west_highland_white_terrier',
  'whippet',
  'yorkshire_terrier',
] as const;

export type Breed = (typeof BREEDS)[number];

/** Temperament tags for a dog; stored as text in `dogs.temperament`. */
export const TEMPERAMENTS = [
  'playful',
  'calm',
  'energetic',
  'gentle',
  'curious',
  'shy',
  'independent',
  'cuddly',
  'protective',
  'vocal',
] as const;

export type Temperament = (typeof TEMPERAMENTS)[number];
