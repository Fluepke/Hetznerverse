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
  intersecting = null;
  hideBatches = new Set();

  connect (options, trackIntersections) {
    const intersecting = trackIntersections ? new Set() : null;
    this.intersecting = intersecting;
    const onIntersection = (entries) => {
      const batch = { callbacks: null, timer: null };

      for (const entry of entries) {
        const callbacks = this.callbacks.get(entry.target);
        if (!callbacks) continue;

        if (entry.isIntersecting) intersecting?.add(entry.target);
        else intersecting?.delete(entry.target);
        callbacks.onIntersection(entry, batch);
      }

      // Posts leaving in the same observer delivery share one grace-period timer.
      if (batch.callbacks?.size > 0) {
        batch.timer = setTimeout(() => {
          this.hideBatches.delete(batch);
          batch.timer = null;
          for (const hide of batch.callbacks) hide();
          batch.callbacks.clear();
        }, OFFSCREEN_GRACE_MS);
        this.hideBatches.add(batch);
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

  deferHide (batch, hide) {
    batch.callbacks ??= new Set();
    batch.callbacks.add(hide);
  }

  cancelHide (batch, hide) {
    batch.callbacks.delete(hide);
    if (batch.timer !== null && batch.callbacks.size === 0) {
      clearTimeout(batch.timer);
      batch.timer = null;
      this.hideBatches.delete(batch);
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
    this.intersecting?.delete(node);
    this.observer?.unobserve(node);
    this.resizeObserver?.unobserve(node);
  }

  disconnect () {
    for (const batch of this.hideBatches) {
      clearTimeout(batch.timer);
      batch.timer = null;
      batch.callbacks.clear();
    }
    this.hideBatches.clear();
    this.intersecting = null;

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
