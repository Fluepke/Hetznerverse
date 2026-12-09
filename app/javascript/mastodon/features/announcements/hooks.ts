import { useEffect } from 'react';

import type {
  List as ImmutableList,
  Record as ImmutableRecord,
} from 'immutable';

import {
  fetchAnnouncements,
  showAnnouncements,
} from '@/mastodon/actions/announcements';
import type { ApiAnnouncementJSON } from '@/mastodon/api_types/announcements';
import type { RootState } from '@/mastodon/store';
import {
  createAppSelector,
  useAppDispatch,
  useAppSelector,
} from '@/mastodon/store';

type AnnouncementItem = ImmutableRecord<ApiAnnouncementJSON>;

type AnnouncementsState = ImmutableRecord<{
  items: ImmutableList<AnnouncementItem>;
  isLoading: boolean;
  show: boolean;
}>;

const selectItems = (state: RootState) =>
  (state.announcements as AnnouncementsState).get('items');

const selectUnreadCount = createAppSelector([selectItems], (items) =>
  items.count((item) => !item.get('read')),
);

const selectSummary = createAppSelector(
  [
    selectItems,
    selectUnreadCount,
    (state) => (state.announcements as AnnouncementsState).get('show'),
  ],
  (items, unreadAnnouncementCount, shouldShowAnnouncements) => ({
    hasAnnouncements: !items.isEmpty(),
    hasUnreadAnnouncements: unreadAnnouncementCount > 0,
    shouldShowAnnouncements,
    unreadAnnouncementCount,
  }),
);

export function useHasAnnouncements({
  fetch = true,
}: { fetch?: boolean } = {}) {
  const dispatch = useAppDispatch();
  const summary = useAppSelector(selectSummary);
  const { hasUnreadAnnouncements } = summary;

  useEffect(() => {
    if (hasUnreadAnnouncements) {
      dispatch(showAnnouncements());
    }
  }, [hasUnreadAnnouncements, dispatch]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      if (fetch) {
        dispatch(fetchAnnouncements());
      }
    }, 700);

    return () => {
      clearTimeout(timeout);
    };
  }, [fetch, dispatch]);

  return summary;
}
