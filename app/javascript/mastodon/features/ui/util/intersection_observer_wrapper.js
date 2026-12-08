// Wrapper for IntersectionObserver in order to make working with it
// a bit easier. We also follow this performance advice:
// "If you need to observe multiple elements, it is both possible and
// advised to observe multiple elements using the same IntersectionObserver
// instance by calling observe() multiple times."
// https://developers.google.com/web/updates/2016/04/intersectionobserver

class IntersectionObserverWrapper {

  callbacks = {};
  observerBacklog = [];
  observer = null;
  resizeObserver = null;

  connect (options) {
    const onIntersection = (entries) => {
      entries.forEach(entry => {
        const id = entry.target.getAttribute('data-id');
        this.callbacks[id]?.onIntersection(entry);
      });
    };

    this.observer = new IntersectionObserver(onIntersection, options);
    this.resizeObserver = new ResizeObserver((entries) => {
      entries.forEach((entry) => {
        const id = entry.target.getAttribute('data-id');
        const height = entry.borderBoxSize?.[0]?.blockSize;
        if (height > 0) {
          this.callbacks[id]?.onResize(height);
        }
      });
    });

    this.observerBacklog.forEach(([ id, node, onIntersection, onResize ]) => {
      this.observe(id, node, onIntersection, onResize);
    });
    this.observerBacklog = [];
  }

  observe (id, node, onIntersection, onResize) {
    if (!this.observer) {
      this.observerBacklog.push([ id, node, onIntersection, onResize ]);
    } else {
      this.callbacks[id] = { onIntersection, onResize };
      this.observer.observe(node);
      this.resizeObserver.observe(node, { box: 'border-box' });
    }
  }

  unobserve (id, node) {
    if (this.observer) {
      delete this.callbacks[id];
      this.observer.unobserve(node);
      this.resizeObserver.unobserve(node);
    }
  }

  disconnect () {
    if (this.observer) {
      this.callbacks = {};
      this.observer.disconnect();
      this.resizeObserver.disconnect();
      this.observer = null;
      this.resizeObserver = null;
    }
  }

}

export default IntersectionObserverWrapper;
