import { List } from 'immutable';

import {
  expandTimelineSuccess,
  loadPending,
  TIMELINE_GAP,
} from '../actions/timelines';

import timelines from './timelines';

describe('revealing pending timeline posts', () => {
  it('keeps loaded posts beyond the first page and skips overlaps in pending posts', () => {
    const items = List(
      Array.from({ length: 120 }, (_, index) => String(200 - index)),
    );
    const pendingItems = List(['202', '201', '125', TIMELINE_GAP]);
    const state = timelines(
      undefined,
      expandTimelineSuccess(
        'home',
        items.map((id) => ({ id })).toArray(),
        null,
        false,
        false,
        false,
        false,
        undefined,
      ),
    )
      .setIn(['home', 'pendingItems'], pendingItems)
      .setIn(['home', 'unread'], 3);

    const result = timelines(state, loadPending('home')).get('home');

    expect(result?.get('items')).toEqual(
      List(['202', '201', TIMELINE_GAP, ...items]),
    );
    expect(result?.get('pendingItems')).toEqual(List());
    expect(result?.get('unread')).toBe(0);
    expect(result?.get('hasMore')).toBe(false);
  });
});
