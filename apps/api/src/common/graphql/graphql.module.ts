import { type ApolloDriverConfig, ApolloDriver } from '@nestjs/apollo';
import { Logger, Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';

import { type Env } from '../../config/env.js';
import { ENV } from '../../config/env.module.js';
import { DogLoadersFactory } from '../../modules/dogs/dog-loaders.js';
import { DogsModule } from '../../modules/dogs/dogs.module.js';
import { createGraphqlOptions } from './graphql-options.js';

const logger = new Logger('GraphQL');

/** `/graphql`: the main client API (PLAN §5.1), code-first with the Apollo driver. */
@Module({
  imports: [
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [DogsModule],
      inject: [ENV, DogLoadersFactory],
      useFactory: (env: Env, dogLoaders: DogLoadersFactory) =>
        createGraphqlOptions({
          production: env.NODE_ENV === 'production',
          logError: (detail) => {
            logger.error(detail);
          },
          createLoaders: () => dogLoaders.create(),
        }),
    }),
  ],
})
export class AppGraphqlModule {}
