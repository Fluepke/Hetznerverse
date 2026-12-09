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
  boostTargets: Map<string, string>(),
  boosts: Map<string, Set<string>>(),
};

const filterVersions = new WeakMap<object, symbol>();
const filterImports = new WeakMap<object, { from: symbol; ids: string[] }>();

function recordFilterImport(previous: object, next: object, ids: string[]) {
  const from = filterVersions.get(previous) ?? Symbol();
  filterVersions.set(previous, from);
  filterImports.set(next, { from, ids });
}

export function getFilterImportIds(previous: object, next: object) {
  const update = filterImports.get(next);
  return update && update.from === filterVersions.get(previous) ? update.ids : undefined;
}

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
  let boostTargets = state.boostTargets;
  let boosts = state.boosts;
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

      const target = status.reblog ?? undefined;
      const previousTarget = boostTargets.get(status.id);
      if (target === previousTarget) continue;

      if (previousTarget) boosts = removeBoost(boosts, previousTarget, status.id);
      if (target) {
        boostTargets = boostTargets.set(status.id, target);
        boosts = boosts.update(target, Set<string>(), (ids) => ids.add(status.id));
      } else {
        boostTargets = boostTargets.remove(status.id);
      }
    }
  });
  if (direct !== state.direct || content !== state.content) {
    const ids = statuses.map(({ id }) => id);
    if (direct !== state.direct) recordFilterImport(state.direct, direct, ids);
    if (content !== state.content)
      recordFilterImport(state.content, content, ids);
  }
  return direct === state.direct && content === state.content && boosts === state.boosts
    ? state
    : { direct, content, boostTargets, boosts };
}

function removeBoost(boosts: typeof initialState.boosts, target: string, boost: string) {
  const remaining = boosts.get(target)?.remove(boost);
  return remaining?.size ? boosts.set(target, remaining) : boosts.remove(target);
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
    let boosts = state.boosts;
    for (const id of ids) {
      const target = state.boostTargets.get(id);
      if (target) boosts = removeBoost(boosts, target, id);
    }
    return direct === state.direct && content === state.content && boosts === state.boosts
      ? state
      : { direct, content, boosts, boostTargets: state.boostTargets.removeAll(ids) };
  }
  return state;
}
