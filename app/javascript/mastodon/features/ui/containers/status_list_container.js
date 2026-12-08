import { createSelector } from '@reduxjs/toolkit';
import { Map as ImmutableMap, List as ImmutableList, is } from 'immutable';
import { connect } from 'react-redux';

import { debounce } from 'lodash';

import { loadPending } from '@/mastodon/actions/timelines';
import { isNonStatusId, timelineScroll } from '@/mastodon/actions/timelines_typed';
import StatusList from '@/mastodon/components/status_list';
import { me } from '@/mastodon/initial_state';

const makeGetStatusIds = (pending = false) => createSelector([
  (state, { type }) => state.getIn(['settings', type], ImmutableMap()),
  (state, { type, maxItems }) => {
    const items = state.getIn(['timelines', type, pending ? 'pendingItems' : 'items'], ImmutableList());

    if (maxItems) {
      return items.take(maxItems);
    }

    return items;
  },
  (state)           => state.get('statuses'),
  (_, { type }) => type,
], (columnSettings, statusIds, statuses, type) => {
  if (statusIds.isEmpty()) return statusIds;

  const excludeDirect = type === 'home' || type === 'account';
  const excludeReblogs = columnSettings.getIn(['shows', 'reblog']) === false;
  const excludeReplies = columnSettings.getIn(['shows', 'reply']) === false;
  const excludeQuotes = columnSettings.getIn(['shows', 'quote']) === false;
  const hasContentFilters = excludeReblogs || excludeReplies || excludeQuotes;

  if (!excludeDirect && !hasContentFilters) return statusIds;

  return statusIds.filter(id => {
    if (isNonStatusId(id)) return true;

    const statusForId = statuses.get(id);

    // Filter out private messages from Home and Profile feeds
    if (excludeDirect && statusForId.get('visibility') === 'direct') {
      return false;
    }

    if (!hasContentFilters || statusForId.get('account') === me) return true;

    if (excludeReblogs && statusForId.get('reblog') !== null) {
      return false;
    }

    if (excludeReplies && statusForId.get('in_reply_to_id') !== null && statusForId.get('in_reply_to_account_id') !== me) {
      return false;
    }

    if (excludeQuotes && statusForId.get('quote') !== null) {
      return false;
    }

    return true;
  });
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
