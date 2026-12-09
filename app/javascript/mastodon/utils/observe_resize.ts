const callbacks = new WeakMap<Element, (entry: ResizeObserverEntry) => void>();
let observer: ResizeObserver | undefined;

// Each target has one resize handler. A single observer delivers their entries
// together, even when the targets belong to different lists.
export function observeResize(
  node: Element,
  callback: (entry: ResizeObserverEntry) => void,
  options?: ResizeObserverOptions,
) {
  observer ??= new ResizeObserver((entries) => {
    for (const entry of entries) callbacks.get(entry.target)?.(entry);
  });
  callbacks.set(node, callback);
  observer.observe(node, options);
}

export function unobserveResize(node: Element) {
  callbacks.delete(node);
  observer?.unobserve(node);
}
