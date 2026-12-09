/* global describe, expect, test */

import { configureStore } from '@reduxjs/toolkit';
import { Map } from 'immutable';

import heightCache from '../reducers/height_cache';

import { clearHeight, setHeight } from './height_cache';

describe('height measurements', () => {
  test('a cache clear discards queued measurements but accepts newer ones', async () => {
    const store = configureStore({
      reducer: (state, action) =>
        Map({ height_cache: heightCache(state?.get('height_cache'), action) }),
    });

    store.dispatch(setHeight('home', 'old', 100));
    await Promise.resolve();
    expect(store.getState().getIn(['height_cache', 'home', 'old'])).toBe(100);

    store.dispatch(setHeight('home', 'stale', 120));
    store.dispatch(clearHeight());
    expect(store.getState().get('height_cache').size).toBe(0);

    store.dispatch(setHeight('home', 'new', 130));
    store.dispatch(setHeight('home', 'new', 140));
    store.dispatch(setHeight('notifications', 'new', 180));
    await Promise.resolve();

    expect(store.getState().get('height_cache').toJS()).toEqual({
      home: { new: 140 },
      notifications: { new: 180 },
    });
  });
});
