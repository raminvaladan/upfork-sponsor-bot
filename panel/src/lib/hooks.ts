import * as React from "react";

const noop = () => () => {};

/** False during the server render and hydration, true after: for anything that depends on the browser. */
export function useMounted() {
  return React.useSyncExternalStore(noop, () => true, () => false);
}

/** A browser-only value, with a stable stand-in for the server render (no hydration mismatch, no effect). */
export function useBrowserValue<T>(read: () => T, serverValue: T) {
  return React.useSyncExternalStore(noop, read, () => serverValue);
}
