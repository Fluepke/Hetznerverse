import { useSyncExternalStore } from 'react';

export const BREAKPOINTS = {
  narrow: 479, // Device width under which horizontal space is constrained
  openable: 759, // Device width at which the sidebar becomes an openable hamburger menu
  full: 1174, // Device width at which all 3 columns can be displayed
};

type Breakpoint = keyof typeof BREAKPOINTS;

function createBreakpointStore(width: number) {
  let watcher: MediaQueryList | undefined;
  const getWatcher = () =>
    (watcher ??= window.matchMedia(`(max-width: ${width}px)`));
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };

  return {
    getSnapshot: () => getWatcher().matches,
    subscribe: (callback: () => void) => {
      const mediaQuery = getWatcher();
      if (!listeners.size) mediaQuery.addEventListener('change', notify);
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
        if (!listeners.size) mediaQuery.removeEventListener('change', notify);
      };
    },
  };
}

const breakpointStores = {
  narrow: createBreakpointStore(BREAKPOINTS.narrow),
  openable: createBreakpointStore(BREAKPOINTS.openable),
  full: createBreakpointStore(BREAKPOINTS.full),
} satisfies Record<Breakpoint, ReturnType<typeof createBreakpointStore>>;

export const useBreakpoint = (breakpoint: Breakpoint) => {
  const { subscribe, getSnapshot } = breakpointStores[breakpoint];
  return useSyncExternalStore(subscribe, getSnapshot);
};

interface WithBreakpointType {
  matchesBreakpoint: boolean;
}

export function withBreakpoint<P>(
  Component: React.ComponentType<P & WithBreakpointType>,
  breakpoint: Breakpoint = 'full',
) {
  const displayName = `withMobileLayout(${Component.displayName ?? Component.name})`;

  const ComponentWithBreakpoint = (props: P) => {
    const matchesBreakpoint = useBreakpoint(breakpoint);

    return <Component matchesBreakpoint={matchesBreakpoint} {...props} />;
  };

  ComponentWithBreakpoint.displayName = displayName;

  return ComponentWithBreakpoint;
}
