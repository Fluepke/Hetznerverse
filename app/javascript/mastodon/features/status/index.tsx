import { memo, useCallback, useEffect, useRef, useState } from 'react';

import { defineMessages, FormattedMessage, useIntl } from 'react-intl';

import classNames from 'classnames';
import { useParams } from 'react-router';

import { Helmet } from '@unhead/react/helmet';

import { statusInteraction } from '@/mastodon/actions/interactions_typed';
import { fetchStatus } from '@/mastodon/actions/statuses';
import { ToggleIconButton } from '@/mastodon/components/button';
import { Column } from '@/mastodon/components/column';
import {
  ColumnHeader,
  ColumnSettingsMenu,
} from '@/mastodon/components/column_header';
import { DisplayNameSimple } from '@/mastodon/components/display_name/simple';
import { LoadingIndicator } from '@/mastodon/components/loading_indicator';
import {
  FOCUS_TARGET,
  NavigationFocusTarget,
} from '@/mastodon/components/navigation_focus_target';
import { Scrollable } from '@/mastodon/components/scrollable_list/components';
import { Status as Status } from '@/mastodon/components/status';
import { useTextForScreenReader } from '@/mastodon/components/status/hooks';
import {
  StatusBookmarkActiveIcon,
  StatusBookmarkIcon,
} from '@/mastodon/components/status/icons';
import { StatusMenuItems } from '@/mastodon/components/status/menu_items';
import { ScrollContainer } from '@/mastodon/containers/scroll_container';
import { useExpandedStatus } from '@/mastodon/hooks/useStatus';
import {
  getAncestorsIds,
  getDescendantsIds,
} from '@/mastodon/selectors/contexts';
import { useAppDispatch, useAppSelector } from '@/mastodon/store';
import { getStatusSearchText } from '@/mastodon/utils/status_search_text';

import { BundleColumnError } from '../ui/components/bundle_column_error';
import { useColumnsContext } from '../ui/util/columns_context';
import {
  attachFullscreenListener,
  detachFullscreenListener,
  isFullscreen,
} from '../ui/util/fullscreen';

import { RefreshController } from './components/refresh_controller';
import classes from './styles.module.scss';

const messages = defineMessages({
  revealAll: {
    id: 'status.show_more_all',
    defaultMessage: 'Show more for all',
  },
  hideAll: { id: 'status.show_less_all', defaultMessage: 'Show less for all' },
  statusTitleWithAttachments: {
    id: 'status.title.with_attachments',
    defaultMessage:
      '{user} posted {attachmentCount, plural, one {an attachment} other {# attachments}}',
  },
  detailedStatus: {
    id: 'status.detailed_status',
    defaultMessage: 'Detailed conversation view',
  },
});

export const StatusPage: React.FC = () => {
  const { statusId } = useParams<{ acct: string; statusId: string }>();
  const { multiColumn } = useColumnsContext();
  const intl = useIntl();
  const dispatch = useAppDispatch();

  const [fullscreen, setFullscreen] = useState(isFullscreen);
  useEffect(() => {
    const handler = () => {
      setFullscreen(isFullscreen());
    };
    attachFullscreenListener(handler);

    return () => {
      detachFullscreenListener(handler);
    };
  });

  const status = useExpandedStatus(statusId);
  useEffect(() => {
    dispatch(
      fetchStatus(statusId, { forceFetch: true, alsoFetchContext: true }),
    );
  }, [dispatch, statusId]);
  const isLoading = useAppSelector(
    (state) => !!state.statuses.getIn([statusId, 'isLoading']),
  );

  const ancestorIds = useAppSelector((state) =>
    getAncestorsIds(state, statusId),
  );
  const descendantIds = useAppSelector((state) =>
    getDescendantsIds(state, statusId),
  );
  const newReplyIds = useNewReplies({ statusId, descendantIds });

  const screenReaderText = useTextForScreenReader({ status });

  // Set initial scroll position once the main post and its ancestors have loaded.
  // (If there are no ancestors, there's no need to scroll.)
  // Subsequent in-thread post navigation is handled by NavigationFocusTarget.
  const mainStatusRef = useRef<HTMLDivElement>(null);
  const preventInitialPageScrollRef = useRef(false);
  const hasStatus = !!status;
  const lastScrolledRef = useRef<{ statusId: string; ancestors: number }>(null);
  useEffect(() => {
    if (preventInitialPageScrollRef.current) {
      return;
    }
    const node = mainStatusRef.current;
    if (!node) {
      lastScrolledRef.current = null;
      return;
    }

    const last = lastScrolledRef.current;
    if (last?.statusId !== statusId || last.ancestors < ancestorIds.length) {
      node.scrollIntoView(true);
    }
    lastScrolledRef.current = { statusId, ancestors: ancestorIds.length };
  }, [statusId, ancestorIds.length, isLoading, hasStatus]);

  // If focus & scroll position was handled by NavigationFocusTarget,
  // we prevent it in the effect above
  const onAfterNavigationFocus = useCallback((wasFocusSet: boolean) => {
    preventInitialPageScrollRef.current = wasFocusSet;
  }, []);

  const handleBookmarkClick = useCallback(() => {
    dispatch(
      statusInteraction({
        statusId,
        intent: 'bookmark',
        contextType: 'detailed',
      }),
    );
  }, [dispatch, statusId]);

  if (!hasStatus && isLoading) {
    return (
      <Column>
        <LoadingIndicator />
      </Column>
    );
  }

  if (!hasStatus) {
    return <BundleColumnError multiColumn={multiColumn} errorType='routing' />;
  }

  const { account } = status;
  const isLocal = !account.acct.includes('@');
  const isIndexable = !account.noindex;

  const columnTitle =
    status.visibility === 'direct' ? (
      <FormattedMessage
        id='status.title.message'
        defaultMessage='Message by {name}'
        values={{
          name: <DisplayNameSimple account={account} />,
        }}
      />
    ) : (
      <FormattedMessage
        id='status.title'
        defaultMessage='Post by {name}'
        values={{
          name: <DisplayNameSimple account={account} />,
        }}
      />
    );

  const accountName = account.display_name || account.username;
  const searchText = getStatusSearchText(status);
  const titleText =
    searchText &&
    (searchText.length > 30 ? `${searchText.slice(0, 30)}…` : searchText);

  const pageTitle = titleText
    ? `${accountName}: "${titleText}"`
    : intl.formatMessage(messages.statusTitleWithAttachments, {
        user: accountName,
        attachmentCount: status.media_attachments.length,
      });

  return (
    <Column
      bindToDocument={!multiColumn}
      label={intl.formatMessage(messages.detailedStatus)}
    >
      <ColumnHeader
        withBackButton
        title={columnTitle}
        extraButtons={
          <>
            <ToggleIconButton
              size='sm'
              variant='ghost'
              active={status.bookmarked}
              expandHitArea={2}
              icon={
                status.bookmarked
                  ? StatusBookmarkActiveIcon
                  : StatusBookmarkIcon
              }
              onClick={handleBookmarkClick}
            >
              {!status.bookmarked ? (
                <FormattedMessage id='status.save' defaultMessage='Save post' />
              ) : (
                <FormattedMessage
                  id='status.remove_from_saved'
                  defaultMessage='Remove from Saved'
                />
              )}
            </ToggleIconButton>
            <ColumnSettingsMenu
              label={
                <FormattedMessage
                  id='status.options'
                  defaultMessage='Post options'
                />
              }
            >
              <StatusMenuItems statusId={status.id} contextType='detailed' />
            </ColumnSettingsMenu>
          </>
        }
      />

      <ScrollContainer scrollKey='thread'>
        <Scrollable className={classNames({ fullscreen })}>
          {
            // Length needs to be greater than 1, as ancestorIds includes the current root ID.
            ancestorIds.length > 1 && (
              <div className={classNames(classes.thread, 'item-list')}>
                <StatusRelativeList statusIds={ancestorIds} rootId={statusId} />
              </div>
            )
          }

          <NavigationFocusTarget
            scrollIntoViewOnFocus
            key={statusId}
            as='div'
            focusTargetName={FOCUS_TARGET.POST}
            className={classNames('item-list', classes.mainStatus)}
            tabIndex={0}
            ref={mainStatusRef}
            onAfterFocus={onAfterNavigationFocus}
            aria-label={screenReaderText}
          >
            <Status id={statusId} contextType='detailed' />
          </NavigationFocusTarget>

          {descendantIds.length > 0 && (
            <div className={classNames(classes.thread, 'item-list')}>
              <StatusRelativeList
                statusIds={descendantIds}
                rootId={statusId}
                highlightIds={newReplyIds}
              />
            </div>
          )}

          <div className={classes.threadEnd}>
            {descendantIds.length > 0 ? (
              <FormattedMessage
                id='status.thread_end'
                defaultMessage='You’ve reached the end of the conversation.'
              />
            ) : (
              <FormattedMessage
                id='status.thread_none'
                defaultMessage='Nothing else has been added to the conversation yet.'
              />
            )}
          </div>

          <RefreshController
            isLocal={isLocal}
            statusId={status.id}
            statusCreatedAt={status.created_at}
          />
        </Scrollable>
      </ScrollContainer>

      <Helmet>
        <title>{pageTitle}</title>
        <meta
          name='robots'
          content={isLocal && isIndexable ? 'all' : 'noindex'}
        />
        <link rel='canonical' href={status.url ?? status.uri} />
      </Helmet>
    </Column>
  );
};

const StatusRelativeList = memo(function StatusRelativeList({
  statusIds,
  rootId,
  highlightIds,
}: {
  statusIds: string[];
  rootId: string;
  highlightIds?: ReadonlySet<string>;
}) {
  const replies: React.ReactNode[] = [];
  statusIds.forEach((statusId, index) => {
    // Keep the root in the input so the last ancestor still links to it.
    if (statusId === rootId) return;
    replies.push(
      <Status
        key={statusId}
        id={statusId}
        rootId={rootId}
        contextType='thread'
        nextId={statusIds[index + 1]}
        shouldHighlightOnMount={highlightIds?.has(statusId)}
      />,
    );
  });
  return replies;
});

const noNewReplies: ReadonlySet<string> = new Set();

/**
 * Hook to determine new replies.
 */
function useNewReplies({
  statusId,
  descendantIds,
}: {
  statusId: string;
  descendantIds: string[];
}) {
  const [prevStatusId, setPrevStatusId] = useState(statusId);
  const [prevDescendantIds, setPrevDescendantIds] = useState(descendantIds);
  const [newReplyIds, setNewReplyIds] = useState(noNewReplies);

  // If the status or descendants change, detect new replies.
  if (prevStatusId !== statusId || prevDescendantIds !== descendantIds) {
    setPrevStatusId(statusId);
    setPrevDescendantIds(descendantIds);

    // If it's the same status and we have descendants, recalculate new ones.
    if (prevStatusId === statusId && prevDescendantIds.length > 0) {
      const previousIds = new Set(prevDescendantIds);
      const addedIds = new Set(
        descendantIds.filter((id) => !previousIds.has(id)),
      );

      if (addedIds.size > 0) {
        setNewReplyIds(addedIds);
      }
    } else {
      // ...otherwise reset.
      setNewReplyIds(noNewReplies);
    }
  }

  return newReplyIds;
}

// eslint-disable-next-line import/no-default-export
export default StatusPage;
