import { useSyncExternalStore } from "react";

const noop = () => () => {};
/** False on the server and during hydration, true after: keeps account-dependent markup out of the first render. */
export const useHydrated = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
