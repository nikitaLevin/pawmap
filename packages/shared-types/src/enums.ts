// Enum-like value lists shared by the API, the worker and the web app (PLAN §3.4).

/** Matches the Postgres `user_role` enum. Roles are never granted through the API (PLAN §5.2). */
export const USER_ROLES = ['user', 'admin'] as const;

export type UserRole = (typeof USER_ROLES)[number];
