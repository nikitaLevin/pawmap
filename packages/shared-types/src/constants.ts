// Product constants shared by the API, the worker and the web app (PLAN §1.3).

export const WALK_DURATIONS_MIN = [30, 60, 120] as const;
export const WALK_DEFAULT_DURATION_MIN = 60;
export const NEARBY_RADIUS_M = 2_000;
export const POSITION_MIN_INTERVAL_S = 15;
export const POSITION_STALE_AFTER_S = 180;
export const FUZZ_MIN_M = 100;
export const FUZZ_MAX_M = 200;
export const FRIEND_REQUEST_NOTE_MAX = 140;
export const FRIEND_REQUEST_DAILY_LIMIT = 20;
export const FRIEND_REQUEST_DECLINE_COOLDOWN_DAYS = 7;
export const MESSAGE_BODY_MAX = 2_000;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const EMAIL_VERIFICATION_TTL_H = 24;
export const PASSWORD_RESET_TTL_MIN = 30;
export const EMAIL_RESEND_COOLDOWN_S = 60;
export const EMAIL_RESEND_DAILY_MAX = 5;
export const GRAPHQL_MAX_DEPTH = 7;
export const GRAPHQL_MAX_COMPLEXITY = 500;

export type WalkDurationMin = (typeof WALK_DURATIONS_MIN)[number];

// Account fields (PLAN §4 `users`). The password cap bounds argon2 work per request.
export const EMAIL_MAX = 254;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const DISPLAY_NAME_MAX = 50;
/** `users.bio` is `varchar(500)`. */
export const BIO_MAX = 500;
/** How many entries of {@link INTERESTS} one profile may pick. */
export const INTERESTS_MAX = 8;

// Dog profiles (PLAN §4 `dogs`).
/** `dogs.name` is `varchar(40)`. */
export const DOG_NAME_MAX = 40;
/** `dogs.breed` is `varchar(60)`; values come from {@link BREEDS}. */
export const DOG_BREED_MAX = 60;
/** How many entries of {@link TEMPERAMENTS} one dog may have. */
export const TEMPERAMENTS_MAX = 5;
/** Oldest birth date accepted, in years before today; no dog lives this long. */
export const DOG_AGE_MAX_YEARS = 30;
/** Dogs one owner may have; enforced by the API, also the largest `myDogs` page. */
export const DOGS_PER_OWNER_MAX = 10;
