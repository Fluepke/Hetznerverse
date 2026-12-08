const callbacks = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | undefined;

export function whenMediaNearViewport(node: Element, load: () => void) {
  observer ??= new IntersectionObserver(
    (entries, mediaObserver) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
          const callback = callbacks.get(target);
          callbacks.delete(target);
          mediaObserver.unobserve(target);
          callback?.();
        }
      }
    },
    { rootMargin: '500px 0px' },
  );

  const mediaObserver = observer;
  callbacks.set(node, load);
  mediaObserver.observe(node);

  return () => {
    callbacks.delete(node);
    mediaObserver.unobserve(node);
  };
}
