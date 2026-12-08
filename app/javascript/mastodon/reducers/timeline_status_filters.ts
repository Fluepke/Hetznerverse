import { Map } from 'immutable';
import type { UnknownAction } from 'redux';

import { STATUS_IMPORT } from '../actions/importer';
import { importStatusEntities } from '../actions/importer/status_entities';
import { timelineDelete } from '../actions/timelines_typed';
import { me } from '../initial_state';
import type { StatusShape } from '../models/status';

export const FilterDirect = 1;
export const FilterBoost = 2;
export const FilterReply = 4;
export const FilterQuote = 8;

const initialState = Map<string, number>();

type TimelineFilterStatus = Pick<
  StatusShape,
  'id' | 'visibility' | 'account' | 'in_reply_to_account_id'
> & {
  // The normalized API payload preserves explicit nulls for these fields.
  [Field in 'reblog' | 'in_reply_to_id' | 'quote']?: StatusShape[Field] | null;
};

function updateFilterFlags(
  state: typeof initialState,
  status: TimelineFilterStatus,
) {
  let flags = status.visibility === 'direct' ? FilterDirect : 0;
  if (status.account !== me) {
    if (status.reblog !== null) flags |= FilterBoost;
    if (status.in_reply_to_id !== null && status.in_reply_to_account_id !== me)
      flags |= FilterReply;
    if (status.quote !== null) flags |= FilterQuote;
  }
  return flags ? state.set(status.id, flags) : state.remove(status.id);
}

// Keep timeline eligibility independent of changes to likes, bookmarks and
// other status fields that cannot affect which posts a column displays.
export function timelineStatusFilters(
  state = initialState,
  action: UnknownAction,
) {
  if (importStatusEntities.match(action)) {
    return state.withMutations((draft) => {
      for (const status of action.payload.statuses) updateFilterFlags(draft, status);
    });
  }
  if (action.type === STATUS_IMPORT)
    return updateFilterFlags(state, action.status as TimelineFilterStatus);
  if (timelineDelete.match(action))
    return state.removeAll([action.payload.statusId, ...action.payload.references]);
  return state;
}
