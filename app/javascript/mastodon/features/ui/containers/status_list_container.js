import { createSelector } from '@reduxjs/toolkit';
import { List as ImmutableList, is } from 'immutable';
import { connect } from 'react-redux';

import { debounce } from 'lodash';

import { loadPending } from '@/mastodon/actions/timelines';
import { isNonStatusId, timelineScroll } from '@/mastodon/actions/timelines_typed';
import StatusList from '@/mastodon/components/status_list';
import { FilterBoost, FilterQuote, FilterReply } from '@/mastodon/reducers/timeline_status_filters';

const getContentFilterMask = createSelector(
  [(state, { type }) => state.getIn(['settings', type, 'shows'])],
  (shows) => {
    let mask = 0;
    if (shows?.get('reblog') === false) mask |= FilterBoost;
    if (shows?.get('reply') === false) mask |= FilterReply;
    if (shows?.get('quote') === false) mask |= FilterQuote;
    return mask;
  },
);

const makeGetStatusIds = (pending = false) => createSelector([
  (state, { type, maxItems }) => {
    const items = state.getIn(['timelines', type, pending ? 'pendingItems' : 'items'], ImmutableList());

    if (maxItems) {
      return items.take(maxItems);
    }

    return items;
  },
  getContentFilterMask,
  (state, { type }) => type === 'home' || type === 'account' ? state.get('timelineStatusFilters').direct : null,
  (state, props) => getContentFilterMask(state, props) ? state.get('timelineStatusFilters').content : null,
], (statusIds, mask, direct, content) => {
  if (!direct?.size && !content?.size) return statusIds;

  return statusIds.filter(id => !direct?.has(id) && !(content?.get(id, 0) & mask));
}, { memoizeOptions: { resultEqualityCheck: is } });

const makeMapStateToProps = () => {
  const getStatusIds = makeGetStatusIds();
  const getPendingStatusIds = makeGetStatusIds(true);

  /**
   * @param {import('mastodon/store').RootState} state
   * @param {Object} props
   * @param {string} props.timelineId
   * @param {boolean} [props.initialLoadingState]
   * @param {number} [props.maxItems]
   */
  const mapStateToProps = (state, { timelineId, initialLoadingState = true, maxItems }) => ({
    statusIds: getStatusIds(state, { type: timelineId, maxItems }),
    lastId:    state.getIn(['timelines', timelineId, 'items'])?.findLast(id => !isNonStatusId(id)),
    isLoading: state.getIn(['timelines', timelineId, 'isLoading'], initialLoadingState),
    isPartial: state.getIn(['timelines', timelineId, 'isPartial'], false),
    hasMore:   state.getIn(['timelines', timelineId, 'hasMore']),
    numPending: getPendingStatusIds(state, { type: timelineId }).size,
  });

  return mapStateToProps;
};

const mapDispatchToProps = (dispatch, { timelineId }) => ({

  onScrollToTop: debounce(() => {
    dispatch(timelineScroll({ timelineId, top: true }));
  }, 100),

  onScroll: debounce(() => {
    dispatch(timelineScroll({ timelineId, top: false }));
  }, 100),

  onLoadPending: () => dispatch(loadPending(timelineId)),

});

export default connect(makeMapStateToProps, mapDispatchToProps)(StatusList);
