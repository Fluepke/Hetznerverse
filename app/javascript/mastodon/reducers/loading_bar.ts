import {
  isAsyncThunkAction,
  isFulfilled,
  isPending,
  isRejected,
} from '@reduxjs/toolkit';
import type { Reducer } from '@reduxjs/toolkit';

import {
  hideLoading,
  loadingBarReducer as reduceLoadingBar,
  showLoading,
} from 'react-redux-loading-bar';

import { importStatusEntities } from '../actions/importer/status_entities';

type LoadingBarState = Record<string, number>;

const startLoading = showLoading();
const stopLoading = hideLoading();

export const loadingBarReducer: Reducer<LoadingBarState> = (state, action) => {
  if (
    isAsyncThunkAction(action) &&
    'useLoadingBar' in action.meta &&
    action.meta.useLoadingBar
  ) {
    if (isPending(action))
      return reduceLoadingBar(state, startLoading) as LoadingBarState;
    if (isFulfilled(action) || isRejected(action))
      return reduceLoadingBar(state, stopLoading) as LoadingBarState;
  } else if (action.skipLoading === false) {
    if (action.type.endsWith('REQUEST'))
      return reduceLoadingBar(state, startLoading) as LoadingBarState;
    if (action.type.endsWith('SUCCESS') || action.type.endsWith('FAIL'))
      return reduceLoadingBar(state, stopLoading) as LoadingBarState;
  } else if (
    importStatusEntities.match(action) &&
    action.payload.timelinePage?.isLoadingMore
  ) {
    return reduceLoadingBar(state, stopLoading) as LoadingBarState;
  }

  // Keep the loading bar library's explicit scoped show, hide and reset actions.
  return reduceLoadingBar(state, action) as LoadingBarState;
};
