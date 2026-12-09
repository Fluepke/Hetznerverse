// Wrapper for IntersectionObserver in order to make working with it
// a bit easier. We also follow this performance advice:
// "If you need to observe multiple elements, it is both possible and
// advised to observe multiple elements using the same IntersectionObserver
// instance by calling observe() multiple times."
// https://developers.google.com/web/updates/2016/04/intersectionobserver

import { observeResize, unobserveResize } from '../../../utils/observe_resize';

const OFFSCREEN_GRACE_MS = 250;
const borderBox = { box: 'border-box' };

class IntersectionObserverWrapper {

  callbacks = new Map();
  observer = null;
  intersecting = null;
  hideBatches = new Set();

  connect (options, trackIntersections) {
    this.scrollRoot = options.root;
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

    for (const [node, { observeSize }] of this.callbacks) {
      this.observeNode(node, observeSize);
    }
  }

  deferHide (batch, hide) {
    batch.callbacks ??= new Set();
    batch.callbacks.add(hide);
  }

  captureScrollOffset () {
    const root = this.scrollRoot;
    if (!root || this.pendingScrollSnapshot) return;

    // Hide callbacks can replace several articles in one React commit.
    const top = root.scrollTop;
    const snapshot = { top, height: top ? root.scrollHeight : null };
    this.pendingScrollSnapshot = snapshot;
    queueMicrotask(() => {
      if (this.pendingScrollSnapshot !== snapshot) return;
      this.pendingScrollSnapshot = null;
      // Replacing rendered contents at the same height should not move the column.
      if (snapshot.top && root.scrollTop !== snapshot.top && root.scrollHeight === snapshot.height) {
        root.scrollTop = snapshot.top;
      }
    });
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
    if (!this.observer) return;
    this.observer.observe(node);
    if (observeSize) observeResize(node, this.handleResize, borderBox);
  }

  handleResize = (entry) => {
    const height = entry.borderBoxSize?.[0]?.blockSize;
    if (height > 0) {
      const callbacks = this.callbacks.get(entry.target);
      if (callbacks?.observeSize) callbacks.onResize(height);
    }
  };

  setSizeObserved (node, observeSize) {
    const callbacks = this.callbacks.get(node);
    callbacks.observeSize = observeSize;
    if (!this.observer) return;

    if (observeSize) {
      observeResize(node, this.handleResize, borderBox);
    } else {
      unobserveResize(node);
    }
  }

  isObserved (node) {
    return this.callbacks.has(node);
  }

  unobserve (node) {
    if (this.callbacks.get(node)?.observeSize) unobserveResize(node);
    this.callbacks.delete(node);
    this.intersecting?.delete(node);
    this.observer?.unobserve(node);
  }

  disconnect () {
    this.scrollRoot = null;
    this.pendingScrollSnapshot = null;
    for (const batch of this.hideBatches) {
      clearTimeout(batch.timer);
      batch.timer = null;
      batch.callbacks.clear();
    }
    this.hideBatches.clear();
    this.intersecting = null;

    if (this.observer) {
      for (const [node, { observeSize }] of this.callbacks) {
        if (observeSize) unobserveResize(node);
      }
      this.callbacks.clear();
      this.observer.disconnect();
      this.observer = null;
    }
  }

}

export default IntersectionObserverWrapper;
