// Entry point for the TypeORM CLI (`db:*` scripts), which loads it from `dist/`.
// The CLI requires this module to export exactly one DataSource, so the Nest app never imports it.
import 'reflect-metadata';

import { DataSource } from 'typeorm';

import { databaseEnvSchema, parseEnv } from '../../config/env.js';
import { loadEnvFile } from '../../config/load-env-file.js';
import { buildDataSourceOptions } from './data-source-options.js';

loadEnvFile();

export default new DataSource(buildDataSourceOptions(parseEnv(process.env, databaseEnvSchema)));
