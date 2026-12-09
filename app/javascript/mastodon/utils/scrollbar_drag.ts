import type { ApiStatusJSON } from '@/mastodon/api_types/statuses';
import type { GetState } from '@/mastodon/store';

interface DeferredPosts {
  statuses: ApiStatusJSON[];
  publish: (statuses: ApiStatusJSON[]) => void;
}

interface DeferredDeletions {
  ids: string[];
  publish: (ids: string[]) => void;
}

type DeferredUpdate = (hasFollowingUpdate: boolean) => void;

const homeScrollbarDrags = new WeakMap<
  GetState,
  ReturnType<typeof trackHomeScrollbarDrag>
>();

export function getHomeScrollbarDrag(getState: GetState) {
  return homeScrollbarDrags.get(getState);
}

function isHomeScrollbarPress({ target, clientX, clientY }: PointerEvent) {
  const root = document.documentElement;
  if (target === root) {
    return (
      root.clientWidth < window.innerWidth &&
      (clientX < root.clientLeft ||
        clientX >= root.clientLeft + root.clientWidth)
    );
  }

  if (!(target instanceof HTMLElement) || target.dataset.timeline !== 'home')
    return false;

  const rect = target.getBoundingClientRect();
  const contentTop = rect.top + target.clientTop;
  if (
    clientY < contentTop ||
    clientY >= contentTop + target.clientHeight ||
    target.scrollHeight <= target.clientHeight
  )
    return false;

  // A classic vertical scrollbar sits between the client area and a border.
  const style = getComputedStyle(target);
  const innerLeft = rect.left + Number.parseFloat(style.borderLeftWidth);
  const innerRight = rect.right - Number.parseFloat(style.borderRightWidth);
  if (innerRight - innerLeft - target.clientWidth < 1) return false;

  let contentLeft = rect.left + target.clientLeft;
  if (style.direction === 'rtl' && contentLeft - innerLeft < 1) {
    // WebKit can paint a left scrollbar without counting it in clientLeft.
    const feed = target.querySelector(':scope > [role="feed"]');
    if (feed) contentLeft = feed.getBoundingClientRect().left;
  }
  const contentRight = contentLeft + target.clientWidth;
  return (
    (contentLeft - innerLeft >= 1 &&
      clientX >= innerLeft &&
      clientX < contentLeft) ||
    (innerRight - contentRight >= 1 &&
      clientX >= contentRight &&
      clientX < innerRight)
  );
}

// Some scrollbars consume pointer events. Defer when the browser reports a
// press in the document gutter or a Home column's vertical scrollbar.
export function trackHomeScrollbarDrag(getState: GetState) {
  const listeners = new AbortController();
  const deferred: (DeferredUpdate | DeferredPosts | DeferredDeletions)[] = [];
  let afterRelease: Set<() => void> | undefined;
  let drag: AbortController | undefined;

  function flush() {
    const callbacks = afterRelease;
    afterRelease = undefined;
    const updates = deferred.splice(0);
    for (const [index, update] of updates.entries()) {
      if (typeof update === 'function') update(index < updates.length - 1);
      else if ('statuses' in update) update.publish(update.statuses);
      else update.publish(update.ids);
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
      if (
        !event.isTrusted ||
        event.pointerType !== 'mouse' ||
        event.button !== 0 ||
        !isHomeScrollbarPress(event)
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
    run(update: DeferredUpdate, onRelease?: () => void) {
      if (drag) {
        deferred.push(update);
        if (onRelease) (afterRelease ??= new Set()).add(onRelease);
      } else {
        update(false);
      }
    },
    runPosts(status: ApiStatusJSON, publish: DeferredPosts['publish']) {
      if (!drag) {
        publish([status]);
        return;
      }

      const previous = deferred.at(-1);
      if (
        typeof previous === 'object' &&
        'statuses' in previous &&
        previous.publish === publish
      )
        previous.statuses.push(status);
      else deferred.push({ statuses: [status], publish });
    },
    runDeletion(id: string, publish: DeferredDeletions['publish']) {
      if (!drag) {
        publish([id]);
        return;
      }

      const previous = deferred.at(-1);
      if (
        typeof previous === 'object' &&
        'ids' in previous &&
        previous.publish === publish
      )
        previous.ids.push(id);
      else deferred.push({ ids: [id], publish });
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
