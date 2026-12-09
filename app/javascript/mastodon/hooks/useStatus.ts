import { useEffect } from 'react';

import { fetchAccount } from '../actions/accounts';
import { fetchStatus } from '../actions/statuses';
import { selectPlainAccount } from '../selectors/accounts';
import {
  selectAccountStatus,
  selectExpandedStatus,
  selectPlainStatus,
} from '../selectors/statuses';
import type { RootState } from '../store';
import { useAppDispatch, useAppSelector } from '../store';

type IdType = string | null | undefined;
type FetchArg = boolean | 'force';

type StatusResult =
  | ReturnType<typeof selectPlainStatus>
  | ReturnType<typeof selectAccountStatus>
  | ReturnType<typeof selectExpandedStatus>;

type FetchSelection<T> = readonly [
  data: T,
  status: ReturnType<typeof selectPlainStatus>,
  account: ReturnType<typeof selectPlainAccount>,
  reblog: ReturnType<typeof selectPlainStatus>,
];

function useStatusSelection<T extends StatusResult>(
  id: IdType,
  fetch: FetchArg,
  selectStatus: (state: RootState, id: IdType) => T,
  {
    withAccount,
    withReblog,
  }: { withAccount?: boolean; withReblog?: boolean } = {},
): T {
  const fetchId = fetch && id;
  const forceFetch = fetch === 'force';
  const [data, status, account, reblog] = useAppSelector<
    RootState,
    FetchSelection<T>
  >(
    (state) => {
      const data = selectStatus(state, id);
      // Store-only callers need neither the related fetch data nor extra subscriptions.
      if (!fetchId) return [data, null, null, null];

      const status = selectPlainStatus(state, fetchId);
      const account =
        withAccount && status?.account
          ? selectPlainAccount(state, status.account)
          : null;
      const reblog =
        withReblog && status?.reblog
          ? selectPlainStatus(state, status.reblog)
          : null;
      return [data, status, account, reblog];
    },
    (left, right) =>
      left[0] === right[0] &&
      left[1] === right[1] &&
      left[2] === right[2] &&
      left[3] === right[3],
  );
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (!fetchId) return;

    if (!status) {
      dispatch(fetchStatus(fetchId, { forceFetch }));
    } else if (withAccount && status.account && !account) {
      dispatch(fetchAccount(status.account));
    } else if (withReblog && status.reblog && !reblog) {
      dispatch(fetchStatus(status.reblog, { forceFetch }));
    }
  }, [
    account,
    dispatch,
    fetchId,
    forceFetch,
    reblog,
    status,
    withAccount,
    withReblog,
  ]);

  return data;
}

export function useStatus(id: IdType, fetch: FetchArg = false) {
  return useStatusSelection(id, fetch, selectPlainStatus);
}

/** Gets status with full account information, fetching missing data if enabled. */
export function useAccountStatus(id: IdType, fetch: FetchArg = false) {
  return useStatusSelection(id, fetch, selectAccountStatus, {
    withAccount: true,
  });
}

/** Adds reblog status and account information to standard Status */
export function useExpandedStatus(id: IdType, fetch: FetchArg = false) {
  return useStatusSelection(id, fetch, selectExpandedStatus, {
    withAccount: true,
    withReblog: true,
  });
}

const selectNoStatus = () => null;

export function useStatusFetch(
  id: IdType | false,
  {
    withAccount,
    withReblog,
    force,
  }: { withAccount?: boolean; withReblog?: boolean; force?: boolean } = {},
) {
  useStatusSelection(id || null, force ? 'force' : true, selectNoStatus, {
    withAccount,
    withReblog,
  });
}
