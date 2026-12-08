import { SHOULD_AUTOBATCH } from '@reduxjs/toolkit';

export const HEIGHT_CACHE_SET = 'HEIGHT_CACHE_SET';
export const HEIGHT_CACHE_CLEAR = 'HEIGHT_CACHE_CLEAR';

export function setHeight (key, id, height) {
  return {
    type: HEIGHT_CACHE_SET,
    key,
    id,
    height,
    // Measure multiple articles without notifying every store subscriber for each one.
    meta: { [SHOULD_AUTOBATCH]: true },
  };
}

export function clearHeight () {
  return {
    type: HEIGHT_CACHE_CLEAR,
  };
}
