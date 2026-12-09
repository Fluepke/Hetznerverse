const registrations = new WeakMap<Element, { load: () => void }>();
let observer: IntersectionObserver | undefined;

export function whenMediaNearViewport(node: Element, load: () => void) {
  observer ??= new IntersectionObserver(
    (entries, mediaObserver) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;

        const registration = registrations.get(target);
        if (!registration) continue;

        registrations.delete(target);
        mediaObserver.unobserve(target);
        registration.load();
      }
    },
    { rootMargin: '500px 0px' },
  );

  const mediaObserver = observer;
  const registration = { load };
  registrations.set(node, registration);
  mediaObserver.observe(node);

  return () => {
    if (registrations.get(node) !== registration) return;

    registrations.delete(node);
    mediaObserver.unobserve(node);
  };
}
