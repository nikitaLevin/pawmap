import { registerEnumType } from '@nestjs/graphql';
import { type Interest, INTERESTS, USER_ROLES, type UserRole } from '@pawmap/shared-types';

/**
 * GraphQL enums from the shared value lists, so the schema, the DB and the web app use one
 * spelling (`hiking`, `admin`) and GraphQL itself rejects a value that is not on the list.
 */
export function enumOf<T extends string>(values: readonly T[]): { readonly [K in T]: K } {
  return Object.fromEntries(values.map((value) => [value, value])) as { readonly [K in T]: K };
}

export const InterestEnum: { readonly [K in Interest]: K } = enumOf(INTERESTS);
export const UserRoleEnum: { readonly [K in UserRole]: K } = enumOf(USER_ROLES);

registerEnumType(InterestEnum, {
  name: 'Interest',
  description: 'An owner interest from the shared list (INTERESTS in shared-types).',
});
registerEnumType(UserRoleEnum, { name: 'UserRole' });
