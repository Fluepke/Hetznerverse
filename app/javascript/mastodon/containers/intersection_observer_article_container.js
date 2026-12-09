import PropTypes from 'prop-types';
import { createElement, memo, useCallback, useSyncExternalStore } from 'react';

import { weakMapMemoize } from '@reduxjs/toolkit';
import { useStore } from 'react-redux';

import { setHeight } from '../actions/height_cache';
import IntersectionObserverArticle from '../components/scrollable_list/intersection_observer_article';

// All tracked articles in a store share one Redux subscription.
const getHeightSubscription = weakMapMemoize((store) => {
  const feeds = new Map();
  let heightCache;
  let unsubscribe;

  const notifyFeeds = () => {
    const next = store.getState().height_cache;
    if (next === heightCache) return;

    const previous = heightCache;
    heightCache = next;
    for (const [key, articles] of feeds) {
      const previousFeed = previous.get(key);
      const nextFeed = next.get(key);
      if (previousFeed === nextFeed) continue;

      for (const [id, listeners] of articles) {
        if (previousFeed?.get(id) === nextFeed?.get(id)) continue;
        for (const listener of listeners) listener();
      }
    }
  };

  return (key, id, listener) => {
    let articles = feeds.get(key);
    if (!articles) {
      articles = new Map();
      feeds.set(key, articles);
    }

    let listeners = articles.get(id);
    if (!listeners) {
      listeners = new Set();
      articles.set(id, listeners);
    }
    listeners.add(listener);

    if (!unsubscribe) {
      heightCache = store.getState().height_cache;
      unsubscribe = store.subscribe(notifyFeeds);
    }

    return () => {
      listeners.delete(listener);
      if (!listeners.size) articles.delete(id);
      if (!articles.size) feeds.delete(key);
      if (!feeds.size) {
        unsubscribe();
        unsubscribe = undefined;
        heightCache = undefined;
      }
    };
  };
});

function IntersectionObserverArticleContainer(props) {
  const { id, saveHeightKey } = props;
  const store = useStore();
  const subscribe = useCallback(
    (listener) => getHeightSubscription(store)(saveHeightKey, id, listener),
    [store, saveHeightKey, id],
  );
  const getSnapshot = useCallback(
    () => store.getState().height_cache.get(saveHeightKey)?.get(id),
    [store, saveHeightKey, id],
  );
  const onHeightChange = useCallback(
    (key, id, height) => store.dispatch(setHeight(key, id, height)),
    [store],
  );
  const cachedHeight = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return createElement(IntersectionObserverArticle, {
    ...props,
    cachedHeight,
    onHeightChange,
  });
}

IntersectionObserverArticleContainer.propTypes = {
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  saveHeightKey: PropTypes.string.isRequired,
};

export default memo(IntersectionObserverArticleContainer);
