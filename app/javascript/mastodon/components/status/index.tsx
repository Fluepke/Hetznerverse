import { memo, useCallback, useId, useMemo, useRef } from 'react';

import classNames from 'classnames';

import { weakMapMemoize } from '@reduxjs/toolkit';

import type { Merge } from 'type-fest';

import { tokenizeText } from '@/mastodon/features/emoji/render';
import { showStatsInFeed } from '@/mastodon/initial_state';
import { selectStatusFilters } from '@/mastodon/selectors/filters';
import {
  getStatusLoadingState,
  selectExpandedStatus,
} from '@/mastodon/selectors/statuses';
import type { RootState } from '@/mastodon/store';
import { useAppSelector } from '@/mastodon/store';
import { parseHtmlFragment } from '@/mastodon/utils/html';

import type { HotkeyHandlerFunction } from '../hotkeys';
import { Hotkeys } from '../hotkeys';
import { Poll } from '../poll';

import { StatusActionBar } from './action_bar';
import { StatusAttachmentContent } from './attachments';
import { StatusContent } from './content';
import { StatusHashtagBar } from './hashtag_bar';
import { computeHashtagBarForStatus } from './hashtag_utils';
import { StatusHeader } from './header';
import {
  StatusContext,
  useStatusHandlersWithFilters,
  useTextForScreenReader,
} from './hooks';
import type { StatusHandlers } from './hooks';
import { StatusMeta } from './meta';
import { StatusPrepend } from './prepend';
import { StatusQuote } from './quote';
import classes from './styles.module.scss';
import { TranslateButton } from './translate';
import type {
  StatusContainerProps,
  StatusContextType,
  StatusVariant,
} from './types';
import { StatusWarning } from './warning';

type StatusProps = Merge<
  Omit<StatusContainerProps, 'account'>,
  {
    accountId?: string;
    contextType?: StatusContextType;
    variant?: StatusVariant;
  }
>;

const getStatusReblog = weakMapMemoize(
  ({ status, state }: ReturnType<typeof getStatusLoadingState>) => {
    if (!status) {
      return { state };
    }
    if (!status.reblog) {
      return { status, state };
    }

    const { reblog, ...statusRest } = status;
    return {
      status: reblog,
      parent: statusRest,
      state,
    };
  },
);

const getStatusView = weakMapMemoize(
  (
    post: ReturnType<typeof getStatusReblog>,
    filterResult: ReturnType<typeof selectStatusFilters>,
    isNextReplyingToMe: boolean,
  ) => ({ ...post, filterResult, isNextReplyingToMe }),
);

function selectStatusView(
  state: RootState,
  id: string | null | undefined,
  contextType?: StatusContextType,
  nextId?: string,
) {
  const filters = selectStatusFilters(state, id, contextType);
  const post = getStatusReblog(
    getStatusLoadingState(
      selectExpandedStatus(state, id),
      filters.filterAction,
    ),
  );
  // Boosts can have different filter results from the post that they show.
  const filterResult =
    post.status?.id === id
      ? filters
      : selectStatusFilters(state, post.status?.id, contextType);
  const isNextReplyingToMe =
    !!nextId &&
    !!post.status &&
    state.statuses.getIn([nextId, 'in_reply_to_id']) === post.status.id;
  return getStatusView(post, filterResult, isNextReplyingToMe);
}

// These elements can be handled differently by document and fragment parsing.
const contextSensitiveHtml =
  /<\/?(?:html|head|body|table|tbody|thead|tfoot|tr|td|th|caption|colgroup|col|template|select|optgroup|option|noscript)\b/i;

// Posts give up their content tree offscreen. Keep a bounded set of the
// detached, read-only fragments used by the renderer and screen reader label.
const statusHtmlFragments = new Map<string, DocumentFragment>();
const statusHtmlFragmentLimit = 128;
const plainParagraphs = new Map<
  string,
  { text: string; element: React.ReactElement }
>();

function getPlainParagraph(html: string) {
  const cached = plainParagraphs.get(html);
  if (cached) return cached;

  if (!html.startsWith('<p>') || !html.endsWith('</p>')) return;

  const text = html.slice(3, -4);
  // Leave entities, markup, and browser HTML normalization to the parser.
  if (!text || /[<&\r]/.test(text) || text.includes('\0')) return;
  if (tokenizeText(text).some((token) => typeof token !== 'string')) return;

  const paragraph = { text, element: <p>{text}</p> };
  if (plainParagraphs.size === statusHtmlFragmentLimit) {
    const oldest = plainParagraphs.keys().next();
    if (!oldest.done) plainParagraphs.delete(oldest.value);
  }
  plainParagraphs.set(html, paragraph);
  return paragraph;
}

function getStatusHtmlFragment(html: string) {
  const cached = statusHtmlFragments.get(html);
  if (cached) return cached;

  const fragment = parseHtmlFragment(html);
  if (statusHtmlFragments.size === statusHtmlFragmentLimit) {
    const oldest = statusHtmlFragments.keys().next();
    if (!oldest.done) statusHtmlFragments.delete(oldest.value);
  }
  statusHtmlFragments.set(html, fragment);
  return fragment;
}

// Offscreen placeholders keep the status but drop its rendered contents.
const getHashtagBarForStatus = weakMapMemoize(
  (status: Parameters<typeof computeHashtagBarForStatus>[0]) => {
    const html = status.translation?.contentHtml ?? status.contentHtml;
    const fragment =
      html === html.trim() && !contextSensitiveHtml.test(html)
        ? getStatusHtmlFragment(html)
        : undefined;
    return computeHashtagBarForStatus(status, fragment);
  },
);

export const Status = memo(function Status({
  id,
  muted,
  skipPrepend,
  unfocusable,
  contextType,
  featured,
  isQuotedPost,
  hidden,
  showActions = true,
  children,
  withCounters = showStatsInFeed ?? true,
  withDismiss,
  onOpen,
  showThread,
  shouldHighlightOnMount,
  variant = contextToVariant(contextType),
  nextId,
}: StatusProps) {
  // Select data from store
  const { status, parent, filterResult, isNextReplyingToMe } = useAppSelector(
    (state) =>
      selectStatusView(state, id, contextType, hidden ? undefined : nextId),
  );

  // Display
  const originalHtml = status?.translation?.contentHtml ?? status?.contentHtml;
  const hashtagBar =
    status && !hidden && status.tags.length
      ? getHashtagBarForStatus(status)
      : undefined;
  const statusContent = hashtagBar?.statusContent ?? originalHtml;
  const { originalFragment, plainParagraph } = useMemo(() => {
    if (hidden || status?.hidden || !originalHtml) return {};

    if (statusContent === originalHtml) {
      const plainParagraph = getPlainParagraph(originalHtml);
      if (plainParagraph !== undefined) return { plainParagraph };
    }

    if (contextSensitiveHtml.test(originalHtml)) return {};

    return {
      originalFragment:
        statusContent === originalHtml
          ? getStatusHtmlFragment(originalHtml)
          : statusHtmlFragments.get(originalHtml),
    };
  }, [hidden, originalHtml, status?.hidden, statusContent]);
  const htmlFragment =
    statusContent === originalHtml
      ? originalFragment
      : statusContent
        ? getStatusHtmlFragment(statusContent)
        : undefined;
  const screenReaderText = useTextForScreenReader({
    status: hidden ? undefined : status,
    htmlFragment: originalFragment,
    plainParagraph: plainParagraph?.text,
    reblogAcct: parent?.account.acct,
    isQuote: isQuotedPost,
  });
  const contentWrapperId = useId();

  // Handlers
  const statusHandlers = useStatusHandlersWithFilters(
    { status, contextType, onOpen },
    filterResult,
  );
  const {
    filters,
    isFiltered,
    showDespiteFilter,
    onFilterToggle,
    onTranslate,
    onOpenCallback,
    onOpenClick,
  } = statusHandlers;

  const toggleSensitive = useRef<HotkeyHandlerFunction | null>(null);
  const registerToggleSensitive = useCallback(
    (handler: HotkeyHandlerFunction) => {
      toggleSensitive.current = handler;
      return () => {
        if (toggleSensitive.current === handler) toggleSensitive.current = null;
      };
    },
    [],
  );
  const onToggleSensitive = useCallback((event: KeyboardEvent) => {
    const handler = toggleSensitive.current;
    return handler ? handler(event) : false;
  }, []);
  const statusContext = useMemo(
    () => ({ id, contextType, variant, registerToggleSensitive }),
    [id, contextType, variant, registerToggleSensitive],
  );

  if (!status) {
    return null; // loading state
  }

  const hotkeysProps = {
    statusHandlers,
    muted,
    unfocusable,
    'data-id': id,
    'data-variant': variant,
    onToggleSensitive,
  };

  const isHidden =
    (!showDespiteFilter && isFiltered) ||
    (!!status.spoiler_text && status.hidden);

  if (hidden) {
    return (
      <StatusHotkeys
        {...hotkeysProps}
        className={classNames(!muted && 'focusable')}
      >
        <span>{status.account.display_name || status.account.username}</span>
        {status.spoiler_text && <span>{status.spoiler_text}</span>}
        {!isHidden && <span>{status.content}</span>}
      </StatusHotkeys>
    );
  }

  return (
    <StatusContext.Provider value={statusContext}>
      <StatusHotkeys
        {...hotkeysProps}
        onClick={onOpenClick}
        onAuxClick={onOpenClick}
        className={classNames(
          classes.root,
          variant === 'feed' && classes.variantFeed,
          variant === 'thread' && classes.variantThread,
          variant === 'page' && classes.variantPage,
          isQuotedPost && classes.isQuote,
          shouldHighlightOnMount && classes.isHighlighted,
          status.visibility === 'direct' && classes.isMessage,
          !muted && 'focusable',
        )}
        tabIndex={unfocusable ? undefined : -1}
        data-featured={featured ? 'true' : null}
        aria-label={screenReaderText}
        data-nosnippet={status.account.noindex || undefined}
        data-connect-next={nextId ? isNextReplyingToMe : undefined}
      >
        {!skipPrepend && (
          <StatusPrepend
            status={status}
            reblogId={parent?.id}
            showThread={showThread}
            lazyAvatar={variant !== 'page'}
          />
        )}

        <StatusHeader
          status={status}
          featured={featured}
          lazyAvatar={variant !== 'page'}
        />

        <div
          className={classNames(
            classes.mainWrapper,
            variant === 'thread' &&
              isNextReplyingToMe &&
              !showThread &&
              classes.connectNextReply,
          )}
        >
          <TranslateButton status={status} onTranslate={onTranslate} />

          {(isFiltered || !!status.spoiler_text) && (
            <StatusWarning
              status={status}
              filterWarning={isFiltered ? filters : undefined}
              dismissedFilter={showDespiteFilter}
              onFilterToggle={onFilterToggle}
              wrapperId={contentWrapperId}
            />
          )}

          <div
            className={classNames(
              classes.contentWrapper,
              (isFiltered || !!status.spoiler_text) &&
                classes.contentWarningBlur,
              isHidden && classes.contentWarningBlurActive,
              !showDespiteFilter && isFiltered && classes.isFiltered,
            )}
            id={contentWrapperId}
            inert={isHidden}
          >
            <StatusContent
              status={status}
              statusContent={statusContent}
              htmlFragment={htmlFragment}
              plainParagraph={plainParagraph?.element}
              onReadMore={onOpenCallback}
              onTranslate={onTranslate}
              collapsible={variant !== 'page'}
            >
              {!!status.poll && (
                <Poll
                  pollId={status.poll}
                  statusUrl={status.uri}
                  accountId={status.account.id}
                  lang={status.translation?.language ?? status.language}
                />
              )}

              {(status.media_attachments.length > 0 ||
                status.card ||
                status.tagged_collections.length > 0) && (
                <StatusAttachmentContent status={status} />
              )}

              {status.quote && (
                <StatusQuote {...status.quote} parentId={status.id} />
              )}

              {children}
            </StatusContent>

            {!!hashtagBar?.hashtagsInBar.length && (
              <StatusHashtagBar
                hashtags={hashtagBar.hashtagsInBar}
                accountId={status.account.id}
              />
            )}
          </div>

          {(variant === 'page' || (showActions && !isQuotedPost)) && (
            <footer>
              {showActions && !isQuotedPost && (
                <StatusActionBar
                  statusId={status.id}
                  reblogId={parent?.id}
                  withDismiss={withDismiss}
                  withCounters={withCounters}
                />
              )}

              {variant === 'page' && <StatusMeta status={status} />}
            </footer>
          )}
        </div>
      </StatusHotkeys>
    </StatusContext.Provider>
  );
});

interface StatusHotkeysProps {
  children: React.ReactNode;
  statusHandlers: StatusHandlers;
  onToggleSensitive: HotkeyHandlerFunction;
  muted?: boolean;
  unfocusable?: boolean;
}

const StatusHotkeys = ({
  children,
  statusHandlers: handlers,
  muted,
  unfocusable,
  onToggleSensitive,
  ...props
}: StatusHotkeysProps & React.ComponentPropsWithoutRef<'article'>) => {
  if (muted) {
    return <article {...props}>{children}</article>;
  }

  return (
    <Hotkeys
      {...props}
      as='article'
      handlers={{
        reply: handlers.onReply,
        favourite: handlers.onFavourite,
        boost: handlers.onBoost,
        quote: handlers.onQuote,
        mention: handlers.onMention,
        open: handlers.onOpenCallback,
        openProfile: handlers.onOpenProfile,
        toggleHidden: handlers.onToggleHidden,
        openMedia: handlers.onOpenMedia,
        onTranslate: handlers.onTranslate,
        toggleSensitive: onToggleSensitive,
      }}
      focusable={!unfocusable}
    >
      {children}
    </Hotkeys>
  );
};

function contextToVariant(contextType?: StatusContextType): StatusVariant {
  switch (contextType) {
    case 'composer':
    case 'detailed':
      return 'page';
    case 'thread':
      return 'thread';
    case 'notifications':
    case undefined:
    default:
      return 'feed';
  }
}
