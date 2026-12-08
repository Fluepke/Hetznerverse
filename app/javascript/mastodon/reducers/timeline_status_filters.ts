import { Map, Set } from 'immutable';
import type { UnknownAction } from 'redux';

import { STATUS_IMPORT } from '../actions/importer';
import { importStatusEntities } from '../actions/importer/status_entities';
import { timelineDelete } from '../actions/timelines_typed';
import { me } from '../initial_state';
import type { StatusShape } from '../models/status';

export const FilterBoost = 1;
export const FilterReply = 2;
export const FilterQuote = 4;

const initialState = {
  direct: Set<string>(),
  content: Map<string, number>(),
};

type TimelineFilterStatus = Pick<
  StatusShape,
  'id' | 'visibility' | 'account' | 'in_reply_to_account_id'
> & {
  // The normalized API payload preserves explicit nulls for these fields.
  [Field in 'reblog' | 'in_reply_to_id' | 'quote']?: StatusShape[Field] | null;
};

function importStatuses(
  state: typeof initialState,
  statuses: readonly TimelineFilterStatus[],
) {
  let direct = state.direct;
  const content = state.content.withMutations((draft) => {
    for (const status of statuses) {
      if (status.visibility === 'direct') direct = direct.add(status.id);
      else if (!direct.isEmpty()) direct = direct.remove(status.id);

      let flags = 0;
      if (status.account !== me) {
        if (status.reblog !== null) flags |= FilterBoost;
        if (status.in_reply_to_id !== null && status.in_reply_to_account_id !== me)
          flags |= FilterReply;
        if (status.quote !== null) flags |= FilterQuote;
      }
      if (flags) draft.set(status.id, flags);
      else draft.remove(status.id);
    }
  });
  return direct === state.direct && content === state.content
    ? state
    : { direct, content };
}

// Keep timeline eligibility independent of changes to likes, bookmarks and
// other status fields that cannot affect which posts a column displays.
export function timelineStatusFilters(
  state = initialState,
  action: UnknownAction,
) {
  if (importStatusEntities.match(action))
    return importStatuses(state, action.payload.statuses);
  if (action.type === STATUS_IMPORT)
    return importStatuses(state, [action.status as TimelineFilterStatus]);
  if (timelineDelete.match(action)) {
    const ids = [action.payload.statusId, ...action.payload.references];
    const direct = state.direct.subtract(ids);
    const content = state.content.removeAll(ids);
    return direct === state.direct && content === state.content
      ? state
      : { direct, content };
  }
  return state;
}
