// Wrapper for IntersectionObserver in order to make working with it
// a bit easier. We also follow this performance advice:
// "If you need to observe multiple elements, it is both possible and
// advised to observe multiple elements using the same IntersectionObserver
// instance by calling observe() multiple times."
// https://developers.google.com/web/updates/2016/04/intersectionobserver

class IntersectionObserverWrapper {

  callbacks = new Map();
  observer = null;
  resizeObserver = null;

  connect (options) {
    const onIntersection = (entries) => {
      entries.forEach(entry => {
        this.callbacks.get(entry.target)?.onIntersection(entry);
      });
    };

    this.observer = new IntersectionObserver(onIntersection, options);
    this.resizeObserver = new ResizeObserver((entries) => {
      entries.forEach((entry) => {
        const height = entry.borderBoxSize?.[0]?.blockSize;
        if (height > 0) {
          this.callbacks.get(entry.target)?.onResize(height);
        }
      });
    });

    for (const node of this.callbacks.keys()) {
      this.observeNode(node);
    }
  }

  observe (node, onIntersection, onResize) {
    this.callbacks.set(node, { onIntersection, onResize });
    this.observeNode(node);
  }

  observeNode (node) {
    this.observer?.observe(node);
    this.resizeObserver?.observe(node, { box: 'border-box' });
  }

  isObserved (node) {
    return this.callbacks.has(node);
  }

  unobserve (node) {
    this.callbacks.delete(node);
    this.observer?.unobserve(node);
    this.resizeObserver?.unobserve(node);
  }

  disconnect () {
    if (this.observer) {
      this.callbacks.clear();
      this.observer.disconnect();
      this.resizeObserver.disconnect();
      this.observer = null;
      this.resizeObserver = null;
    }
  }

}

export default IntersectionObserverWrapper;
