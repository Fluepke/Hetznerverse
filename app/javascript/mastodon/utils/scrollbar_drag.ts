import type { ApiStatusJSON } from '@/mastodon/api_types/statuses';
import type { GetState } from '@/mastodon/store';

interface DeferredPosts {
  statuses: ApiStatusJSON[];
  publish: (statuses: ApiStatusJSON[]) => void;
}

const homeScrollbarDrags = new WeakMap<
  GetState,
  ReturnType<typeof trackHomeScrollbarDrag>
>();

export function getHomeScrollbarDrag(getState: GetState) {
  return homeScrollbarDrags.get(getState);
}

// The document scrollbar may consume pointer events (for example with an
// overlay scrollbar). Only defer when the browser reports a press in its gutter.
export function trackHomeScrollbarDrag(getState: GetState) {
  const listeners = new AbortController();
  const deferred: ((() => void) | DeferredPosts)[] = [];
  let afterRelease: Set<() => void> | undefined;
  let drag: AbortController | undefined;

  function flush() {
    const callbacks = afterRelease;
    afterRelease = undefined;
    for (const update of deferred.splice(0)) {
      if (typeof update === 'function') update();
      else update.publish(update.statuses);
    }
    if (callbacks) {
      for (const notify of callbacks) notify();
    }
  }

  function release() {
    drag?.abort();
    drag = undefined;
    flush();
  }

  window.addEventListener(
    'pointerdown',
    (event) => {
      const root = document.documentElement;
      if (
        !event.isTrusted ||
        event.pointerType !== 'mouse' ||
        event.button !== 0 ||
        event.target !== root ||
        root.clientWidth >= window.innerWidth ||
        (event.clientX >= root.clientLeft &&
          event.clientX < root.clientLeft + root.clientWidth)
      )
        return;

      release();
      drag = new AbortController();
      const options = { capture: true, signal: drag.signal };
      window.addEventListener('pointerup', release, options);
      window.addEventListener('pointercancel', release, options);
      window.addEventListener('blur', release, options);
      document.addEventListener('visibilitychange', release, options);
      window.addEventListener(
        'pointermove',
        (move) => {
          if (move.pointerType === 'mouse' && !(move.buttons & 1)) release();
        },
        options,
      );
    },
    { capture: true, signal: listeners.signal },
  );

  const tracker = {
    get held() {
      return drag !== undefined;
    },
    run(update: () => void, onRelease?: () => void) {
      if (drag) {
        deferred.push(update);
        if (onRelease) (afterRelease ??= new Set()).add(onRelease);
      } else {
        update();
      }
    },
    runPosts(status: ApiStatusJSON, publish: DeferredPosts['publish']) {
      if (!drag) {
        publish([status]);
        return;
      }

      const previous = deferred.at(-1);
      if (typeof previous === 'object' && previous.publish === publish)
        previous.statuses.push(status);
      else deferred.push({ statuses: [status], publish });
    },
    dispose() {
      listeners.abort();
      if (homeScrollbarDrags.get(getState) === tracker)
        homeScrollbarDrags.delete(getState);
      release();
    },
  };
  homeScrollbarDrags.set(getState, tracker);
  return tracker;
}
