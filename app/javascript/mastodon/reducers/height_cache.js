import { Map as ImmutableMap } from 'immutable';

import { HEIGHT_CACHE_SET, HEIGHT_CACHE_SET_MANY, HEIGHT_CACHE_CLEAR } from '../actions/height_cache';

const initialState = ImmutableMap();

const setHeight = (state, key, id, height) => {
  return state.update(key, ImmutableMap(), map => map.set(id, height));
};

const clearHeights = () => {
  return ImmutableMap();
};

export default function statuses(state = initialState, action) {
  switch(action.type) {
  case HEIGHT_CACHE_SET:
    return setHeight(state, action.key, action.id, action.height);
  case HEIGHT_CACHE_SET_MANY: {
    const feeds = new Map();
    for (const { key, id, height } of action.measurements) {
      let feed = feeds.get(key);
      if (!feed) {
        // Keep one transient copy per feed until all measurements are applied.
        feed = state.get(key, initialState).asMutable();
        feeds.set(key, feed);
      }
      feed.set(id, height);
    }

    return state.withMutations(map => {
      for (const [key, feed] of feeds) {
        if (feed.wasAltered()) map.set(key, feed.asImmutable());
      }
    });
  }
  case HEIGHT_CACHE_CLEAR:
    return clearHeights();
  default:
    return state;
  }
}
