import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { UserEntity } from './user.entity.js';
import { TypeOrmUsersRepository, USERS_REPOSITORY } from './users.repository.js';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity])],
  providers: [{ provide: USERS_REPOSITORY, useClass: TypeOrmUsersRepository }],
  exports: [USERS_REPOSITORY],
})
export class UsersModule {}
