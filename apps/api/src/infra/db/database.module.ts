import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { type Env } from '../../config/env.js';
import { ENV } from '../../config/env.module.js';
import { buildDataSourceOptions } from './data-source-options.js';
import { DatabaseProbe } from './database.probe.js';

@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => buildDataSourceOptions(env),
    }),
  ],
  providers: [DatabaseProbe],
  exports: [DatabaseProbe],
})
export class DatabaseModule {}
