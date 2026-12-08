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
}>('statuses/importEntities');
