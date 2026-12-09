import { shallowEqual } from 'react-redux';

import { createAppSelector } from 'mastodon/store/typed_functions';

export const getAncestorsIds = createAppSelector(
  [(_, id?: string) => id, (state) => state.contexts.inReplyTos],
  (statusId, inReplyTos) => {
    if (!statusId) {
      return [];
    }
    const ancestorsIds: string[] = [];
    const seen = new Set<string>();

    let currentId: string | undefined = statusId;

    while (currentId && !seen.has(currentId)) {
      seen.add(currentId);
      ancestorsIds.push(currentId);
      currentId = inReplyTos[currentId];
    }

    return ancestorsIds.reverse();
  },
);

const selectDescendantsInThreadOrder = createAppSelector(
  [(_, id: string) => id, (state) => state.contexts.replies],
  (statusId, contextReplies) => {
    const descendantsIds: string[] = [];

    const visitIds = [statusId];
    const seen = new Set(visitIds);

    while (visitIds.length > 0) {
      const id = visitIds.pop();

      if (!id) {
        break;
      }

      const replies = contextReplies[id];

      if (statusId !== id) {
        descendantsIds.push(id);
      }

      if (replies) {
        for (let index = replies.length - 1; index >= 0; index--) {
          const replyId = replies[index];
          if (!replyId || seen.has(replyId)) continue;
          seen.add(replyId);
          visitIds.push(replyId);
        }
      }
    }

    return descendantsIds;
  },
);

export const getDescendantsIds = createAppSelector(
  [selectDescendantsInThreadOrder, (state) => state.statuses],
  (descendantsIds, statuses) => {
    const preferred: string[] = [];
    const other: string[] = [];
    for (const id of descendantsIds) {
      const status = statuses.get(id);
      if (!status) {
        // Keep unloaded replies on their original side of the first known
        // reply from another author.
        (other.length ? other : preferred).push(id);
      } else if (status.get('in_reply_to_account_id') === status.get('account')) {
        preferred.push(id);
      } else {
        other.push(id);
      }
    }
    return preferred.concat(other);
  },
  { memoizeOptions: { resultEqualityCheck: shallowEqual } },
);

export const selectHasAnyRelations = createAppSelector(
  [
    (_, id: string) => id,
    (state) => state.contexts.replies,
    (state) => state.contexts.inReplyTos,
  ],
  (statusId, replies, inReplyTos) =>
    !!replies[statusId]?.length || !!inReplyTos[statusId]?.length,
);
