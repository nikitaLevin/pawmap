import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { MeResolver } from './me.resolver.js';
import { UserEntity } from './user.entity.js';
import { TypeOrmUsersRepository, USERS_REPOSITORY } from './users.repository.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity])],
  providers: [
    { provide: USERS_REPOSITORY, useClass: TypeOrmUsersRepository },
    UsersService,
    MeResolver,
  ],
  exports: [USERS_REPOSITORY],
})
export class UsersModule {}
