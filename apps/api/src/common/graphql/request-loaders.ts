import { type DogLoaders } from '../../modules/dogs/dog-loaders.js';

/**
 * Every DataLoader of one GraphQL request (PLAN §5.1); each feature adds its own. Built by
 * the context factory for each request, so caches never outlive or cross requests.
 */
export type RequestLoaders = DogLoaders;
