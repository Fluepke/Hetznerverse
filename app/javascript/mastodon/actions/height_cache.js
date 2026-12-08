import { SHOULD_AUTOBATCH } from '@reduxjs/toolkit';

export const HEIGHT_CACHE_SET = 'HEIGHT_CACHE_SET';
export const HEIGHT_CACHE_CLEAR = 'HEIGHT_CACHE_CLEAR';

export function setHeight (key, id, height) {
  return (dispatch, getState) => {
    if (getState().getIn(['height_cache', key, id]) !== height) {
      // Apply each measurement immediately and batch the subscriber notifications.
      dispatch({ type: HEIGHT_CACHE_SET, key, id, height, meta: { [SHOULD_AUTOBATCH]: true } });
    }
  };
}

export function clearHeight () {
  return {
    type: HEIGHT_CACHE_CLEAR,
  };
}
