import { createSelector } from '@reduxjs/toolkit';
import { Map as ImmutableMap, List as ImmutableList, is } from 'immutable';
import { connect } from 'react-redux';

import { debounce } from 'lodash';

import { loadPending } from '@/mastodon/actions/timelines';
import { isNonStatusId, timelineScroll } from '@/mastodon/actions/timelines_typed';
import StatusList from '@/mastodon/components/status_list';
import { FilterBoost, FilterDirect, FilterQuote, FilterReply } from '@/mastodon/reducers/timeline_status_filters';

const makeGetStatusIds = (pending = false) => createSelector([
  (state, { type }) => state.getIn(['settings', type], ImmutableMap()),
  (state, { type, maxItems }) => {
    const items = state.getIn(['timelines', type, pending ? 'pendingItems' : 'items'], ImmutableList());

    if (maxItems) {
      return items.take(maxItems);
    }

    return items;
  },
  (state) => state.get('timelineStatusFilters'),
  (_, { type }) => type,
], (columnSettings, statusIds, filters, type) => {
  if (statusIds.isEmpty() || filters.isEmpty()) return statusIds;

  let excluded = type === 'home' || type === 'account' ? FilterDirect : 0;
  if (columnSettings.getIn(['shows', 'reblog']) === false) excluded |= FilterBoost;
  if (columnSettings.getIn(['shows', 'reply']) === false) excluded |= FilterReply;
  if (columnSettings.getIn(['shows', 'quote']) === false) excluded |= FilterQuote;
  if (!excluded) return statusIds;

  return statusIds.filter(id => (filters.get(id, 0) & excluded) === 0);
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
