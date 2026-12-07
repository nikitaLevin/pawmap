import { type LatLng, offsetBy } from './geo';

/**
 * Made-up owners for the map preview (step 6a). Step 18 replaces this fixture with the real
 * nearby query; the shape mirrors what that query will show (no exact distances, PLAN §1.2).
 */
export interface DemoWalker {
  readonly id: string;
  readonly owner: { readonly name: string };
  readonly dog: {
    readonly name: string;
    readonly breed: string;
    readonly avatarUrl: string;
    readonly bio: string;
  };
  readonly walkingForMin: number;
}

interface WalkerRow {
  readonly id: string;
  readonly owner: string;
  readonly dog: string;
  readonly breed: string;
  readonly bio: string;
  readonly minutes: number;
}

const WALKER_ROWS: readonly WalkerRow[] = [
  {
    id: 'biscuit',
    owner: 'Anna',
    dog: 'Biscuit',
    breed: 'Beagle',
    bio: 'Follows every smell, loves other beagles.',
    minutes: 12,
  },
  {
    id: 'luna',
    owner: 'Jonas',
    dog: 'Luna',
    breed: 'Border Collie',
    bio: 'Will herd your dog. Frisbee champion.',
    minutes: 25,
  },
  {
    id: 'maple',
    owner: 'Sophie',
    dog: 'Maple',
    breed: 'Golden Retriever',
    bio: 'Friends with everyone, ball optional.',
    minutes: 8,
  },
  {
    id: 'otto',
    owner: 'Felix',
    dog: 'Otto',
    breed: 'Dachshund',
    bio: 'Small legs, big opinions. Gentle with puppies.',
    minutes: 41,
  },
  {
    id: 'pepper',
    owner: 'Lea',
    dog: 'Pepper',
    breed: 'Miniature Schnauzer',
    bio: 'Likes calm dogs and long sniffs.',
    minutes: 17,
  },
  {
    id: 'bruno',
    owner: 'Max',
    dog: 'Bruno',
    breed: 'Bernese Mountain Dog',
    bio: 'A slow, fluffy gentleman.',
    minutes: 33,
  },
  {
    id: 'kiwi',
    owner: 'Mia',
    dog: 'Kiwi',
    breed: 'Jack Russell Terrier',
    bio: 'Zoomies first, questions later.',
    minutes: 5,
  },
  {
    id: 'nala',
    owner: 'Paul',
    dog: 'Nala',
    breed: 'Labrador Retriever',
    bio: 'Swims in every fountain she finds.',
    minutes: 22,
  },
  {
    id: 'fritz',
    owner: 'Emma',
    dog: 'Fritz',
    breed: 'French Bulldog',
    bio: 'Snores, snorts, loves tug of war.',
    minutes: 14,
  },
  {
    id: 'ruby',
    owner: 'Leon',
    dog: 'Ruby',
    breed: 'Australian Shepherd',
    bio: 'Needs a running buddy, any size.',
    minutes: 29,
  },
];

/** Avatars are local SVGs in `public/demo/dogs/`, so the CSP needs no extra image host. */
export const DEMO_WALKERS: readonly DemoWalker[] = WALKER_ROWS.map((row) => ({
  id: row.id,
  owner: { name: row.owner },
  dog: { name: row.dog, breed: row.breed, avatarUrl: `/demo/dogs/${row.id}.svg`, bio: row.bio },
  walkingForMin: row.minutes,
}));

export interface PlacedWalker {
  readonly walker: DemoWalker;
  readonly position: LatLng;
}

/** The seed the map uses, so every visit (and every screenshot) shows the same layout. */
export const DEMO_SEED = 7;

/** Walkers sit on two rings around the centre: an inner and an outer one, alternating. */
export const MIN_RADIUS_M = 220;
export const MAX_RADIUS_M = 580;
const INNER_RING_M = { min: MIN_RADIUS_M, max: 300 } as const;
const OUTER_RING_M = { min: 480, max: MAX_RADIUS_M } as const;
/** Up to this share of the angular gap between neighbours is added as jitter. */
const ANGLE_JITTER_SHARE = 0.25;

/**
 * Closest two markers may get (the rings are 180 m apart, and on one ring they are at least
 * one angular gap apart). At the zoom that fits the rings on a Pixel 7 (~3.5 m/px) that is
 * about 50 px, more than a 44 px marker.
 */
export const MIN_SEPARATION_M = 160;

/** mulberry32: a tiny seeded PRNG, so the layout is random-looking but reproducible. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const between = (random: () => number, min: number, max: number): number =>
  min + random() * (max - min);

/** Spreads the walkers around `center` with seeded jitter (pure: same input, same output). */
export function placeWalkers(
  center: LatLng,
  walkers: readonly DemoWalker[],
  seed: number = DEMO_SEED,
): readonly PlacedWalker[] {
  const random = seededRandom(seed);
  const gap = (2 * Math.PI) / walkers.length;
  const rotation = random() * 2 * Math.PI;
  return walkers.map((entry, index) => {
    const ring = index % 2 === 0 ? INNER_RING_M : OUTER_RING_M;
    const radius = between(random, ring.min, ring.max);
    const jitter = between(random, -ANGLE_JITTER_SHARE, ANGLE_JITTER_SHARE) * gap;
    const angle = rotation + index * gap + jitter;
    const offset = { east: radius * Math.sin(angle), north: radius * Math.cos(angle) };
    return { walker: entry, position: offsetBy(center, offset) };
  });
}
