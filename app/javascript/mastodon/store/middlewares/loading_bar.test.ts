import { configureStore } from '@reduxjs/toolkit';

import { rootReducer } from '@/mastodon/reducers';

import { loadingBarMiddleware } from './loading_bar';

function setup() {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
        immutableCheck: false,
      }).concat(
        loadingBarMiddleware({
          promiseTypeSuffixes: ['REQUEST', 'SUCCESS', 'FAIL'],
        }),
      ),
    enhancers: (getDefaultEnhancers) =>
      getDefaultEnhancers({ autoBatch: { type: 'tick' } }),
  });
  const counters: number[] = [];
  store.subscribe(() => {
    const loadingBar = store.getState().loadingBar as { default?: number };
    counters.push(loadingBar.default ?? 0);
  });
  return { store, counters };
}

describe('loading bar middleware', () => {
  it('notifies once per lifecycle action for concurrent requests', async () => {
    const { store, counters } = setup();

    store.dispatch({ type: 'FIRST_REQUEST', skipLoading: false });
    store.dispatch({ type: 'SECOND_REQUEST', skipLoading: false });
    store.dispatch({ type: 'FIRST_SUCCESS', skipLoading: false });
    store.dispatch({ type: 'SECOND_FAIL', skipLoading: false });
    await Promise.resolve();

    expect(counters).toEqual([1, 2, 1, 0]);
  });

  it('honors opt-in metadata for async thunks and skipLoading for legacy actions', async () => {
    const { store, counters } = setup();

    store.dispatch({ type: 'SKIPPED_REQUEST', skipLoading: true });
    store.dispatch({
      type: 'example/pending',
      meta: {
        requestId: 'example',
        requestStatus: 'pending',
        useLoadingBar: true,
      },
    });
    store.dispatch({
      type: 'example/fulfilled',
      meta: {
        requestId: 'example',
        requestStatus: 'fulfilled',
        useLoadingBar: true,
      },
    });
    await Promise.resolve();

    expect(counters).toEqual([0, 1, 0]);
  });
});
