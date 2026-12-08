import type { Reducer } from '@reduxjs/toolkit';
import { Map as ImmutableMap } from 'immutable';

import { isEqual } from 'lodash';

import {
  followAccountSuccess,
  unfollowAccountSuccess,
  revealAccount,
} from 'mastodon/actions/accounts_typed';
import { importAccounts } from 'mastodon/actions/importer/accounts';
import { importStatusEntities } from 'mastodon/actions/importer/status_entities';
import type { ApiAccountJSON } from 'mastodon/api_types/accounts';
import { me } from 'mastodon/initial_state';
import type { Account } from 'mastodon/models/account';
import { createAccountFromServerJSON } from 'mastodon/models/account';

const initialState = ImmutableMap<string, Account>();
// Local changes produce a new record and cannot match an older server snapshot.
const accountInputs = new WeakMap<Account, ApiAccountJSON>();

const normalizeAccounts = (
  state: typeof initialState,
  accounts: ApiAccountJSON[],
) =>
  state.withMutations((map) => {
    for (const account of accounts) {
      const previous = map.get(account.id);
      const previousInput = previous && accountInputs.get(previous);
      if (previousInput && isEqual(previousInput, account)) continue;

      const normalized = createAccountFromServerJSON(account, previous).set(
        'hidden',
        previous?.hidden === false ? false : account.limited || false,
      );
      accountInputs.set(normalized, account);
      map.set(account.id, normalized);
    }
  });

function getCurrentUser() {
  if (!me)
    throw new Error(
      'No current user (me) defined when calling `accountsReducer`',
    );

  return me;
}

export const accountsReducer: Reducer<typeof initialState> = (
  state = initialState,
  action,
) => {
  if (revealAccount.match(action))
    return state.setIn([action.payload.id, 'hidden'], false);
  else if (importAccounts.match(action) || importStatusEntities.match(action))
    return normalizeAccounts(state, action.payload.accounts);
  else if (
    followAccountSuccess.match(action) &&
    !action.payload.alreadyFollowing
  ) {
    return state
      .update(action.payload.relationship.id, (account) =>
        account?.update('followers_count', (n) => n + 1),
      )
      .update(getCurrentUser(), (account) =>
        account?.update('following_count', (n) => n + 1),
      );
  } else if (unfollowAccountSuccess.match(action))
    return state
      .update(action.payload.relationship.id, (account) =>
        account?.update('followers_count', (n) => Math.max(0, n - 1)),
      )
      .update(getCurrentUser(), (account) =>
        account?.update('following_count', (n) => Math.max(0, n - 1)),
      );
  else return state;
};
