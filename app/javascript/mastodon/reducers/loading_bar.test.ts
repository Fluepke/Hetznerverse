import { configureStore } from '@reduxjs/toolkit';
import type { UnknownAction } from '@reduxjs/toolkit';

import {
  hideLoading,
  resetLoading,
  showLoading,
} from 'react-redux-loading-bar';

import { rootReducer } from './index';

function setup() {
  const reductions: string[] = [];
  const reducer: typeof rootReducer = (state, action: UnknownAction) => {
    reductions.push(action.type);
    return rootReducer(state, action);
  };
  const store = configureStore({
    reducer,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
        immutableCheck: false,
      }),
    enhancers: (getDefaultEnhancers) =>
      getDefaultEnhancers({ autoBatch: { type: 'tick' } }),
  });
  const counters: number[] = [];
  store.subscribe(() => {
    counters.push(store.getState().loadingBar.default ?? 0);
  });
  reductions.length = 0;
  return { store, counters, reductions };
}

describe('loading bar reducer', () => {
  it('reduces and notifies once per lifecycle action for concurrent requests', async () => {
    const { store, counters, reductions } = setup();

    store.dispatch({ type: 'FIRST_REQUEST', skipLoading: false });
    store.dispatch({ type: 'SECOND_REQUEST', skipLoading: false });
    store.dispatch({ type: 'FIRST_SUCCESS', skipLoading: false });
    store.dispatch({ type: 'SECOND_FAIL', skipLoading: false });
    await Promise.resolve();

    expect(counters).toEqual([1, 2, 1, 0]);
    expect(reductions).toEqual([
      'FIRST_REQUEST',
      'SECOND_REQUEST',
      'FIRST_SUCCESS',
      'SECOND_FAIL',
    ]);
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

  it('handles explicit loading actions for a separate scope', () => {
    const { store, counters } = setup();

    store.dispatch(showLoading('other'));
    store.dispatch(showLoading('other'));
    store.dispatch(hideLoading('other'));
    expect(store.getState().loadingBar.other).toBe(1);
    store.dispatch(resetLoading('other'));

    expect(store.getState().loadingBar.other).toBe(0);
    expect(counters).toEqual([0, 0, 0, 0]);
  });
});
