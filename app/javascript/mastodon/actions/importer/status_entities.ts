import { createAction } from '@reduxjs/toolkit';

import type { ApiAccountJSON } from '@/mastodon/api_types/accounts';
import type { ApiFilterJSON } from '@/mastodon/api_types/statuses';
import type { Poll } from '@/mastodon/models/poll';
import type { StatusShape } from '@/mastodon/models/status';

export const importStatusEntities = createAction<{
  accounts: ApiAccountJSON[];
  filters: ApiFilterJSON[];
  polls: Poll[];
  statuses: StatusShape[];
  timelinePage?: {
    timeline: string;
    statusIds: string[];
    next: string | null;
    partial: boolean;
    isLoadingRecent: boolean;
    isLoadingMore: boolean;
    usePendingItems: boolean;
    resolvedGapAfter?: string;
  };
  timelineUpdate?: {
    timeline: string;
    statusId: string;
    inReplyToId: string | null;
    usePendingItems: boolean;
  };
}>('statuses/importEntities');
