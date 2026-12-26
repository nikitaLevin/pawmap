import { useState, useSyncExternalStore } from 'react';

type LinkWindow = Pick<Window, 'location' | 'history'>;

/**
 * Reads the token of an emailed link (`…#token=<id>.<secret>`) and removes it from the address
 * bar at once, without a new history entry: it then cannot end up in the history list, a
 * bookmark, a shared URL or a screenshot. The fragment never reached a server to begin with.
 */
export function takeLinkToken(win: LinkWindow): string | null {
  const { hash, pathname, search } = win.location;
  if (hash === '') {
    return null;
  }
  const token = new URLSearchParams(hash.slice(1)).get('token');
  win.history.replaceState(win.history.state, '', `${pathname}${search}`);
  return token === null || token === '' ? null : token;
}

/** `undefined` until the browser has read the link (server render, hydration). */
export type LinkToken = string | null | undefined;

interface LinkTokenStore {
  readonly subscribe: () => () => void;
  readonly getSnapshot: () => LinkToken;
  readonly getServerSnapshot: () => LinkToken;
}

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;

/** Reads the link once per mount and keeps the answer: the first read strips the fragment. */
function createLinkTokenStore(): LinkTokenStore {
  let read = false;
  let token: string | null = null;
  return {
    subscribe: NO_SUBSCRIPTION,
    getSnapshot: () => {
      if (!read) {
        read = true;
        token = takeLinkToken(window);
      }
      return token;
    },
    getServerSnapshot: () => undefined,
  };
}

/**
 * The emailed token of this page, taken from the fragment on the client. The server render and
 * hydration see `undefined`, so the markup matches, and the browser then renders with the token.
 */
export function useLinkToken(): LinkToken {
  const [store] = useState(createLinkTokenStore);
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
}
