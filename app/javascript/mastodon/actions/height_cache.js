import { SHOULD_AUTOBATCH } from '@reduxjs/toolkit';

export const HEIGHT_CACHE_SET = 'HEIGHT_CACHE_SET';
export const HEIGHT_CACHE_SET_MANY = 'HEIGHT_CACHE_SET_MANY';
export const HEIGHT_CACHE_CLEAR = 'HEIGHT_CACHE_CLEAR';

const pendingMeasurements = new WeakMap();

export function setHeight (key, id, height) {
  return (dispatch, getState) => {
    let measurements = pendingMeasurements.get(dispatch);
    if (!measurements) {
      if (getState().getIn(['height_cache', key, id]) === height) return;

      measurements = [];
      pendingMeasurements.set(dispatch, measurements);
      queueMicrotask(() => {
        if (pendingMeasurements.get(dispatch) !== measurements) return;
        pendingMeasurements.delete(dispatch);
        dispatch({
          type: HEIGHT_CACHE_SET_MANY,
          measurements,
          meta: { [SHOULD_AUTOBATCH]: true },
        });
      });
    }

    measurements.push({ key, id, height });
  };
}

export function clearHeight () {
  return (dispatch) => {
    pendingMeasurements.delete(dispatch);
    dispatch({ type: HEIGHT_CACHE_CLEAR });
  };
}
