import { weakMapMemoize } from '@reduxjs/toolkit';
import { connect } from 'react-redux';

import { setHeight } from '../actions/height_cache';
import IntersectionObserverArticle from '../components/scrollable_list/intersection_observer_article';

// All articles in a list share the lookup for that feed's height map.
const getFeedHeights = weakMapMemoize((cache, key) => cache.get(key));

const mapStateToProps = (state, { saveHeightKey, id }) => ({
  cachedHeight: saveHeightKey
    ? getFeedHeights(state.height_cache, saveHeightKey)?.get(id)
    : undefined,
});

const mapDispatchToProps = (dispatch) => ({

  onHeightChange (key, id, height) {
    dispatch(setHeight(key, id, height));
  },

});

export default connect(mapStateToProps, mapDispatchToProps, null, {
  areStatesEqual: (next, previous, { saveHeightKey }) => {
    const nextCache = next.height_cache;
    const previousCache = previous.height_cache;
    return !saveHeightKey || nextCache === previousCache ||
      getFeedHeights(nextCache, saveHeightKey) === getFeedHeights(previousCache, saveHeightKey);
  },
})(IntersectionObserverArticle);
