import { fromJS } from 'immutable';
import type { RecordOf } from 'immutable';

import { reducerWithInitialState } from '@/mastodon/reducers';
import type { RootState } from '@/mastodon/store';

import { selectStatusConditions, selectStatusIntentAllowed } from './statuses';

const reducer = reducerWithInitialState({
  meta: fromJS({ me: 'reader' }),
  accounts: fromJS({ author: { acct: 'author', username: 'author' } }),
  statuses: fromJS({
    post: {
      id: 'post',
      account: 'author',
      quote: { quoted_status: 'quoted' },
      visibility: 'public',
      reblogged: false,
    },
    quoted: { id: 'quoted', account: 'reader' },
  }),
});

const state = reducer(undefined, { type: 'init' }) as RecordOf<RootState>;

describe('status interaction permissions', () => {
  it('updates when the quoted post owner or viewer changes', () => {
    expect(selectStatusIntentAllowed(state, 'post', 'revokeQuote')).toBe(true);

    const newOwner = state.setIn(['statuses', 'quoted', 'account'], 'other');
    expect(selectStatusIntentAllowed(newOwner, 'post', 'revokeQuote')).toBe(
      false,
    );

    const newViewer = state.setIn(['meta', 'me'], 'other');
    expect(selectStatusIntentAllowed(newViewer, 'post', 'revokeQuote')).toBe(
      false,
    );
  });

  it('updates embed permission when an author becomes remote', () => {
    expect(selectStatusIntentAllowed(state, 'post', 'embed')).toBe(true);

    const remote = state.setIn(
      ['accounts', 'author', 'acct'],
      'author@example.net',
    );
    expect(selectStatusIntentAllowed(remote, 'post', 'embed')).toBe(false);
  });

  it('keeps the previous conditions after an unrelated height measurement', () => {
    const measured = state.setIn(['height_cache', 'home', 'post'], 240);
    expect(selectStatusConditions(measured, 'post')).toBe(
      selectStatusConditions(state, 'post'),
    );
  });
});
