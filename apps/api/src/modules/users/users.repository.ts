import { Injectable } from '@nestjs/common';
import { type Interest, INTERESTS, type UpdateMeInput } from '@pawmap/shared-types';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, IsNull, type QueryDeepPartialEntity, Repository } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';

import { ConflictError } from '../../common/errors/domain-error.js';
import { isUniqueViolation } from '../../infra/db/postgres-errors.js';
import { type NewUser, type User, type UserCredentials } from './user.js';
import { UserEntity } from './user.entity.js';

/** Injection token for {@link UsersRepository}. */
export const USERS_REPOSITORY = Symbol('USERS_REPOSITORY');

export interface UsersRepository {
  /** Throws {@link ConflictError} when the email is already registered. */
  create(user: NewUser, manager?: EntityManager): Promise<User>;
  findById(id: string, manager?: EntityManager): Promise<User | null>;
  findCredentialsByEmail(email: string): Promise<UserCredentials | null>;
  /** Writes the given profile columns only; `null` when no account has that id. */
  updateProfile(id: string, patch: UpdateMeInput): Promise<User | null>;
  /** The stored argon2id hash, read inside `manager`'s transaction; `null` for no account. */
  findPasswordHash(id: string, manager: EntityManager): Promise<string | null>;
  /** Sets `email_verified_at` once; a second call keeps the first time. */
  markEmailVerified(id: string, at: Date, manager: EntityManager): Promise<void>;
  updatePasswordHash(id: string, passwordHash: string, manager: EntityManager): Promise<void>;
}

const KNOWN_INTERESTS: ReadonlySet<string> = new Set(INTERESTS);

function isInterest(value: string): value is Interest {
  return KNOWN_INTERESTS.has(value);
}

function toUser(entity: UserEntity): User {
  return {
    id: entity.id,
    email: entity.email,
    displayName: entity.displayName,
    bio: entity.bio,
    // Written only through the shared schema; a value retired from the list is dropped.
    interests: entity.interests.filter(isInterest),
    emailVerifiedAt: entity.emailVerifiedAt,
    role: entity.role,
    isDemo: entity.isDemo,
  };
}

/**
 * The profile columns a patch may write, listed one by one: even a patch object that carried
 * more keys at runtime could not reach `role`, `email` or `email_verified_at` from here.
 */
function profileColumns(patch: UpdateMeInput): QueryDeepPartialEntity<UserEntity> {
  return {
    ...(patch.displayName === undefined ? {} : { displayName: patch.displayName }),
    ...(patch.bio === undefined ? {} : { bio: patch.bio }),
    ...(patch.interests === undefined ? {} : { interests: patch.interests }),
  };
}

@Injectable()
export class TypeOrmUsersRepository implements UsersRepository {
  constructor(@InjectRepository(UserEntity) private readonly users: Repository<UserEntity>) {}

  async create(user: NewUser, manager: EntityManager = this.users.manager): Promise<User> {
    const entity = manager.create(UserEntity, { ...user, id: uuidv7() });
    try {
      return toUser(await manager.save(entity));
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('Email is already registered');
      }
      throw error;
    }
  }

  async findById(id: string, manager?: EntityManager): Promise<User | null> {
    const entity =
      manager === undefined
        ? await this.users.findOneBy({ id })
        : await manager.findOneBy(UserEntity, { id });
    return entity === null ? null : toUser(entity);
  }

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const entity = await this.users.findOneBy({ email });
    return entity === null ? null : { user: toUser(entity), passwordHash: entity.passwordHash };
  }

  async updateProfile(id: string, patch: UpdateMeInput): Promise<User | null> {
    const result = await this.users.update({ id }, profileColumns(patch));
    return result.affected === 0 ? null : this.findById(id);
  }

  async findPasswordHash(id: string, manager: EntityManager): Promise<string | null> {
    const entity = await manager.findOne(UserEntity, {
      select: { passwordHash: true },
      where: { id },
    });
    return entity?.passwordHash ?? null;
  }

  async markEmailVerified(id: string, at: Date, manager: EntityManager): Promise<void> {
    await manager.update(UserEntity, { id, emailVerifiedAt: IsNull() }, { emailVerifiedAt: at });
  }

  async updatePasswordHash(
    id: string,
    passwordHash: string,
    manager: EntityManager,
  ): Promise<void> {
    await manager.update(UserEntity, { id }, { passwordHash });
  }
}
