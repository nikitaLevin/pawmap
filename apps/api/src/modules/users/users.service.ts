import { Inject, Injectable } from '@nestjs/common';
import { type UpdateMeInput } from '@pawmap/shared-types';

import { NotFoundError } from '../../common/errors/domain-error.js';
import { type User } from './user.js';
import { USERS_REPOSITORY, type UsersRepository } from './users.repository.js';

const ACCOUNT_NOT_FOUND = 'Account not found';

/** The caller's own account. Other users' profiles arrive with step 11. */
@Injectable()
export class UsersService {
  constructor(@Inject(USERS_REPOSITORY) private readonly users: UsersRepository) {}

  /** `NOT_FOUND` if the account behind a still-valid access token was deleted. */
  async getMe(userId: string): Promise<User> {
    const user = await this.users.findById(userId);
    if (user === null) {
      throw new NotFoundError(ACCOUNT_NOT_FOUND);
    }
    return user;
  }

  /** `patch` is already validated by the shared schema: profile columns only. */
  async updateMe(userId: string, patch: UpdateMeInput): Promise<User> {
    const user = await this.users.updateProfile(userId, patch);
    if (user === null) {
      throw new NotFoundError(ACCOUNT_NOT_FOUND);
    }
    return user;
  }
}
