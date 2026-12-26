import { withSerwist } from '@serwist/turbopack';
import { type NextConfig } from 'next';

import {
  buildRedirects,
  buildRewrites,
  buildSecurityHeaders,
  resolveApiInternalUrl,
} from './src/config/http';

// Read at build time: the Docker build gets it as a build arg (fly/web.toml).
const apiInternalUrl = resolveApiInternalUrl(process.env.API_INTERNAL_URL);

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (ADR 0003).
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  redirects: () => Promise.resolve(buildRedirects()),
  rewrites: () => Promise.resolve(buildRewrites(apiInternalUrl)),
  headers: () =>
    Promise.resolve(buildSecurityHeaders({ dev: process.env.NODE_ENV === 'development' })),
};

// Keeps esbuild (the service worker bundler) out of the server bundle.
export default withSerwist(nextConfig);
