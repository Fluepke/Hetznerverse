import { fromJS } from 'immutable';

import { reducerWithInitialState } from '@/mastodon/reducers';

import { selectMediaFilters, selectStatusFilters } from './filters';
import { selectStatusLoadingState } from './statuses';

const filter = {
  id: 'hide',
  title: 'Hide this topic',
  context: ['home', 'thread'],
  expires_at: null,
  filter_action: 'hide',
};

const reducer = reducerWithInitialState({
  accounts: fromJS({ author: { acct: 'author' } }),
  statuses: fromJS({
    post: {
      id: 'post',
      account: 'author',
      filtered: [{ filter: 'hide' }, { filter: 'blur' }],
    },
  }),
  filters: fromJS({
    hide: filter,
    blur: {
      ...filter,
      id: 'blur',
      title: 'Blur this media',
      filter_action: 'blur',
    },
  }),
});
const state = reducer(undefined, { type: 'init' });

describe('status filters by context', () => {
  it('reuses the empty result across posts and applies filters as they arrive', () => {
    const unfiltered = reducer(state, {
      type: 'FILTERS_FETCH_SUCCESS',
      filters: [],
    });

    const result = selectStatusFilters(unfiltered, 'post', 'home');
    expect(result).toEqual({ filters: [], filterAction: null });
    expect(selectStatusFilters(unfiltered, 'another', 'account')).toBe(result);
    expect(selectStatusLoadingState(unfiltered, 'post', 'home').state).toBe(
      'loaded',
    );
    const restored = reducer(unfiltered, {
      type: 'FILTERS_FETCH_SUCCESS',
      filters: [filter],
    });
    expect(selectStatusLoadingState(restored, 'post', 'home').state).toBe(
      'filtered',
    );
  });

  it('hides the post in home and list feeds and leaves it visible on profiles', () => {
    expect(selectStatusLoadingState(state, 'post', 'home').state).toBe(
      'filtered',
    );
    expect(selectStatusLoadingState(state, 'post', 'list:42').state).toBe(
      'filtered',
    );
    expect(selectStatusLoadingState(state, 'post', 'account').state).toBe(
      'loaded',
    );
  });

  it('upgrades a hidden post to a warning in the detailed view', () => {
    expect(selectStatusLoadingState(state, 'post', 'detailed').state).toBe(
      'loaded',
    );
    expect(selectStatusFilters(state, 'post', 'detailed').filterAction).toBe(
      'warn',
    );
  });

  it('keeps media blur rules contextual', () => {
    expect(selectMediaFilters(state, 'post', 'home')).toEqual([
      'Blur this media',
    ]);
    expect(selectMediaFilters(state, 'post', 'account')).toEqual([]);
  });
});
