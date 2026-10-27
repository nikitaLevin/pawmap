import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';

import { type Env } from '../../config/env.js';
import { ENV } from '../../config/env.module.js';
import { buildPinoHttpOptions } from './logging.config.js';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({ pinoHttp: buildPinoHttpOptions(env) }),
    }),
  ],
})
export class LoggingModule {}
