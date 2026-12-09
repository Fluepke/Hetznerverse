/* eslint-disable @typescript-eslint/no-dynamic-delete */
import { createReducer, original } from '@reduxjs/toolkit';
import type { Draft } from '@reduxjs/toolkit';
import type { List as ImmutableList } from 'immutable';

import { timelineDelete } from 'mastodon/actions/timelines_typed';
import type { AsyncRefreshHeader } from 'mastodon/api';
import type { ApiRelationshipJSON } from 'mastodon/api_types/relationships';
import type {
  ApiStatusJSON,
  ApiContextJSON,
} from 'mastodon/api_types/statuses';
import type { Status } from 'mastodon/models/status';

import { blockAccountSuccess, muteAccountSuccess } from '../actions/accounts';
import { importStatusEntities } from '../actions/importer/status_entities';
import {
  fetchContext,
  completeContextRefresh,
  showPendingReplies,
  clearPendingReplies,
} from '../actions/statuses';
import { compareId } from '../compare_id';

interface State {
  inReplyTos: Record<string, string>;
  replies: Record<string, string[]>;
  pendingReplies: Record<
    string,
    Pick<ApiStatusJSON, 'id' | 'in_reply_to_id'>[]
  >;
  refreshing: Record<string, AsyncRefreshHeader>;
}

const initialState: State = {
  inReplyTos: {},
  replies: {},
  pendingReplies: {},
  refreshing: {},
};

const pendingReplyIndexes = new WeakMap<
  State['pendingReplies'],
  Map<string, Set<string>>
>();

function getPendingReplyRoots(pending: State['pendingReplies'], id: string) {
  let index = pendingReplyIndexes.get(pending);
  if (!index) {
    index = new Map();
    for (const [root, replies] of Object.entries(pending)) {
      for (const { id } of replies) {
        const roots = index.get(id);
        if (roots) roots.add(root);
        else index.set(id, new Set([root]));
      }
    }
    pendingReplyIndexes.set(pending, index);
  }
  return index.get(id);
}

function insertReplyId(siblings: string[], id: string) {
  const index = siblings.findLastIndex((sibling) => compareId(sibling, id) < 0);
  siblings.splice(index + 1, 0, id);
}

function addReplies(
  state: Draft<State>,
  replies: Pick<ApiStatusJSON, 'id' | 'in_reply_to_id'>[],
) {
  const addedByParent = new Map<string, string[]>();
  for (const { id, in_reply_to_id } of replies) {
    if (!in_reply_to_id || state.inReplyTos[id]) continue;

    state.inReplyTos[id] = in_reply_to_id;
    const added = addedByParent.get(in_reply_to_id);
    if (added) added.push(id);
    else addedByParent.set(in_reply_to_id, [id]);
  }

  for (const [parent, added] of addedByParent) {
    const siblings = state.replies[parent];
    if (!siblings?.length) {
      state.replies[parent] = added.sort(compareId);
    } else if (added.length === 1) {
      insertReplyId(siblings, added[0] as string);
    } else {
      const merged = [...siblings];
      if (
        merged.every(
          (id, index) =>
            !index || compareId(merged[index - 1] as string, id) <= 0,
        )
      ) {
        state.replies[parent] = merged.concat(added).sort(compareId);
      } else {
        // Live arrivals can leave siblings out of order. Preserve their order.
        for (const id of added) insertReplyId(merged, id);
        state.replies[parent] = merged;
      }
    }
  }
}

const normalizeContext = (
  state: Draft<State>,
  id: string,
  { ancestors, descendants }: ApiContextJSON,
): void => {
  // We know in_reply_to_id of statuses but `id` itself.
  // So we assume that the status of the id replies to last ancestors.
  const parent = ancestors.at(-1);
  const rootReply = parent ? [{ id, in_reply_to_id: parent.id }] : [];
  addReplies(state, [...ancestors, ...rootReply, ...descendants]);
};

const applyPrefetchedReplies = (state: Draft<State>, statusId: string) => {
  const pendingReplies = state.pendingReplies[statusId];
  if (pendingReplies?.length) {
    addReplies(state, pendingReplies);
    delete state.pendingReplies[statusId];
  }
};

const storePrefetchedReplies = (
  state: Draft<State>,
  statusId: string,
  { descendants }: ApiContextJSON,
): void => {
  const { replies } = original(state);
  const knownByParent = new Map<string, Set<string>>();
  descendants.forEach(({ id, in_reply_to_id }) => {
    if (!in_reply_to_id) {
      return;
    }
    let known = knownByParent.get(in_reply_to_id);
    if (!known) {
      known = new Set(replies[in_reply_to_id]);
      knownByParent.set(in_reply_to_id, known);
    }
    if (!known.has(id)) {
      const pendingReplies = (state.pendingReplies[statusId] ??= []);
      pendingReplies.push({ id, in_reply_to_id });
    }
  });
};

const deleteFromContexts = (state: Draft<State>, ids: string[]): void => {
  // A single deletion can read the original arrays without drafting siblings.
  const source = ids.length === 1 ? original(state) : state;
  ids.forEach((id) => {
    const inReplyToIdOfId = source.inReplyTos[id];
    const repliesOfId = source.replies[id];

    if (inReplyToIdOfId !== undefined) {
      const siblings = source.replies[inReplyToIdOfId];

      if (siblings) {
        state.replies[inReplyToIdOfId] = siblings.filter(
          (sibling) => sibling !== id,
        );
      }
      delete state.inReplyTos[id];
    }

    if (repliesOfId) {
      repliesOfId.forEach((reply) => {
        delete state.inReplyTos[reply];
      });
      delete state.replies[id];
    }
  });
};

function deletePendingReply(state: Draft<State>, id: string) {
  const { pendingReplies } = original(state);
  if (pendingReplies[id]) delete state.pendingReplies[id];

  const roots = getPendingReplyRoots(pendingReplies, id);
  if (!roots) return;
  for (const root of roots) {
    if (root === id) continue;
    const replies = pendingReplies[root]?.filter((reply) => reply.id !== id);
    if (replies?.length) state.pendingReplies[root] = replies;
    else delete state.pendingReplies[root];
  }
}

const filterContexts = (
  state: Draft<State>,
  relationship: ApiRelationshipJSON,
  statuses: ImmutableList<Status>,
): void => {
  const ownedStatusIds = statuses
    .filter((status) => (status.get('account') as string) === relationship.id)
    .map((status) => status.get('id') as string);

  deleteFromContexts(state, ownedStatusIds.toArray());
};

export const contextsReducer = createReducer(initialState, (builder) => {
  builder
    .addCase(fetchContext.fulfilled, (state, action) => {
      const currentReplies = state.replies[action.meta.arg.statusId] ?? [];
      const hasReplies = currentReplies.length > 0;
      // Ignore prefetchOnly if there are no replies - then we can load them immediately
      if (action.payload.prefetchOnly && hasReplies) {
        storePrefetchedReplies(
          state,
          action.meta.arg.statusId,
          action.payload.context,
        );
      } else {
        normalizeContext(
          state,
          action.meta.arg.statusId,
          action.payload.context,
        );

        if (action.payload.refresh && !action.payload.prefetchOnly) {
          state.refreshing[action.meta.arg.statusId] = action.payload.refresh;
        }
      }
    })
    .addCase(showPendingReplies, (state, action) => {
      applyPrefetchedReplies(state, action.payload.statusId);
    })
    .addCase(clearPendingReplies, (state, action) => {
      delete state.pendingReplies[action.payload.statusId];
    })
    .addCase(completeContextRefresh, (state, action) => {
      delete state.refreshing[action.payload.statusId];
    })
    .addCase(blockAccountSuccess, (state, action) => {
      filterContexts(
        state,
        action.payload.relationship,
        action.payload.statuses as ImmutableList<Status>,
      );
    })
    .addCase(muteAccountSuccess, (state, action) => {
      filterContexts(
        state,
        action.payload.relationship,
        action.payload.statuses as ImmutableList<Status>,
      );
    })
    .addCase(timelineDelete, (state, action) => {
      deleteFromContexts(state, [action.payload.statusId]);
      deletePendingReply(state, action.payload.statusId);
    })
    .addCase(importStatusEntities, (state, action) => {
      const update = action.payload.timelineUpdate;
      const updates = action.payload.timelineUpdates ?? (update && [update]);
      if (!updates) return;

      for (const { inReplyToId, statusId } of updates) {
        if (!inReplyToId) continue;

        const siblings = (state.replies[inReplyToId] ??= []);
        state.inReplyTos[statusId] = inReplyToId;
        if (!siblings.includes(statusId)) {
          siblings.push(statusId);
        }
      }
    });
});
