import type { LocationBase, ScrollPosition } from 'scroll-behavior';

const STATE_KEY_PREFIX = '@@scroll|';
const SAVE_INTERVAL_MS = 200;

interface LocationBaseWithKey extends LocationBase {
  key?: string;
}

/**
 * This module is part of our port of https://github.com/ytase/react-router-scroll/
 * and handles storing scroll positions in SessionStorage.
 * Stored positions (`[x, y]`) are keyed by the location key and an optional
 * `scrollKey` that's used for to track separately scrollable elements other
 * than the document body.
 */

export class SessionStorage {
  private pending = new Map<string, ScrollPosition>();
  private flushHandle: ReturnType<typeof setTimeout> | null = null;

  read(
    location: LocationBaseWithKey,
    key: string | null,
  ): ScrollPosition | null {
    const stateKey = this.getStateKey(location, key);
    const pending = this.pending.get(stateKey);
    if (pending) return [...pending];

    try {
      const value = sessionStorage.getItem(stateKey);
      return value ? (JSON.parse(value) as ScrollPosition) : null;
    } catch {
      return null;
    }
  }

  save(
    location: LocationBaseWithKey,
    key: string | null,
    value: ScrollPosition,
  ) {
    const stateKey = this.getStateKey(location, key);
    this.pending.set(stateKey, value);
    this.flushHandle ??= setTimeout(this.flush, SAVE_INTERVAL_MS);
  }

  flush = () => {
    if (this.flushHandle !== null) {
      clearTimeout(this.flushHandle);
      this.flushHandle = null;
    }

    // Keep the latest position per key without writing storage every frame.
    for (const [stateKey, value] of this.pending) {
      try {
        sessionStorage.setItem(stateKey, JSON.stringify(value));
      } catch {}
    }
    this.pending.clear();
  };

  getStateKey(location: LocationBaseWithKey, key: string | null) {
    const locationKey = location.key;
    const stateKeyBase = `${STATE_KEY_PREFIX}${locationKey}`;
    return key == null ? stateKeyBase : `${stateKeyBase}|${key}`;
  }
}
