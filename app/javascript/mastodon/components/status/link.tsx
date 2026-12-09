import { useContext } from 'react';

import { FormattedMessage } from 'react-intl';

import {
  Card as MediaCard,
  CardDescription,
} from '@/mastodon/features/status/components/card';
import { useAccount } from '@/mastodon/hooks/useAccount';
import { useToggle } from '@/mastodon/hooks/useToggle';
import { useBlurhash } from '@/mastodon/initial_state';
import type { CardShape, ExpandedStatusShape } from '@/mastodon/models/status';
import { decodeIDNA } from '@/mastodon/utils/links';

import { Avatar } from '../avatar';
import { Blurhash } from '../blurhash';
import { Button } from '../button';
import {
  Card,
  CardActions,
  CardBody,
  CardTitle,
  PrimaryCardLink,
} from '../card';
import { DisplayName } from '../display_name';
import { RelativeTimestamp } from '../relative_timestamp';
import { MeasuringArticleContext } from '../scrollable_list/measurement_context';

import classes from './attachments.module.scss';
import { useStatusContext } from './hooks';

export const LinkCard: React.FC<{
  card: CardShape;
  status: ExpandedStatusShape;
}> = ({ card, status }) => {
  const { variant } = useStatusContext();
  const lazyLoad = variant === 'feed' || variant === 'thread';

  if (card.type === 'video' || (card.image && card.width > card.height)) {
    return <LinkEmbedCard card={card} status={status} lazyLoad={lazyLoad} />;
  }

  const providerUrl = new URL(card.provider_url || card.url);

  return (
    <Card lang={card.language ?? undefined}>
      <CardTitle
        afterContent={
          card.published_at && (
            <RelativeTimestamp timestamp={card.published_at} />
          )
        }
      >
        <a
          href={`${providerUrl.protocol}//${providerUrl.host}`}
          target='_blank'
          rel='noopener'
        >
          {card.provider_name || decodeIDNA(providerUrl.host)}
        </a>
      </CardTitle>
      <CardBody>
        <PrimaryCardLink href={card.url} target='_blank' rel='noopener'>
          {card.title}
        </PrimaryCardLink>
      </CardBody>
      {card.description && (
        <CardBody isDescription>{card.description}</CardBody>
      )}

      <LinkCardAuthors authors={card.authors} lazyLoad={lazyLoad} />
    </Card>
  );
};

export const LinkCardAuthors: React.FC<
  Pick<CardShape, 'authors'> & { lazyLoad?: boolean }
> = ({ authors, lazyLoad }) => {
  const authorIds = authors
    .map(({ accountId }) => accountId)
    .filter((id): id is string => !!id);

  if (authorIds.length === 0) {
    return null;
  }

  return (
    <CardActions className={classes.cardAuthors}>
      <FormattedMessage
        id='status.link_preview.authors'
        defaultMessage='{count, plural, one {Find the author in the Fediverse:} other {Find the authors in the Fediverse:}}'
        values={{
          count: authorIds.length,
        }}
        tagName='span'
      />

      {authorIds.map((accountId) => (
        <LinkCardAuthor
          authorId={accountId}
          key={accountId}
          lazyLoad={lazyLoad}
        />
      ))}
    </CardActions>
  );
};

const LinkCardAuthor: React.FC<{ authorId: string; lazyLoad?: boolean }> = ({
  authorId,
  lazyLoad,
}) => {
  const author = useAccount(authorId);

  if (!author) {
    return null;
  }

  return (
    <Button
      as='link'
      size='sm'
      color='accent'
      variant='ghost'
      to={`/@${author.get('acct')}`}
      className={classes.cardAuthor}
      clipPadding
    >
      <Avatar account={author} lazyLoad={lazyLoad} />
      <DisplayName variant='simple' account={author} />
    </Button>
  );
};

const LinkEmbedCard: React.FC<{
  card: CardShape;
  status: ExpandedStatusShape;
  lazyLoad: boolean;
}> = ({ card, status, lazyLoad }) => {
  const [hidden, { onFalse: onShow }] = useToggle(status.sensitive);
  const measuring = useContext(MeasuringArticleContext);

  if (hidden) {
    return (
      <div className={classes.cardMedia}>
        <div className={classes.cardMediaSpoiler}>
          {measuring ? (
            <span className={classes.cardMediaPlaceholder} aria-hidden />
          ) : (
            <Blurhash
              hash={card.blurhash}
              dummy={!useBlurhash}
              lazyLoad={lazyLoad}
            />
          )}

          {!status.hidden && (
            <div data-interactive-post-content='true'>
              <Button size='sm' variant='solid' onClick={onShow}>
                <FormattedMessage
                  id='content_warning.media.show_short'
                  defaultMessage='Show media'
                />
              </Button>
            </div>
          )}
        </div>

        <CardDescription card={card} />
      </div>
    );
  }

  return (
    <div className={classes.cardMedia}>
      <MediaCard
        key={`${status.id}-${status.edited_at}`}
        card={card}
        lazyLoad={lazyLoad}
        measurementOnly={measuring}
      />
    </div>
  );
};
