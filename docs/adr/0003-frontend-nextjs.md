# ADR 0003: Next.js App Router for the web PWA

- **Status:** Accepted
- **Date:** 2026-10-27
- **Deciders:** Nikita
- **Replaces:** the React + Vite PWA design in plan rev. 1–3. That choice was never recorded in an ADR.
- **Context link:** [docs/PLAN.md §2 and §7](../PLAN.md#7-frontend-nextjs-app-router-pwa)

## Context

Plan rev. 1–3 used React + TypeScript + Vite with `vite-plugin-pwa`, served as static files by nginx, which also reverse-proxied `/api` and `/socket.io` to keep everything same-origin. Plan rev. 4 revisits this:

- **Portfolio and job-market fit.** Next.js (App Router) is the most common React framework in full-stack job postings. Showing App Router fluency matters: route groups, layouts, the Server/Client Component boundary, `next/dynamic`, rewrites and headers.
- **Same origin without nginx.** Next.js `rewrites` can proxy `/graphql` and `/api/v1/*` to the API over Fly's private network. That keeps the refresh cookie `SameSite=Strict` and avoids CORS, while removing a separate nginx config.
- **Public pages benefit from server rendering.** Landing, auth screens and the privacy notice can be Server Components: fast first paint, no client JS needed to show them.
- **Constraints carried over:**
  - mobile-first installable PWA
  - MapLibre GL map, which needs `window` and WebGL
  - access token kept in memory only
  - Socket.IO realtime
  - API and GraphQL responses never cached by the service worker

## Decision

Build `apps/web` with **Next.js (App Router, TypeScript strict)** as a PWA using **Serwist** (`@serwist/next`).

- **Route groups:**
  - `(public)` holds Server Components: landing, login, register, forgot/reset password, verify-email, privacy.
  - `(app)` is the authenticated area. Its layout is a Client Component boundary that mounts `AuthProvider`, `ApolloProvider` and `SocketProvider`.
- **Authenticated screens render on the client.** The access token lives in memory, so the Next.js server never holds user credentials and there is no SSR auth layer in the MVP.
- **The map is client-only:** a `'use client'` component loaded through `next/dynamic(..., { ssr: false })` from a client wrapper.
- **Same origin through rewrites:** `next.config.ts` rewrites `/graphql` and `/api/v1/:path*` to `API_INTERNAL_URL`. This **replaces the nginx proxy**.
- **Socket.IO connects directly to the API origin** (`NEXT_PUBLIC_SOCKET_URL`), authenticated by the access token in the handshake, with a single-origin CORS allowlist. WebSocket upgrades through Next.js rewrites are not something we depend on.
- **PWA:**
  - `app/manifest.ts` for installability.
  - `app/sw.ts` (Serwist) precaches the app shell and serves an offline fallback.
  - API and GraphQL requests are network-only.
  - Push handlers come post-MVP.
- **Security headers and CSP** live in `next.config.ts` `headers()`: `connect-src` allows self, the socket origin and the tile origin.
- **Deployment:** `output: 'standalone'`, Docker image from `turbo prune web --docker`, Fly app `pawmap-web`.

## Consequences

**Positive**
- It shows current React framework skills (App Router, RSC boundary) that are in demand for full-stack roles.
- One runtime serves pages, rewrites and headers, so there is no nginx config to maintain.
- Public pages are server-rendered and fast. The authenticated area stays a simple client app.
- Typed routes, layouts and colocated route files make the screen structure easy to review.

**Negative / costs (and mitigations)**
- **PWA support is not built in.** *Mitigation:* Serwist (a maintained Workbox-based successor to `next-pwa`) with explicit network-only rules for API routes.
- **A Node server instead of static hosting** means higher memory and cost than nginx serving files. *Mitigation:* a small Fly machine with auto-stop.
- **Server/Client boundary complexity.** It is easy to import browser-only code (MapLibre, socket.io-client) into a Server Component by accident. *Mitigation:* `'use client'` at feature boundaries, `next/dynamic` with `ssr: false` for the map, and the `server-only` and `client-only` packages to fail fast.
- **No server-side rendering of personalised pages** in the MVP (by choice: in-memory tokens). If SEO or first-paint for authenticated pages ever matters, that would need a session cookie and a separate ADR.
- **The socket goes cross-origin**, so it needs CORS and CSP setup. That is accepted because the socket uses token auth, not cookies.

**Revisit if**
- the in-memory-token model blocks a needed feature (e.g. server-rendered authenticated pages), or
- Serwist cannot cover the Web Push requirements on the roadmap.
