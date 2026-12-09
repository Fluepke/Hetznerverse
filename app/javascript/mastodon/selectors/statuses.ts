import { weakMapMemoize } from '@reduxjs/toolkit';
import type { OrderedSet as ImmutableOrderedSet } from 'immutable';

import type { StatusInteractionIntent } from '@/mastodon/actions/interactions_typed';
import type { StatusContextType } from '@/mastodon/components/status/types';
import type { AccountShapeFull } from '@/mastodon/models/account';
import type {
  AccountStatusShape,
  ExpandedStatusShape,
  Status,
  StatusShape,
} from '@/mastodon/models/status';
import type { RootState } from '@/mastodon/store';
import { createAppSelector } from '@/mastodon/store/typed_functions';

import { getPlainAccount, selectIsAccountLocal } from './accounts';
import { selectStatusFilters } from './filters';

export const getStatusList = createAppSelector(
  [
    (state, type: 'favourites' | 'bookmarks' | 'pins' | 'trending') =>
      state.status_lists.getIn([type, 'items']) as ImmutableOrderedSet<string>,
  ],
  (items) => items.toList(),
);

const getPlainStatus = weakMapMemoize((status?: Status) => {
  // Check for statuses that are just `{isLoading: true}`.
  if (!status?.get('id')) return null;

  return status.toJS() as unknown as StatusShape;
});

export const selectPlainStatus = (state: RootState, statusId?: string | null) =>
  getPlainStatus(state.statuses.get(statusId ?? ''));

const joinAccount = weakMapMemoize(
  (status: StatusShape, account: AccountShapeFull): AccountStatusShape => ({
    ...status,
    account,
  }),
);

// The status and account tables can stay unchanged across many Redux updates.
const getAccountStatus = weakMapMemoize(
  (
    statuses: RootState['statuses'],
    accounts: RootState['accounts'],
    statusId?: string | null,
  ) => {
    const status = getPlainStatus(statuses.get(statusId ?? ''));
    if (!status || typeof status.account !== 'string') return null;

    const account = getPlainAccount(accounts.get(status.account));
    return account ? joinAccount(status, account) : null;
  },
);

export const selectAccountStatus = (
  state: RootState,
  statusId?: string | null,
) => getAccountStatus(state.statuses, state.accounts, statusId);

const joinReblog = weakMapMemoize(
  (
    status: AccountStatusShape,
    reblog?: AccountStatusShape,
  ): ExpandedStatusShape => ({
    ...status,
    reblog,
  }),
);

const getExpandedStatus = weakMapMemoize(
  (
    statuses: RootState['statuses'],
    accounts: RootState['accounts'],
    statusId?: string | null,
  ) => {
    const status = getAccountStatus(statuses, accounts, statusId);
    if (!status) return null;

    const reblog =
      typeof status.reblog === 'string'
        ? getAccountStatus(statuses, accounts, status.reblog)
        : null;
    return joinReblog(status, reblog ?? undefined);
  },
);

export const selectExpandedStatus = (
  state: RootState,
  statusId?: string | null,
) => getExpandedStatus(state.statuses, state.accounts, statusId);

export const getStatusLoadingState = weakMapMemoize(
  (
    status: ExpandedStatusShape | null,
    filterAction: ReturnType<typeof selectStatusFilters>['filterAction'],
  ) => {
    if (!status) {
      return { state: 'not-found', status: null } as const;
    }

    if (status.isLoading && !status.id) {
      return { state: 'loading', status: null } as const;
    }

    if (filterAction === 'hide') {
      return { state: 'filtered', status: null } as const;
    }

    // Fetching means we're refreshing data, but already the status object in Redux.
    // We put this after checking the filter action so we don't accidentally return the status.
    if (status.isLoading && status.id) {
      return { state: 'fetching', status } as const;
    }

    return { state: 'loaded', status } as const;
  },
);

export function selectStatusLoadingState(
  state: RootState,
  statusId?: string | null,
  contextType?: StatusContextType,
) {
  return getStatusLoadingState(
    selectExpandedStatus(state, statusId ?? undefined),
    selectStatusFilters(state, statusId, contextType).filterAction,
  );
}

export const selectStatusConditions = createAppSelector(
  [
    selectPlainStatus,
    (state) => state.meta.get('me', null) as string | null,
    (state, statusId: string) =>
      state.statuses.getIn([
        state.statuses.getIn([statusId, 'quote', 'quoted_status']),
        'account',
      ]) as string | undefined | null,
    (state, statusId: string) =>
      selectIsAccountLocal(
        state,
        state.statuses.getIn([statusId, 'account']) as string,
      ),
  ],
  (status, userId, quotedAccountId, isLocal) => {
    const isPublic =
      !!status && ['public', 'unlisted'].includes(status.visibility);
    const isMine = status?.account === userId;
    const isMineAndPrivate =
      userId === status?.account && status.visibility === 'private';
    const quoteApproval = status?.quote_approval?.current_user;
    return {
      isPublic,
      isLocal,
      isLoggedIn: !!userId,
      isMine,
      isNotMine: !isMine,
      isQuoted: !!status && !!userId && quotedAccountId === userId,
      isNotDirect: !!status && status.visibility !== 'direct',
      isPrivateReblog:
        userId === status?.account && status.visibility === 'private',
      isBoosted: status?.reblogged ?? false,
      isBoostingAllowed: isPublic || isMineAndPrivate,
      isQuoteAutomaticallyAccepted:
        quoteApproval === 'automatic' && (isPublic || isMineAndPrivate),
      isQuoteManuallyAccepted:
        quoteApproval === 'manual' && (isPublic || isMineAndPrivate),
      isQuoteFollowersOnly:
        status?.quote_approval?.automatic[0] === 'followers' ||
        status?.quote_approval?.manual[0] === 'followers',
    };
  },
);
export type StatusConditions = ReturnType<typeof selectStatusConditions>;

export const selectStatusInteractions = createAppSelector(
  [(_, statusId: string) => statusId, selectStatusConditions],
  (statusId, conditionals) => {
    function addAllowed(conditions: Partial<typeof conditionals>) {
      return {
        ...conditions,
        allowed: Object.values(conditions).every(Boolean),
      };
    }

    const {
      isLoggedIn,
      isMine,
      isNotMine,
      isPublic,
      isLocal,
      isQuoted,
      isNotDirect,
    } = conditionals;

    const interactions: Record<
      StatusInteractionIntent,
      Partial<typeof conditionals> & { allowed: boolean }
    > = {
      bookmark: addAllowed({ isLoggedIn }),
      copy: addAllowed({}),
      delete: addAllowed({ isMine }),
      edit: addAllowed({ isMine }),
      embed: addAllowed({ isPublic, isLocal }),
      favourite: addAllowed({ isLoggedIn }),
      filter: addAllowed({ isLoggedIn, isNotMine }),
      mute: addAllowed({ isLoggedIn }),
      pin: addAllowed({ isMine, isNotDirect }),
      quote: addAllowed({ isLoggedIn }),
      reblog: addAllowed({ isLoggedIn }),
      redraft: addAllowed({ isMine }),
      reply: addAllowed({ isLoggedIn }),
      report: addAllowed({ isLoggedIn, isNotMine }),
      revokeQuote: addAllowed({ isQuoted, isNotMine }),
      translate: addAllowed({ isLoggedIn }),
    };

    return {
      statusId,
      ...interactions,
    };
  },
);
export type StatusInteractions = ReturnType<typeof selectStatusInteractions>;

export const selectStatusInteractionsAllowed = createAppSelector(
  [selectStatusInteractions],
  ({ statusId, ...interactions }) => ({
    statusId,
    ...(Object.fromEntries(
      Object.entries(interactions).map(([key, { allowed }]) => [key, allowed]),
    ) as Record<StatusInteractionIntent, boolean>),
  }),
);
export type StatusInteractionsAllowed = ReturnType<
  typeof selectStatusInteractionsAllowed
>;

export const selectStatusIntentAllowed = createAppSelector(
  [
    selectStatusInteractions,
    (_state, _statusId: string, intent: StatusInteractionIntent) => intent,
  ],
  (allowedInteractions, intent) => allowedInteractions[intent].allowed,
);

export const selectPictureInPicture = createAppSelector(
  [
    (state, statusId: string) =>
      state.picture_in_picture.type !== null &&
      state.picture_in_picture.statusId === statusId,
    (state) => state.meta.get('layout') !== 'mobile',
  ],
  (inUse, available) => ({
    inUse: inUse && available,
    available,
  }),
);
