// The document scrollbar may consume pointer events (for example with an
// overlay scrollbar). Only defer when the browser reports a press in its gutter.
export function trackScrollbarDrag() {
  const listeners = new AbortController();
  const deferred: (() => void)[] = [];
  let drag: AbortController | undefined;

  function flush() {
    for (const update of deferred.splice(0)) update();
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

  return {
    run(update: () => void) {
      if (drag) deferred.push(update);
      else update();
    },
    flush,
    dispose() {
      listeners.abort();
      release();
    },
  };
}
