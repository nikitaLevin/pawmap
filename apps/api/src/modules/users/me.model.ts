import { Field, ID, ObjectType } from '@nestjs/graphql';
import { type Interest, type UserRole } from '@pawmap/shared-types';

import { type User } from './user.js';
import { InterestEnum, UserRoleEnum } from './user-enums.js';

/**
 * `Me`: the signed-in owner's own profile. A GraphQL class separate from `UserEntity`, so only
 * the fields listed here can reach the schema (no `passwordHash`, `isDemo`, consent dates).
 */
@ObjectType('Me', { description: 'The signed-in owner’s own profile.' })
export class MeModel {
  @Field(() => ID)
  readonly id!: string;

  @Field(() => String)
  readonly email!: string;

  @Field(() => String)
  readonly displayName!: string;

  @Field(() => String, { nullable: true })
  readonly bio!: string | null;

  @Field(() => [InterestEnum])
  readonly interests!: readonly Interest[];

  @Field(() => Boolean, {
    description: 'From the account, so it is current even if the token is not.',
  })
  readonly emailVerified!: boolean;

  @Field(() => UserRoleEnum)
  readonly role!: UserRole;
}

export function toMeModel(user: User): MeModel {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    bio: user.bio,
    interests: user.interests,
    emailVerified: user.emailVerifiedAt !== null,
    role: user.role,
  };
}
