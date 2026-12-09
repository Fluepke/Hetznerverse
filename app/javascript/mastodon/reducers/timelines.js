import { Map as ImmutableMap, List as ImmutableList, OrderedSet as ImmutableOrderedSet, Set as ImmutableSet } from 'immutable';


import {
  blockAccountSuccess,
  muteAccountSuccess,
  unfollowAccountSuccess
} from '../actions/accounts';
import { importStatusEntities } from '../actions/importer/status_entities';
import {
  TIMELINE_CLEAR,
  TIMELINE_EXPAND_SUCCESS,
  TIMELINE_EXPAND_REQUEST,
  TIMELINE_EXPAND_FAIL,
  TIMELINE_SCROLL_TOP,
  TIMELINE_CONNECT,
  TIMELINE_LOAD_PENDING,
  TIMELINE_MARK_AS_PARTIAL,
  TIMELINE_INSERT,
  TIMELINE_GAP,
  disconnectTimeline,
} from '../actions/timelines';
import {
  timelineDelete,
  timelineDeleteStatus,
  removeTimelineEntries,
  isTimelineKeyPinned,
  isNonStatusId,
} from '../actions/timelines_typed';
import { compareId } from '../compare_id';

/** @type {ImmutableMap<string, typeof initialTimeline>} */
const initialState = ImmutableMap();

const initialTimeline = ImmutableMap({
  unread: 0,
  online: false,
  top: true,
  isLoading: false,
  hasMore: true,
  /** @type {ImmutableList<string>} */
  pendingItems: ImmutableList(),
  /** @type {ImmutableList<string>} */
  items: ImmutableList(),
});

// Reuse membership checks without retaining old lists.
const indexedTimelineIds = new WeakMap();
const minIndexedTimelineSize = 100;
const timelineVersions = new WeakMap();
const appendedFrom = new WeakMap();

const getIndexedTimelineIds = (items) => {
  let ids = indexedTimelineIds.get(items);
  if (!ids) {
    ids = ImmutableSet(items);
    indexedTimelineIds.set(items, ids);
  }
  return ids;
};

export const hasTimelineStatus = (items, statusId) => items.size < minIndexedTimelineSize
  ? items.includes(statusId)
  : getIndexedTimelineIds(items).has(statusId);

export const isTimelineAppend = (previous, next) => {
  const version = timelineVersions.get(previous);
  return !!version && appendedFrom.get(next) === version;
};

const prependTimelineStatus = (items, statusId) => {
  const next = items.unshift(statusId);
  const ids = indexedTimelineIds.get(items);
  if (ids) indexedTimelineIds.set(next, ids.add(statusId));
  return next;
};

const appendTimelinePage = (items, page) => {
  const index = items.size >= minIndexedTimelineSize ? getIndexedTimelineIds(items) : null;
  const seen = new Set(index ? undefined : items);
  const added = [];
  for (const id of page) {
    if (seen.has(id) || index?.has(id)) continue;
    seen.add(id);
    added.push(id);
  }
  if (!added.length) return items;

  const next = items.concat(added);
  if (index) {
    indexedTimelineIds.set(next, index.union(added));
    // Identify this append without keeping earlier timeline lists alive.
    const version = timelineVersions.get(items) ?? Symbol();
    timelineVersions.set(items, version);
    appendedFrom.set(next, version);
  }
  return next;
};

const revealPendingTimelineItems = (items, pending) => {
  // Keep the existing position of posts also returned by a catch-up page.
  const additions = [];
  for (const id of pending) {
    if (isNonStatusId(id) || !hasTimelineStatus(items, id)) additions.push(id);
  }
  if (!additions.length) return items;

  // Keep the loaded tail, which can still contain the post the reader was on.
  const updated = items.withMutations(list => {
    for (let index = additions.length - 1; index >= 0; index--) {
      list.unshift(additions[index]);
    }
  });
  const indexedIds = indexedTimelineIds.get(items);
  if (indexedIds) indexedTimelineIds.set(updated, indexedIds.union(additions));
  return updated;
};

const expandNormalizedTimeline = (state, timeline, newIds, next, isPartial, isLoadingRecent, usePendingItems, resolvedGapAfter) => {
  // This method is pretty tricky because:
  // - existing items in the timeline might be out of order
  // - the existing timeline may have gaps, most often explicitly noted with a `null` item
  // - ideally, we don't want it to reorder existing items of the timeline
  // - `newIds` may include items that are already included in the timeline
  // - this function can be called either to fill in a gap, or load newer items

  return state.update(timeline, initialTimeline, map => map.withMutations(mMap => {
    mMap.set('isLoading', false);
    mMap.set('isPartial', isPartial);

    if (resolvedGapAfter) {
      mMap.update('items', items => {
        const index = items.findIndex((id, index) => id === TIMELINE_GAP && items.get(index + 1) === resolvedGapAfter);
        return index >= 0 ? items.delete(index) : items;
      });
    }

    if (!next && !isLoadingRecent) mMap.set('hasMore', false);

    if (isTimelineKeyPinned(timeline)) {
      mMap.set('items', newIds);
    } else if (!newIds.isEmpty()) {
      usePendingItems = isLoadingRecent && (usePendingItems || !mMap.get('pendingItems').isEmpty());
      const newest = newIds.first();
      const oldest = newIds.last();

      mMap.update(usePendingItems ? 'pendingItems' : 'items', ImmutableList(), oldIds => {
        const tail = oldIds.last();
        // If both merge boundaries land after the tail, keep the old list
        // intact and append only the incoming IDs that are still missing.
        if (!isPartial && (oldIds.isEmpty() || (!isNonStatusId(tail) &&
          compareId(tail, oldest) >= 0 && compareId(tail, newest) > 0))) {
          return appendTimelinePage(oldIds, newIds);
        }

        // Now this gets tricky, as we don't necessarily know for sure where the gap to fill is
        // and some items in the timeline may not be properly ordered.

        // However, we know that `newIds.last()` is the oldest item that was requested and that
        // there is no “hole” between `newIds.last()` and `newIds.first()`.

        // First, find the furthest (if properly sorted, oldest) item in the timeline that is
        // newer than the oldest fetched one, as it's most likely that it delimits the gap.
        // Start the gap *after* that item.
        const lastIndex = oldIds.findLastIndex(id => !isNonStatusId(id) && compareId(id, oldest) >= 0) + 1;

        // Then, try to find the furthest (if properly sorted, oldest) item in the timeline that
        // is newer than the most recent fetched one, as it delimits a section comprised of only
        // items older or within `newIds` (or that were deleted from the server, so should be removed
        // anyway).
        // Stop the gap *after* that item.
        const firstIndex = oldIds.take(lastIndex).findLastIndex(id => !isNonStatusId(id) && compareId(id, newest) > 0) + 1;
        const replacedIds = oldIds.slice(firstIndex, lastIndex);
        const prefix = oldIds.take(firstIndex);
        const suffix = oldIds.skip(lastIndex);
        // When the page only adds entries, membership in the whole list is enough.
        const indexedIds = replacedIds.isEmpty() && oldIds.size >= minIndexedTimelineSize
          ? getIndexedTimelineIds(oldIds)
          : null;

        let insertedIds = ImmutableOrderedSet(newIds).withMutations(insertedIds => {
          // It is possible, though unlikely, that the slice we are replacing contains items older
          // than the elements we got from the API. Get them and add them back at the back of the
          // slice.
          const olderIds = replacedIds.filter(id => !isNonStatusId(id) && compareId(id, oldest) < 0);
          insertedIds.union(olderIds);

          // Make sure we aren't inserting duplicates
          if (indexedIds) {
            insertedIds.subtract(newIds.filter(id => indexedIds.has(id)));
          } else {
            insertedIds.subtract(prefix, suffix);
          }
        }).toList();

        // Finally, insert a gap marker if the data is marked as partial by the server
        if (isPartial && (firstIndex === 0 || oldIds.get(firstIndex - 1) !== TIMELINE_GAP)) {
          insertedIds = insertedIds.unshift(TIMELINE_GAP);
        }

        if (replacedIds.equals(insertedIds)) return oldIds;

        // A catch-up page can land at the front of a long timeline. Retain the
        // existing tail instead of copying every old ID into a new list.
        const mergedIds = prefix.isEmpty() && !suffix.isEmpty()
          ? suffix.withMutations(ids => insertedIds.reverse().forEach(id => ids.unshift(id)))
          : prefix.concat(insertedIds, suffix);
        if (indexedIds) indexedTimelineIds.set(mergedIds, indexedIds.union(insertedIds));
        return mergedIds;
      });
    }
  }));
};

const updateTimeline = (state, timeline, statusId, usePendingItems) => {
  const currentTimeline = state.get(timeline, initialTimeline);
  const ids = currentTimeline.get('items');
  const pendingIds = currentTimeline.get('pendingItems');
  const unread = currentTimeline.get('unread');

  if (usePendingItems || !pendingIds.isEmpty()) {
    if (hasTimelineStatus(pendingIds, statusId) || hasTimelineStatus(ids, statusId)) return state;
    return state.set(timeline, currentTimeline.withMutations(map => {
      map.set('pendingItems', prependTimelineStatus(pendingIds, statusId));
      map.set('unread', unread + 1);
    }));
  }

  if (hasTimelineStatus(ids, statusId)) return state;

  return state.set(timeline, currentTimeline.withMutations(mMap => {
    if (!currentTimeline.get('top')) mMap.set('unread', unread + 1);
    // The reported scroll position can lag behind the browser during a live
    // update. Keep the loaded tail, which may contain the post being read.
    mMap.set('items', prependTimelineStatus(ids, statusId));
  }));
};

const deleteStatuses = (state, deletedIds, exclude_account = null) => {
  const deleted = new Set(deletedIds);
  const removeDeleted = list => {
    const index = indexedTimelineIds.get(list);
    if (index ? !deletedIds.some(statusId => index.has(statusId)) : deleted.size === 1 && !list.includes(deletedIds[0])) {
      return list;
    }

    const remaining = list.filterNot(item => deleted.has(item));
    if (remaining.size === list.size) return list;

    if (index) indexedTimelineIds.set(remaining, index.subtract(deleted));
    return remaining;
  };

  state.keySeq().forEach(timeline => {
    if (exclude_account === null || (timeline !== `account:${exclude_account}` && !timeline.startsWith(`account:${exclude_account}:`))) {
      state = state.updateIn([timeline, 'items'], removeDeleted).updateIn([timeline, 'pendingItems'], removeDeleted);
    }
  });
  return state;
};

const deleteStatus = (state, id, references, excludeAccount) =>
  deleteStatuses(state, [id, ...references], excludeAccount);

const deleteStatusFromTimeline = (state, statusId, timelineKey) => {
  const helper = list => list.filterNot((status) => status === statusId);
  return state.updateIn([timelineKey, 'items'], helper).updateIn([timelineKey, 'pendingItems'], helper);
}

const clearTimeline = (state, timeline) => {
  return state.set(timeline, initialTimeline);
};

const filterTimelines = (state, relationship, statuses) => {
  let references;

  statuses.forEach(status => {
    if (status.get('account') !== relationship.id) {
      return;
    }

    references = statuses.filter(item => item.get('reblog') === status.get('id')).map(item => item.get('id')).valueSeq().toJSON();
    state      = deleteStatus(state, status.get('id'), references, relationship.id);
  });

  return state;
};

const filterTimeline = (timeline, state, relationship, statuses) => {
  const helper = list => list.filterNot(statusId => statuses.getIn([statusId, 'account']) === relationship.id);
  return state.updateIn([timeline, 'items'], ImmutableList(), helper).updateIn([timeline, 'pendingItems'], ImmutableList(), helper);
};

const updateTop = (state, timeline, top) => {
  return state.update(timeline, initialTimeline, map => map.withMutations(mMap => {
    if (top) mMap.set('unread', mMap.get('pendingItems').size);
    mMap.set('top', top);
  }));
};

const reconnectTimeline = (state, usePendingItems) => {
  if (state.get('online')) {
    return state;
  }

  return state.withMutations(mMap => {
    mMap.update(usePendingItems ? 'pendingItems' : 'items', items => items.first() ? items.unshift(TIMELINE_GAP) : items);
    mMap.set('online', true);
  });
};

/** @type {import('@reduxjs/toolkit').Reducer<typeof initialState>} */
export default function timelines(state = initialState, action) {
  switch(action.type) {
  case TIMELINE_LOAD_PENDING:
    return state.update(action.timeline, initialTimeline, map => map.withMutations(timeline => {
      const pending = timeline.get('pendingItems');
      timeline.update('items', items => revealPendingTimelineItems(items, pending));
      timeline.set('pendingItems', ImmutableList());
      timeline.set('unread', 0);
    }));
  case TIMELINE_EXPAND_REQUEST:
    return state.update(action.timeline, initialTimeline, map => map.set('isLoading', true));
  case TIMELINE_EXPAND_FAIL:
    return state.update(action.timeline, initialTimeline, map => map.set('isLoading', false));
  case TIMELINE_EXPAND_SUCCESS: {
    // The status entities are imported separately. Timeline lists only keep IDs.
    const ids = ImmutableList(action.statuses.map(status => status.id));
    return expandNormalizedTimeline(state, action.timeline, ids, action.next, action.partial, action.isLoadingRecent, action.usePendingItems, action.resolvedGapAfter);
  }
  case importStatusEntities.type: {
    const updates = action.payload.timelineUpdates;
    if (updates) {
      return state.withMutations(map => {
        for (const update of updates) {
          updateTimeline(map, update.timeline, update.statusId, update.usePendingItems);
        }
      });
    }
    const update = action.payload.timelineUpdate;
    return update ? updateTimeline(state, update.timeline, update.statusId, update.usePendingItems) : state;
  }
  case TIMELINE_CLEAR:
    return clearTimeline(state, action.timeline);
  case TIMELINE_SCROLL_TOP:
    return updateTop(state, action.timeline, action.top);
  case TIMELINE_CONNECT:
    return state.update(action.timeline, initialTimeline, map => reconnectTimeline(map, action.usePendingItems));
  case TIMELINE_MARK_AS_PARTIAL:
    return state.update(
      action.timeline,
      initialTimeline,
      map => map.set('isPartial', true).set('items', ImmutableList()).set('pendingItems', ImmutableList()).set('unread', 0),
    );
  case TIMELINE_INSERT:
    return state.update(
      action.timeline,
      initialTimeline,
      map => map.update('items', ImmutableList(), list => {
        if (!list.includes(action.key)) {
          return list.insert(action.index, action.key);
        }

        return list;
      })
    );
  default:
    if (timelineDelete.match(action)) {
      return action.payload.skipTimelineUpdate
        ? state
        : deleteStatus(state, action.payload.statusId, action.payload.references, action.payload.reblogOf);
    } else if (removeTimelineEntries.match(action)) {
      return deleteStatuses(state, action.payload);
    } else if (timelineDeleteStatus.match(action)) {
      return deleteStatusFromTimeline(state, action.payload.statusId, action.payload.timelineKey);
    } else if (blockAccountSuccess.match(action) || muteAccountSuccess.match(action)) {
      return filterTimelines(state, action.payload.relationship, action.payload.statuses);
    } else if (unfollowAccountSuccess.match(action)) {
      return filterTimeline('home', state, action.payload.relationship, action.payload.statuses);
    } else if (disconnectTimeline.match(action)) {
      return state.update(
        action.payload.timeline,
        initialTimeline,
        (map) => map.set('online', false).update(
          action.payload.usePendingItems
            ? 'pendingItems'
            : 'items',
          items => items.first()
            ? items.unshift(TIMELINE_GAP)
            : items
        ),
      );
    }

    return state;
  }
}
