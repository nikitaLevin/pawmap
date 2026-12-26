import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { TRANSACTION_RUNNER, TypeOrmTransactionRunner } from '../../infra/db/transaction-runner.js';
import { DogEntity } from './dog.entity.js';
import { DogLoadersFactory } from './dog-loaders.js';
import { DOGS_REPOSITORY, TypeOrmDogsRepository } from './dogs.repository.js';
import { DogsResolver } from './dogs.resolver.js';
import { DogsService } from './dogs.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([DogEntity])],
  providers: [
    { provide: DOGS_REPOSITORY, useClass: TypeOrmDogsRepository },
    { provide: TRANSACTION_RUNNER, useClass: TypeOrmTransactionRunner },
    DogsService,
    DogsResolver,
    DogLoadersFactory,
  ],
  exports: [DogLoadersFactory],
})
export class DogsModule {}
