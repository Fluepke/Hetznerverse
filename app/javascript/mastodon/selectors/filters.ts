import type { StatusContextType } from '@/mastodon/components/status/types';
import type { RootState } from '@/mastodon/store';
import { createAppSelector } from '@/mastodon/store/typed_functions';
import { toServerSideType } from '@/mastodon/utils/filters';

import { selectExpandedStatus } from './statuses';

export interface FilterShape {
  id: string;
  title: string;
  context: string[];
  expires_at: string | null;
  filter_action: 'hide' | 'blur' | 'warn';
}

// TODO: move to `app/javascript/mastodon/models` and use more globally
type Filter = Immutable.Map<string, unknown>;

// TODO: move to `app/javascript/mastodon/models` and use more globally
type FilterResult = Immutable.Map<string, unknown>;

const selectFilterRules = (state: RootState) =>
  state.filters as Immutable.Map<string, Filter>;

const getFiltersForContext = createAppSelector(
  [selectFilterRules, (_, contextType?: string) => contextType],
  (filters, contextType) => {
    if (!contextType) {
      return null;
    }

    const now = new Date();
    const serverSideType = toServerSideType(contextType);

    return filters.filter((filter) => {
      const context = filter.get('context') as Immutable.List<string>;
      const expiration = filter.get('expires_at') as Date | null;
      return (
        context.includes(serverSideType) &&
        (expiration === null || expiration > now)
      );
    });
  },
);

export const getFilters = (
  state: RootState,
  { contextType }: { contextType?: string },
) => getFiltersForContext(state, contextType);

export const selectPlainFilters = createAppSelector(
  [getFiltersForContext],
  (filters) => {
    if (!filters) {
      return null;
    }
    return filters.toJS() as unknown as Record<string, FilterShape>;
  },
);

const noStatusFilters = { filters: [] as FilterShape[], filterAction: null };

const selectStatusFiltersWithRules = createAppSelector(
  [
    (state, statusId?: string | null) =>
      selectExpandedStatus(state, statusId ?? undefined),
    (state, _statusId, contextType?: StatusContextType) =>
      selectPlainFilters(state, contextType),
    (state) => state.meta.get('me') as string | undefined,
    (_, _statusId, contextType?: StatusContextType) => contextType,
  ],
  (status, filters, currentAccountId, contextType) => {
    if (!status || !filters || status.account.acct === currentAccountId) {
      return noStatusFilters;
    }

    const results: FilterShape[] = [];
    let filterAction: 'warn' | 'hide' | null = null;
    const warnInsteadOfHide =
      !!contextType &&
      ['detailed', 'bookmarks', 'favourites', 'search'].includes(contextType);

    const filtered = status.reblog?.filtered ?? status.filtered ?? [];
    for (const result of filtered) {
      const filter = filters[result.filter];
      if (!filter) {
        continue;
      }

      if (filter.filter_action === 'hide' && !warnInsteadOfHide) {
        filterAction = 'hide';
      } else if (filter.filter_action !== 'blur') {
        filterAction ??= 'warn';
      }

      results.push(filter);
    }

    return results.length
      ? { filters: results, filterAction }
      : noStatusFilters;
  },
);

export function selectStatusFilters(
  state: RootState,
  statusId?: string | null,
  contextType?: StatusContextType,
) {
  // Avoid expanding the post and account when there are no rules to match.
  if (!statusId || !contextType || selectFilterRules(state).isEmpty())
    return noStatusFilters;

  return selectStatusFiltersWithRules(state, statusId, contextType);
}

export const selectMediaFilters = createAppSelector(
  [selectStatusFilters],
  ({ filters }) =>
    filters
      .filter((filter) => filter.filter_action === 'blur')
      .map((filter) => filter.title),
);

export const getStatusHidden = createAppSelector(
  [
    (state, { contextType }: { contextType: StatusContextType }) =>
      getFiltersForContext(state, contextType),
    (state, { id }: { id: string }) =>
      state.statuses.getIn([id, 'filtered']) as
        | Immutable.List<FilterResult>
        | undefined,
  ],
  (filters, filtered) => {
    if (!filters) {
      return false;
    }

    return filtered?.some(
      (result) =>
        filters.getIn([result.get('filter'), 'filter_action']) === 'hide',
    );
  },
);
