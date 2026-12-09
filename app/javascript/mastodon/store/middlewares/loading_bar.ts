import {
  isAsyncThunkAction,
  isPending as isThunkActionPending,
  isFulfilled as isThunkActionFulfilled,
  isRejected as isThunkActionRejected,
  isAction,
  SHOULD_AUTOBATCH,
} from '@reduxjs/toolkit';
import type { Middleware, UnknownAction } from '@reduxjs/toolkit';

import { showLoading, hideLoading } from 'react-redux-loading-bar';

import type { RootState } from '..';

interface Config {
  promiseTypeSuffixes?: string[];
}

const defaultTypeSuffixes: Config['promiseTypeSuffixes'] = [
  'PENDING',
  'FULFILLED',
  'REJECTED',
];

interface ActionWithSkipLoading extends UnknownAction {
  skipLoading: boolean;
}

function isActionWithSkipLoading(
  action: unknown,
): action is ActionWithSkipLoading {
  return (
    isAction(action) &&
    'skipLoading' in action &&
    typeof action.skipLoading === 'boolean'
  );
}

export const loadingBarMiddleware = (
  config: Config = {},
): Middleware<{ skipLoading?: boolean }, RootState> => {
  const promiseTypeSuffixes = config.promiseTypeSuffixes ?? defaultTypeSuffixes;
  const [pending, fulfilled, rejected] = promiseTypeSuffixes;
  const isPendingType = new RegExp(`${pending}$`);
  const isFulfilledType = new RegExp(`${fulfilled}$`);
  const isRejectedType = new RegExp(`${rejected}$`);

  return ({ dispatch }) =>
    (next) =>
    (action) => {
      let isPending = false;
      let isFulfilled = false;
      let isRejected = false;

      if (
        isAsyncThunkAction(action) &&
        'useLoadingBar' in action.meta &&
        action.meta.useLoadingBar
      ) {
        if (isThunkActionPending(action)) isPending = true;
        else if (isThunkActionFulfilled(action)) isFulfilled = true;
        else if (isThunkActionRejected(action)) isRejected = true;
      } else if (
        isActionWithSkipLoading(action) &&
        !action.skipLoading &&
        typeof action.type === 'string'
      ) {
        if (isPendingType.test(action.type)) {
          isPending = true;
        } else if (isFulfilledType.test(action.type)) {
          isFulfilled = true;
        } else if (isRejectedType.test(action.type)) {
          isRejected = true;
        }
      }

      if (isPending || isFulfilled || isRejected) {
        // Reduce the loading counter now and let the lifecycle action notify
        // subscribers once the rest of the state has been updated.
        const loading = isPending ? showLoading() : hideLoading();
        dispatch({ ...loading, meta: { [SHOULD_AUTOBATCH]: true } });
      }

      return next(action);
    };
};
