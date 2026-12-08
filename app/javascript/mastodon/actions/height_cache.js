export const HEIGHT_CACHE_SET = 'HEIGHT_CACHE_SET';
export const HEIGHT_CACHE_CLEAR = 'HEIGHT_CACHE_CLEAR';

export function setHeight (key, id, height) {
  return (dispatch, getState) => {
    if (getState().getIn(['height_cache', key, id]) !== height) {
      dispatch({ type: HEIGHT_CACHE_SET, key, id, height });
    }
  };
}

export function clearHeight () {
  return {
    type: HEIGHT_CACHE_CLEAR,
  };
}
