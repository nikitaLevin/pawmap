import { Global, Module } from '@nestjs/common';

import { type Env, parseEnv } from './env.js';

/** Injection token for the validated, frozen {@link Env}. */
export const ENV = Symbol('ENV');

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: (): Env => parseEnv(process.env) }],
  exports: [ENV],
})
export class EnvModule {}
