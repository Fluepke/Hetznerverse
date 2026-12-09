// Wrapper for IntersectionObserver in order to make working with it
// a bit easier. We also follow this performance advice:
// "If you need to observe multiple elements, it is both possible and
// advised to observe multiple elements using the same IntersectionObserver
// instance by calling observe() multiple times."
// https://developers.google.com/web/updates/2016/04/intersectionobserver

const OFFSCREEN_GRACE_MS = 250;

class IntersectionObserverWrapper {

  callbacks = new Map();
  observer = null;
  resizeObserver = null;
  hideTimers = new Set();

  connect (options) {
    const onIntersection = (entries) => {
      let deferredHides;
      let timer = null;
      const deferHide = (hide) => {
        deferredHides ??= new Set();
        deferredHides.add(hide);
        return () => {
          deferredHides.delete(hide);
          if (timer !== null && deferredHides.size === 0) {
            clearTimeout(timer);
            this.hideTimers.delete(timer);
            timer = null;
          }
        };
      };

      for (const entry of entries) {
        this.callbacks.get(entry.target)?.onIntersection(entry, deferHide);
      }

      // Posts leaving in the same observer delivery share one grace-period timer.
      if (deferredHides?.size > 0) {
        timer = setTimeout(() => {
          this.hideTimers.delete(timer);
          timer = null;
          for (const hide of deferredHides) hide();
          deferredHides.clear();
        }, OFFSCREEN_GRACE_MS);
        this.hideTimers.add(timer);
      }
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
    for (const timer of this.hideTimers) clearTimeout(timer);
    this.hideTimers.clear();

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
