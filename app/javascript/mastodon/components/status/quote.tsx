import type React from 'react';
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { FormattedMessage, useIntl } from 'react-intl';

import classNames from 'classnames';
import { Link } from 'react-router-dom';

import { lruMemoize, weakMapMemoize } from '@reduxjs/toolkit';

import { shouldPolyfill } from '@formatjs/intl-durationformat/should-polyfill.js';
import { PlayIcon } from '@phosphor-icons/react';

import { revealAccount } from '@/mastodon/actions/accounts_typed';
import { cancelPasteLinkCompose } from '@/mastodon/actions/compose_typed';
import { fetchStatus } from '@/mastodon/actions/statuses';
import type {
  ApiAudioAttachmentJSON,
  ApiGifvAttachmentJSON,
  ApiImageAttachmentJSON,
  ApiVideoAttachmentJSON,
} from '@/mastodon/api_types/media_attachments';
import { useToggle } from '@/mastodon/hooks/useToggle';
import { domain } from '@/mastodon/initial_state';
import type {
  AccountStatusShape,
  MediaAttachmentShape,
  QuotedStatus as TQuotedStatus,
} from '@/mastodon/models/status';
import {
  getAccountHidden as selectAccountHidden,
  selectPlainAccount,
} from '@/mastodon/selectors/accounts';
import { selectStatusFilters } from '@/mastodon/selectors/filters';
import {
  selectAccountStatus,
  selectStatusLoadingState,
} from '@/mastodon/selectors/statuses';
import { useAppDispatch, useAppSelector } from '@/mastodon/store';
import type { RootState } from '@/mastodon/store';
import { parseHtmlFragment } from '@/mastodon/utils/html';

import { Avatar } from '../avatar';
import { Button } from '../button';
import { Card, CardBody, CardTitle, PrimaryCardLink } from '../card';
import { DisplayName } from '../display_name';
import { DisplayNameSimple } from '../display_name/simple';
import { EmojiHTML } from '../emoji/html';
import { Icon } from '../icon';
import { PopoverMenuCard } from '../menu/card';
import { RelativeTimestamp } from '../relative_timestamp';
import { MeasuringArticleContext } from '../scrollable_list/measurement_context';
import { Skeleton } from '../skeleton';

import {
  onStatusLinksDisabled,
  useStatusContext,
  useStatusNavigation,
} from './hooks';
import { StatusImage, StatusImageGrid } from './image';
import classes from './quote.module.scss';
import { accountStatusLinkProps, statusLink } from './utils';

type StatusQuoteProps = TQuotedStatus & { parentId: string };

export const StatusQuote = memo(function StatusQuote(props: StatusQuoteProps) {
  const quoteError = useQuoteError(props);

  if (quoteError) {
    return (
      <Card unclickable>
        <CardBody className={classNames(classes.body, classes.error)} noClamp>
          {quoteError}
        </CardBody>
      </Card>
    );
  }

  const quotedId = props.quoted_status;
  if (!quotedId) {
    return null;
  }

  return <QuotedStatus id={quotedId} />;
});

export const StatusQuotePending: React.FC = () => {
  const dispatch = useAppDispatch();
  const onCancel = useCallback(() => {
    dispatch(cancelPasteLinkCompose());
  }, [dispatch]);

  return (
    <Card onDelete={onCancel}>
      <CardTitle
        className={classes.title}
        image={<Skeleton width={20} height={20} style={{ display: 'block' }} />}
        afterContent={<Skeleton width='5ch' />}
      >
        <Skeleton className='display-name__html' width='10ch' />
      </CardTitle>
      <CardBody className={classes.body} noClamp>
        <Skeleton width='100%' />
        <Skeleton width='100%' />
      </CardBody>
    </Card>
  );
};

const getQuotedStatusText = weakMapMemoize((status: AccountStatusShape) => {
  const html = status.spoilerHtml
    ? (status.translation?.spoilerHtml ?? status.spoilerHtml)
    : (status.translation?.contentHtml ?? status.contentHtml);
  return parseHtmlFragment(html).textContent;
});

export const QuotedStatusText: React.FC<{ id: string }> = ({ id }) => {
  const status = useAppSelector((state) => selectAccountStatus(state, id));
  if (!status) return null;

  return (
    <span lang={status.translation?.language ?? status.language}>
      {getQuotedStatusText(status)}
    </span>
  );
};

export const QuotedStatus: React.FC<{
  id: string;
  clamp?: boolean;
  onDelete?: () => void;
  disableOpen?: boolean;
}> = ({ id, clamp, onDelete, disableOpen = false }) => {
  const status = useAppSelector((state) => selectAccountStatus(state, id));
  const { contextType, variant } = useStatusContext();
  const lazyAvatar = variant === 'feed' || variant === 'thread';

  const { onOpenClick } = useStatusNavigation({
    status,
    contextType,
  });

  if (!status) {
    return null;
  }

  const statusTo = {
    pathname: statusLink(status),
    state: { reference: 'status' },
  };

  return (
    <Card
      onDelete={onDelete}
      onClick={!disableOpen ? onOpenClick : undefined}
      onAuxClick={!disableOpen ? onOpenClick : undefined}
      unclickable={disableOpen}
    >
      <CardTitle
        className={classes.title}
        image={
          !disableOpen ? (
            <Link
              {...accountStatusLinkProps(status.account)}
              role='presentation'
              tabIndex={-1}
              className={classes.accountLink}
            >
              <Avatar account={status.account} lazyLoad={lazyAvatar} />
            </Link>
          ) : (
            <Avatar account={status.account} lazyLoad={lazyAvatar} />
          )
        }
        afterContent={
          !disableOpen ? (
            <Link to={statusTo}>
              <RelativeTimestamp timestamp={status.created_at} />
            </Link>
          ) : (
            <RelativeTimestamp timestamp={status.created_at} />
          )
        }
      >
        {!disableOpen ? (
          <Link
            {...accountStatusLinkProps(status.account)}
            className={classNames(classes.accountLink, classes.accountName)}
          >
            <DisplayName account={status.account} variant='noDomain' />
          </Link>
        ) : (
          <DisplayName
            account={status.account}
            variant='noDomain'
            className={classes.accountName}
          />
        )}
      </CardTitle>

      <CardBody className={classes.body} noClamp={!clamp}>
        <QuotedStatusBody status={status} linkStatus={!onDelete} />
      </CardBody>

      {!disableOpen && (
        <PrimaryCardLink as={Link} to={statusTo} tabIndex={-1} aria-hidden />
      )}

      {!status.spoilerHtml && (
        <QuotedStatusLink status={status} lazyAvatar={lazyAvatar} />
      )}
    </Card>
  );
};

const QuotedStatusBody: React.FC<{
  status: AccountStatusShape;
  linkStatus?: boolean;
}> = ({ status, linkStatus = true }) => {
  const attachments = status.media_attachments;
  const mainAttachment = attachments.find(
    (
      attachment,
    ): attachment is
      | MediaAttachmentShape<ApiAudioAttachmentJSON>
      | MediaAttachmentShape<ApiVideoAttachmentJSON> =>
      attachment.type === 'audio' || attachment.type === 'video',
  );
  const imageAttachments = attachments.filter(
    (
      attachment,
    ): attachment is MediaAttachmentShape<
      ApiImageAttachmentJSON | ApiGifvAttachmentJSON
    > => attachment.type === 'gifv' || attachment.type === 'image',
  );
  const sensitive = status.sensitive;

  const poll = useAppSelector((state) => state.polls[status.poll ?? '']);
  const inReplyToAccount = useAppSelector((state) =>
    selectPlainAccount(state, status.in_reply_to_account_id),
  );

  const { contextType } = useStatusContext();
  const measuring = useContext(MeasuringArticleContext);

  if (status.spoilerHtml) {
    return (
      <div className={classes.spoiler}>
        <FormattedMessage
          id='compose.quote.spoiler'
          defaultMessage='Content:'
          description='Comes before user-provided spoiler description'
        />
        &nbsp;
        <EmojiHTML
          as='span'
          htmlString={status.translation?.spoilerHtml ?? status.spoilerHtml}
          lang={status.translation?.language ?? status.language}
          extraEmojis={status.emojis}
        />
      </div>
    );
  }

  // Show reply or thread text.
  let reply: React.ReactNode = null;
  if (
    status.in_reply_to_account_id === status.account.id &&
    contextType !== 'notifications'
  ) {
    reply = (
      <FormattedMessage
        id='status.continued_thread'
        defaultMessage='Continued thread'
      />
    );
  } else if (inReplyToAccount && contextType !== 'notifications') {
    reply = (
      <FormattedMessage
        id='status.replied_to'
        defaultMessage='Replied to {name}'
        values={{
          name: <DisplayNameSimple account={inReplyToAccount} />,
        }}
      />
    );
  }

  const text = (status.translation?.contentHtml ?? status.contentHtml).trim();

  return (
    <>
      {!!reply && <p className={classes.reply}>{reply}</p>}

      {text && (
        <EmojiHTML
          htmlString={text}
          extraEmojis={status.emojis}
          lang={status.translation?.language ?? status.language}
          onElement={onStatusLinksDisabled}
          extraArgs={status}
        />
      )}

      {poll && (
        <div className={classes.spoiler}>
          <FormattedMessage
            id='compose.quote.poll'
            defaultMessage='Poll {sep} {isOpen, select, open {Accepting responses} other {Closed}}'
            values={{
              isOpen: poll.expired ? 'closed' : 'open',
              sep: <>&bull;</>,
            }}
          />
        </div>
      )}

      {mainAttachment?.type === 'audio' && (
        <div
          className={classNames(classes.media, classes.spoiler)}
          aria-label={mainAttachment.description}
        >
          <QuotedMediaDuration
            seconds={mainAttachment.meta?.original?.duration}
            audio
          />
        </div>
      )}

      {mainAttachment?.type === 'video' && (
        <div className={classes.media}>
          <StatusImage
            lazyLoad
            statusId={linkStatus ? status.id : undefined}
            attachment={mainAttachment}
            sensitive={sensitive}
            aria-label={mainAttachment.description}
          >
            <div className={classes.videoDuration}>
              <Icon icon={PlayIcon} weight='fill' />

              <QuotedMediaDuration
                seconds={mainAttachment.meta?.original?.duration}
              />
            </div>
          </StatusImage>
        </div>
      )}

      {imageAttachments.length > 0 && (
        <StatusImageGrid
          className={classes.media}
          count={imageAttachments.length}
        >
          {imageAttachments.map((attachment, index) => (
            <StatusImage
              lazyLoad
              measurementOnly={measuring}
              showAlt
              statusId={linkStatus ? status.id : undefined}
              attachment={attachment}
              sensitive={sensitive}
              key={attachment.id}
              aria-label={attachment.description}
              index={index}
            />
          ))}
        </StatusImageGrid>
      )}
    </>
  );
};

let durationPolyfill: Promise<boolean> | undefined;

// Quote previews remount as they scroll back into view.
const formatMediaDuration = lruMemoize(
  (intl: ReturnType<typeof useIntl>, totalSeconds: number) =>
    intl.formatDuration(
      {
        hours: Math.floor(totalSeconds / 3600),
        minutes: Math.floor((totalSeconds % 3600) / 60),
        seconds: totalSeconds % 60,
      },
      { style: 'digital', hoursDisplay: 'auto' },
    ),
  { maxSize: 128 },
);

function useMediaDuration(duration: number | undefined) {
  const intl = useIntl();
  const [hasFormatter, setHasFormatter] = useState(() => !shouldPolyfill());

  useEffect(() => {
    if (!duration || hasFormatter) return;

    durationPolyfill ??=
      import('@formatjs/intl-durationformat/polyfill-force.js')
        .then(() => true)
        .catch((error: unknown) => {
          durationPolyfill = undefined;
          console.error('Could not load the media duration formatter', error);
          return false;
        });

    let active = true;
    void durationPolyfill.then((loaded) => {
      if (active && loaded) setHasFormatter(true);
    });
    return () => {
      active = false;
    };
  }, [duration, hasFormatter]);

  return useMemo(
    () =>
      duration && hasFormatter
        ? formatMediaDuration(intl, Math.floor(duration))
        : '',
    [duration, hasFormatter, intl],
  );
}

const QuotedMediaDuration: React.FC<{
  seconds?: number;
  audio?: boolean;
}> = ({ seconds, audio }) => {
  const duration = useMediaDuration(seconds);
  return audio ? (
    <FormattedMessage
      id='compose.quote.audio'
      defaultMessage='Audio file {duration}'
      values={{ duration: duration ? `(${duration})` : '' }}
    />
  ) : (
    duration
  );
};

const QuotedStatusLink: React.FC<{
  status: AccountStatusShape;
  lazyAvatar: boolean;
}> = ({ status, lazyAvatar }) => {
  const quotedPost = useAppSelector((state) =>
    selectAccountStatus(state, status.quote?.quoted_status),
  );

  let link: React.ReactNode = null;

  if (quotedPost) {
    link = (
      <Link
        to={`/@${quotedPost.account.acct}/${quotedPost.id}`}
        className={classes.nestedQuote}
      >
        <Avatar account={quotedPost.account} lazyLoad={lazyAvatar} />
        <FormattedMessage
          id='status.quote.nested.title'
          defaultMessage='Post from {author}'
          values={{
            author: <DisplayNameSimple account={quotedPost.account} />,
          }}
          tagName='strong'
        />
        &bull;
        <RelativeTimestamp timestamp={quotedPost.created_at} />
      </Link>
    );
  }

  if (status.card) {
    if (new URL(status.card.url).host === domain) {
      link = <Link to={status.card.url}>{status.card.url}</Link>;
    } else {
      link = (
        <a href={status.card.url} target='_blank' rel='noopener'>
          {status.card.url}
        </a>
      );
    }
  }

  const collection = status.tagged_collections[0];
  if (collection) {
    link = <Link to={`/collections/${collection.id}`}>{collection.url}</Link>;
  }

  if (!link) {
    return null;
  }

  return <CardBody noClamp>{link}</CardBody>;
};

const getQuoteErrorView = weakMapMemoize(
  (
    loading: ReturnType<typeof selectStatusLoadingState>,
    filter: ReturnType<typeof selectStatusFilters>,
    hiddenAccount: boolean,
  ) => ({ ...loading, ...filter, hiddenAccount }),
);

function selectQuoteErrorView(
  state: RootState,
  quoteId: StatusQuoteProps['quoted_status'],
  contextType: ReturnType<typeof useStatusContext>['contextType'],
) {
  const loading = selectStatusLoadingState(state, quoteId, contextType);
  const filter = selectStatusFilters(state, quoteId, contextType);
  const accountId = loading.status?.account.id;
  const hiddenAccount = !!(accountId && selectAccountHidden(state, accountId));

  return getQuoteErrorView(loading, filter, hiddenAccount);
}

function useQuoteError({
  quoted_status: quoteId,
  state: quoteState,
  parentId,
}: StatusQuoteProps) {
  const { contextType } = useStatusContext();
  const {
    state: loadingState,
    status: quote,
    filters,
    filterAction,
    hiddenAccount,
  } = useAppSelector((state) =>
    selectQuoteErrorView(state, quoteId, contextType),
  );

  const accountId = quote?.account.id;
  const quoteAuthorName = quote?.account.acct;
  const accountDomain = quoteAuthorName?.split('@')[1];
  const dispatch = useAppDispatch();
  const onRevealAccount = useCallback(() => {
    if (accountId) {
      dispatch(revealAccount({ id: accountId }));
    }
  }, [dispatch, accountId]);

  let message: React.ReactNode = null;
  let action: VoidFunction | null = null;
  const [reference, setReference] = useState<HTMLButtonElement | null>(null);
  const [revealed, { onTrue: onRevealQuote }] = useToggle();
  const [showInfo, { onFalse: onHideInfo, onToggle: onInfoToggle }] =
    useToggle();

  const shouldFetchQuote =
    !quote?.isLoading &&
    quoteState !== 'deleted' &&
    loadingState === 'not-found';
  useEffect(() => {
    if (shouldFetchQuote && quoteId) {
      dispatch(
        fetchStatus(quoteId, {
          parentQuotePostId: parentId,
          alsoFetchContext: false,
        }),
      );
    }
  }, [shouldFetchQuote, dispatch, quoteId, parentId]);

  const intl = useIntl();
  const filterNames = intl.formatList(filters.map(({ title }) => title));

  if (quoteState === 'pending') {
    return (
      <>
        <FormattedMessage
          id='status.quote_error.pending_approval'
          defaultMessage='Post pending'
        />

        <Button
          size='xs'
          variant='ghost'
          onClick={onInfoToggle}
          ref={setReference}
          aria-expanded={showInfo}
          className={classes.errorButton}
        >
          <FormattedMessage
            id='learn_more_link.learn_more'
            defaultMessage='Learn more'
          />
        </Button>

        <PopoverMenuCard
          reference={reference}
          onClose={onHideInfo}
          isOpen={showInfo}
          maxWidth={200}
          className={classes.infoPopup}
          placement='bottom-end'
        >
          <FormattedMessage
            id='status.quote_error.pending_approval_popout.body'
            defaultMessage="On Mastodon, you can control whether someone can quote you. This post is pending while we're getting the original author's approval."
            tagName='p'
          />
        </PopoverMenuCard>
      </>
    );
  }

  if (loadingState === 'filtered') {
    message = (
      <FormattedMessage
        id='status.quote_error.filtered_details'
        defaultMessage='Hidden due to your filter “{filters}”'
        values={{ filters: filterNames }}
      />
    );
  } else if (quoteState === 'revoked') {
    message = (
      <FormattedMessage
        id='status.quote_error.revoked'
        defaultMessage='Post removed by author'
      />
    );
  } else if (filterAction === 'warn' && !revealed) {
    action = onRevealQuote;
    message = (
      <FormattedMessage
        id='status.quote_error.filtered_details'
        defaultMessage='Hidden due to your filter “{filters}”'
        values={{ filters: filterNames }}
      />
    );
  } else if (
    (quoteState === 'blocked_account' ||
      quoteState === 'blocked_domain' ||
      quoteState === 'muted_account') &&
    !revealed &&
    accountId
  ) {
    action = onRevealQuote;

    switch (quoteState) {
      case 'blocked_account':
        message = (
          <FormattedMessage
            id='status.quote_error.blocked_account_hint.title'
            defaultMessage="This post is hidden because you've blocked @{name}."
            values={{ name: quoteAuthorName }}
          />
        );
        break;
      case 'blocked_domain':
        message = (
          <FormattedMessage
            id='status.quote_error.blocked_domain_hint.title'
            defaultMessage="This post is hidden because you've blocked {domain}."
            values={{ domain: accountDomain }}
          />
        );
        break;
      case 'muted_account':
        message = (
          <FormattedMessage
            id='status.quote_error.muted_account_hint.title'
            defaultMessage="This post is hidden because you've muted @{name}."
            values={{ name: quoteAuthorName }}
          />
        );
    }
  } else if (
    !quote?.id ||
    quoteState === 'deleted' ||
    quoteState === 'rejected' ||
    quoteState === 'unauthorized'
  ) {
    message = (
      <FormattedMessage
        id='status.quote_error.not_available'
        defaultMessage='Post unavailable'
      />
    );
  } else if (hiddenAccount && accountId) {
    action = onRevealAccount;
    message = (
      <FormattedMessage
        id='status.quote_error.limited_account_hint.title'
        defaultMessage='This account has been hidden by the moderators of {domain}.'
        values={{ domain }}
      />
    );
  }

  if (!message) {
    return null;
  }

  return (
    <>
      {message}

      {action && (
        <Button
          size='xs'
          variant='ghost'
          onClick={action}
          className={classes.errorButton}
        >
          <FormattedMessage
            id='status.quote_error.limited_account_hint.action'
            defaultMessage='Show anyway'
          />
        </Button>
      )}
    </>
  );
}
