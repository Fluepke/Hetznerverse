import { List } from 'immutable';

import {
  expandTimelineSuccess,
  loadPending,
  TIMELINE_GAP,
} from '../actions/timelines';
import { timelineDelete } from '../actions/timelines_typed';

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

describe('removing posts from indexed timelines', () => {
  const append = (timeline: string, ids: string[]) =>
    expandTimelineSuccess(
      timeline,
      ids.map((id) => ({ id })),
      '/next',
      false,
      false,
      true,
      false,
      undefined,
    );

  it('keeps unrelated lists and allows a removed ID to return in a fetched page', () => {
    const home = Array.from({ length: 120 }, (_, index) => String(220 - index));
    const list = Array.from({ length: 120 }, (_, index) => String(400 - index));
    let state = timelines(undefined, append('home', home));
    state = timelines(state, append('home', ['100', '99', '98']));
    state = timelines(state, append('list:1', list));
    state = timelines(state, append('list:1', ['280']));
    state = state.setIn(['home', 'pendingItems'], List(['300', '98']));
    const unaffectedList = state.get('list:1');

    state = timelines(
      state,
      timelineDelete({
        statusId: '98',
        accountId: '1',
        references: ['150', 'outside-the-loaded-pages'],
        reblogOf: null,
      }),
    );

    expect(state.get('list:1')).toBe(unaffectedList);
    expect(state.getIn(['home', 'pendingItems'])).toEqual(List(['300']));
    expect(state.getIn(['home', 'items'])).toEqual(
      List([...home.filter((id) => id !== '150'), '100', '99']),
    );

    state = timelines(state, append('home', ['98', '97']));
    expect(state.getIn(['home', 'items'])).toEqual(
      List([...home.filter((id) => id !== '150'), '100', '99', '98', '97']),
    );
  });
});
