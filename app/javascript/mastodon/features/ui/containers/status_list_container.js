import { createSelector } from '@reduxjs/toolkit';
import { List as ImmutableList, is } from 'immutable';
import { connect } from 'react-redux';

import { debounce } from 'lodash';

import { loadPending } from '@/mastodon/actions/timelines';
import { isNonStatusId, timelineScroll } from '@/mastodon/actions/timelines_typed';
import StatusList from '@/mastodon/components/status_list';
import { FilterBoost, FilterQuote, FilterReply, getFilterImportIds } from '@/mastodon/reducers/timeline_status_filters';
import { hasTimelineStatus, isTimelineAppend } from '@/mastodon/reducers/timelines';

const getContentFilterMask = createSelector(
  [(state, type) => state.getIn(['settings', type, 'shows'])],
  (shows) => {
    let mask = 0;
    if (shows?.get('reblog') === false) mask |= FilterBoost;
    if (shows?.get('reply') === false) mask |= FilterReply;
    if (shows?.get('quote') === false) mask |= FilterQuote;
    return mask;
  },
);

const filterUnchangedForItems = (before, after, items, matches) => {
  if (before === after) return true;
  if (!before || !after) return false;
  const imported = getFilterImportIds(before, after);
  return imported?.every(id =>
    !hasTimelineStatus(items, id) || matches(before, id) === matches(after, id),
  );
};

const makeGetStatusIds = (pending = false) => {
  let previous;
  return createSelector([
    (state, type, maxItems) => {
      const items = state.getIn(['timelines', type, pending ? 'pendingItems' : 'items'], ImmutableList());

      if (maxItems) {
        return items.take(maxItems);
      }

      return items;
    },
    getContentFilterMask,
    (state, type) => type === 'home' || type === 'account' ? state.get('timelineStatusFilters').direct : null,
    (state, type) => getContentFilterMask(state, type) ? state.get('timelineStatusFilters').content : null,
  ], (statusIds, mask, direct, content) => {
    if (!direct?.size && !content?.size) {
      previous = undefined;
      return statusIds;
    }

    const matches = id => !direct?.has(id) && !(content?.get(id, 0) & mask);
    // A fetched page can also update an existing post's eligibility.
    const canKeepPrefix = previous?.mask === mask &&
      isTimelineAppend(previous.statusIds, statusIds) &&
      filterUnchangedForItems(previous.direct, direct, previous.statusIds, (set, id) => set.has(id)) &&
      filterUnchangedForItems(previous.content, content, previous.statusIds, (map, id) => map.get(id, 0) & mask);
    const result = canKeepPrefix
      ? previous.result.concat(statusIds.slice(previous.statusIds.size).filter(matches))
      : statusIds.filter(matches);
    previous = { statusIds, mask, direct, content, result };
    return result;
  }, { memoizeOptions: { resultEqualityCheck: is } });
};

const makeMapStateToProps = () => {
  const getStatusIds = makeGetStatusIds();
  const getPendingCount = createSelector(
    [makeGetStatusIds(true)],
    (ids) => ids.count(id => !isNonStatusId(id)),
  );
  const getLastId = createSelector(
    [(state, type) => state.getIn(['timelines', type, 'items'])],
    items => items?.findLast(id => !isNonStatusId(id)),
  );

  /**
   * @param {import('mastodon/store').RootState} state
   * @param {Object} props
   * @param {string} props.timelineId
   * @param {boolean} [props.initialLoadingState]
   * @param {number} [props.maxItems]
   */
  const mapStateToProps = (state, { timelineId, initialLoadingState = true, maxItems }) => ({
    statusIds: getStatusIds(state, timelineId, maxItems),
    lastId:    getLastId(state, timelineId),
    isLoading: state.getIn(['timelines', timelineId, 'isLoading'], initialLoadingState),
    isPartial: state.getIn(['timelines', timelineId, 'isPartial'], false),
    hasMore:   state.getIn(['timelines', timelineId, 'hasMore']),
    numPending: getPendingCount(state, timelineId),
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

const timelineViewFields = ['items', 'pendingItems', 'isLoading', 'isPartial', 'hasMore'];

export default connect(makeMapStateToProps, mapDispatchToProps, null, {
  areStatesEqual(next, previous, { timelineId }, { timelineId: previousId }) {
    if (timelineId !== previousId ||
        next.settings !== previous.settings ||
        next.timelineStatusFilters !== previous.timelineStatusFilters) {
      return false;
    }

    if (next.timelines === previous.timelines) return true;

    const timeline = next.timelines.get(timelineId);
    const previousTimeline = previous.timelines.get(timelineId);
    return timeline === previousTimeline ||
      timelineViewFields.every(field => timeline?.get(field) === previousTimeline?.get(field));
  },
})(StatusList);
