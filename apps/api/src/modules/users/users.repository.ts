import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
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
  findById(id: string): Promise<User | null>;
  findCredentialsByEmail(email: string): Promise<UserCredentials | null>;
}

function toUser(entity: UserEntity): User {
  return {
    id: entity.id,
    email: entity.email,
    displayName: entity.displayName,
    emailVerifiedAt: entity.emailVerifiedAt,
    role: entity.role,
    isDemo: entity.isDemo,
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

  async findById(id: string): Promise<User | null> {
    const entity = await this.users.findOneBy({ id });
    return entity === null ? null : toUser(entity);
  }

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const entity = await this.users.findOneBy({ email });
    return entity === null ? null : { user: toUser(entity), passwordHash: entity.passwordHash };
  }
}
