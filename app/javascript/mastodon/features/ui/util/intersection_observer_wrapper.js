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
          const callbacks = this.callbacks.get(entry.target);
          if (callbacks?.observeSize) callbacks.onResize(height);
        }
      });
    });

    for (const [node, { observeSize }] of this.callbacks) {
      this.observeNode(node, observeSize);
    }
  }

  observe (node, onIntersection, onResize, observeSize) {
    this.callbacks.set(node, { onIntersection, onResize, observeSize });
    this.observeNode(node, observeSize);
  }

  observeNode (node, observeSize) {
    this.observer?.observe(node);
    if (observeSize) this.resizeObserver?.observe(node, { box: 'border-box' });
  }

  setSizeObserved (node, observeSize) {
    const callbacks = this.callbacks.get(node);
    callbacks.observeSize = observeSize;
    if (observeSize) {
      this.resizeObserver?.observe(node, { box: 'border-box' });
    } else {
      this.resizeObserver?.unobserve(node);
    }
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
