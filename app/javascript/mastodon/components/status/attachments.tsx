import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import { FormattedMessage } from 'react-intl';

import classNames from 'classnames';

import { weakMapMemoize } from '@reduxjs/toolkit';
import { fromJS } from 'immutable';

import { EyeSlashIcon } from '@phosphor-icons/react';

import { openModal } from '@/mastodon/actions/modal';
import type { DeployPictureInPictureCallback } from '@/mastodon/actions/picture_in_picture';
import { deployPictureInPicture } from '@/mastodon/actions/picture_in_picture';
import { CollectionPreviewCard } from '@/mastodon/features/collections/components/collection_preview_card';
import { useExpandedStatus } from '@/mastodon/hooks/useStatus';
import { displayMedia } from '@/mastodon/initial_state';
import type {
  ExpandedStatusShape,
  MediaAttachment,
  MediaAttachmentShape,
} from '@/mastodon/models/status';
import { isMediaAttachmentOfType } from '@/mastodon/models/status';
import { selectMediaFilters } from '@/mastodon/selectors/filters';
import { selectPictureInPicture } from '@/mastodon/selectors/statuses';
import type { RootState } from '@/mastodon/store';
import {
  createAppSelector,
  useAppDispatch,
  useAppSelector,
} from '@/mastodon/store';
import { compareUrls } from '@/mastodon/utils/compare_urls';

import { Button, IconButton } from '../button';
import {
  getMediaGalleryClass,
  getGalleryAspect,
} from '../media_gallery_layout';
import { MeasuringArticleContext } from '../scrollable_list/measurement_context';

import classes from './attachments.module.scss';
import { useStatusContext } from './hooks';
import { LinkCard } from './link';
import { PictureInPicturePlaceholder } from './picture_in_picture_placeholder';
import mainClasses from './styles.module.scss';
import type { StatusContextType } from './types';

export const StatusAttachments: React.FC<{
  statusId: string;
}> = ({ statusId }) => {
  const status = useExpandedStatus(statusId);
  return status ? <StatusAttachmentContent status={status} /> : null;
};

export const StatusAttachmentContent: React.FC<{
  status: ExpandedStatusShape;
}> = ({ status }) => {
  const attachment = status.media_attachments[0];
  if (attachment) {
    // Extra div wrapper for issue in Chromium browsers where flexbox overrides the aspect ratio.
    return (
      <div>
        <MediaAttachments
          statusId={status.id}
          accountId={status.account.id}
          statusHidden={status.hidden && !!status.spoiler_text}
          sensitive={status.sensitive}
          language={status.translation?.language ?? status.language}
          attachment={attachment}
          attachmentCount={status.media_attachments.length}
          defaultPosterUrl={status.account.avatar_static}
        />
      </div>
    );
  }

  const card = status.card;
  const collection = card?.url
    ? status.tagged_collections.find(({ url }) => compareUrls(url, card.url))
    : status.tagged_collections[0];
  if (card && !collection) {
    return <LinkCard card={card} status={status} />;
  }

  if (collection) {
    return <CollectionPreviewCard collection={collection} headingLevel='h2' />;
  }

  return null;
};

type OnOpenMediaCallback = (
  media: Immutable.List<MediaAttachment>,
  index: number,
  lang?: string,
) => void;

type TMediaGallery = React.ComponentClass<
  {
    media: Immutable.List<MediaAttachment>;
    height: number;
    onOpenMedia: OnOpenMediaCallback;
    onToggleVisibility?: () => void;
    sensitive?: boolean;
    lang?: string;
    visible?: boolean;
    autoplay?: boolean;
    lazyLoad?: boolean;
    matchedFilters?: (string | null | undefined)[];
    cacheWidth?: () => void;
    defaultWidth?: number;
  },
  { visible: boolean; width?: number }
>;

const MediaGallery = lazy<TMediaGallery>(
  () => import('@/mastodon/components/media_gallery'),
);
const Audio = lazy(() => import('@/mastodon/features/audio'));
const Video = lazy(() => import('@/mastodon/features/video'));

const getGalleryAttachments = weakMapMemoize(
  (statuses: RootState['statuses'], statusId: string) =>
    statuses.getIn([statusId, 'media_attachments']) as
      | Immutable.List<MediaAttachment>
      | undefined,
);

const selectAttachmentPresentation = createAppSelector(
  [
    selectMediaFilters,
    selectPictureInPicture,
    (
      state: RootState,
      statusId: string,
      _contextType: StatusContextType | undefined,
      needsGallery: boolean,
    ) =>
      needsGallery
        ? getGalleryAttachments(state.statuses, statusId)
        : undefined,
  ],
  (mediaFilters, pictureInPicture, galleryAttachments) => ({
    mediaFilters,
    pictureInPicture,
    galleryAttachments,
  }),
);

const MediaAttachments: React.FC<{
  statusId: string;
  accountId: string;
  statusHidden: boolean;
  sensitive: boolean;
  language: string;
  attachment: MediaAttachmentShape;
  attachmentCount: number;
  defaultPosterUrl: string;
}> = ({
  statusId,
  accountId,
  statusHidden,
  sensitive,
  language,
  attachment,
  defaultPosterUrl,
  attachmentCount,
}) => {
  const description =
    attachment.translation?.description ?? attachment.description;

  const isAudio = isMediaAttachmentOfType(attachment, 'audio');
  const isVideo = isMediaAttachmentOfType(attachment, 'video');
  const measuring = useContext(MeasuringArticleContext);
  const deferGallery = measuring && !isAudio && !isVideo;
  const { contextType, registerToggleSensitive } = useStatusContext();
  const { mediaFilters, pictureInPicture, galleryAttachments } = useAppSelector(
    (state) =>
      selectAttachmentPresentation(
        state,
        statusId,
        contextType,
        !isAudio && !isVideo && !deferGallery,
      ),
  );

  const wrapperRef = useRef<HTMLDivElement>(null);
  const [showMedia, setShowMedia] = useState(
    () =>
      mediaFilters.length === 0 &&
      ((displayMedia !== 'hide_all' && !sensitive) ||
        displayMedia === 'show_all'),
  );
  const handleToggleMediaVisibility = useCallback(() => {
    setShowMedia((prev) => {
      // Pause the video or audio if hiding the media
      if (prev && wrapperRef.current) {
        wrapperRef.current
          .querySelector<HTMLVideoElement | HTMLAudioElement>('video, audio')
          ?.pause();
      }
      return !prev;
    });
  }, []);

  useEffect(
    () => registerToggleSensitive?.(handleToggleMediaVisibility),
    [handleToggleMediaVisibility, registerToggleSensitive],
  );

  const dispatch = useAppDispatch();
  const handleOpenMedia: OnOpenMediaCallback = useCallback(
    (media, index, lang) => {
      dispatch(
        openModal({
          modalType: 'MEDIA',
          modalProps: {
            statusId,
            media,
            index,
            lang,
          },
        }),
      );
    },
    [dispatch, statusId],
  );
  const handleOpenVideo = useCallback(
    (options: {
      startTime: number;
      autoPlay: boolean;
      defaultVolume: number;
    }) => {
      dispatch(
        openModal({
          modalType: 'VIDEO',
          modalProps: {
            statusId,
            options,
            media: fromJS(attachment),
            lang: language,
          },
        }),
      );
    },
    [attachment, dispatch, language, statusId],
  );
  const handleDeployPictureInPicture: DeployPictureInPictureCallback =
    useCallback(
      (type, props) => {
        if (!accountId || !pictureInPicture.available) {
          return;
        }
        void dispatch(
          deployPictureInPicture({
            statusId,
            accountId,
            playerType: type,
            props,
          }),
        );
      },
      [dispatch, pictureInPicture.available, accountId, statusId],
    );

  let aspectRatio = '3 / 2';
  if (
    (isMediaAttachmentOfType(attachment, 'image') && attachmentCount === 1) ||
    isVideo ||
    isMediaAttachmentOfType(attachment, 'gifv')
  ) {
    const width = attachment.meta?.original?.width;
    const height = attachment.meta?.original?.height;
    if (width && height) {
      aspectRatio = `${width} / ${height}`;
    }
  } else if (isAudio) {
    aspectRatio = '16 / 9';
  }

  if (pictureInPicture.inUse) {
    return <PictureInPicturePlaceholder aspectRatio={aspectRatio} />;
  }

  const wrapperProps = {
    visible: showMedia,
    statusHidden,
    onToggle: handleToggleMediaVisibility,
    aspectRatio,
    mediaFilters,
    wrapperRef,
  } satisfies Omit<MediaAttachmentWrapperProps, 'children'>;

  if (isAudio) {
    const { colors, original } = attachment.meta ?? {};
    return (
      <MediaAttachmentWrapper {...wrapperProps} type='audio'>
        <Audio
          src={attachment.url}
          alt={description}
          lang={language}
          poster={attachment.preview_url || defaultPosterUrl}
          backgroundColor={colors?.background}
          foregroundColor={colors?.foreground}
          accentColor={colors?.accent}
          duration={original?.duration}
          deployPictureInPicture={handleDeployPictureInPicture}
          blurhash={attachment.blurhash}
          onToggleVisibility={handleToggleMediaVisibility}
          visible={showMedia}
        />
      </MediaAttachmentWrapper>
    );
  }

  if (isVideo) {
    const original = attachment.meta?.original;
    return (
      <MediaAttachmentWrapper {...wrapperProps} type='video' aspectRatioForce>
        <Video
          src={attachment.url}
          alt={description}
          lang={language}
          preview={attachment.preview_url}
          deferPreview
          frameRate={original?.frame_rate}
          aspectRatio={aspectRatio}
          blurhash={attachment.blurhash}
          onOpenVideo={handleOpenVideo}
          deployPictureInPicture={handleDeployPictureInPicture}
          onToggleVisibility={handleToggleMediaVisibility}
          visible={showMedia}
        />
      </MediaAttachmentWrapper>
    );
  }

  if (!deferGallery && !galleryAttachments) return null;

  const small = attachment.meta?.small;
  const singleGalleryAspect =
    attachmentCount === 1 &&
    small &&
    typeof small === 'object' &&
    'aspect' in small
      ? getGalleryAspect(small.aspect)
      : undefined;
  const galleryPlaceholder = (
    <div
      aria-hidden
      className={getMediaGalleryClass(attachmentCount)}
      style={{
        aspectRatio: singleGalleryAspect ? `${singleGalleryAspect}` : '3 / 2',
      }}
    />
  );

  return (
    <MediaAttachmentWrapper
      {...wrapperProps}
      type='gallery'
      aspectRatioForce={attachmentCount === 1}
      measurementFallback={galleryPlaceholder}
      deferGallery={deferGallery}
    >
      {galleryAttachments && (
        <MediaGallery
          media={galleryAttachments}
          lang={language}
          height={110}
          onOpenMedia={handleOpenMedia}
          visible={showMedia}
          lazyLoad
        />
      )}
    </MediaAttachmentWrapper>
  );
};

interface MediaAttachmentWrapperProps {
  visible: boolean;
  statusHidden: boolean;
  onToggle: () => void;
  type?: 'gallery' | 'video' | 'audio';
  children: React.ReactNode;
  aspectRatio: string;
  aspectRatioForce?: boolean;
  mediaFilters: string[];
  wrapperRef: React.RefObject<HTMLDivElement | null>;
  measurementFallback?: React.ReactNode;
  deferGallery?: boolean;
}

const MediaAttachmentWrapper: React.FC<MediaAttachmentWrapperProps> = ({
  visible,
  statusHidden,
  type = 'gallery',
  onToggle,
  children,
  aspectRatio,
  aspectRatioForce,
  mediaFilters,
  wrapperRef,
  measurementFallback,
  deferGallery = false,
}) => {
  return (
    <div
      ref={wrapperRef}
      data-color-scheme='dark'
      className={classNames(
        classes.galleryWrapper,
        aspectRatioForce && classes.galleryWrapperAspectForce,
        !visible && classes.galleryWrapperConcealed,
      )}
      style={{ ['--aspect-ratio']: aspectRatio } as React.CSSProperties}
    >
      {!deferGallery && !visible && !statusHidden && (
        <div
          className={classes.gallerySpoilerBox}
          data-interactive-post-content='true'
        >
          {mediaFilters.length > 0 && (
            <FormattedMessage
              id='filter_warning.matches_filter'
              defaultMessage='Matches filter “<span>{title}</span>”'
              tagName='p'
              values={{
                title: mediaFilters.join(', '),
                span: (chunks) => <span>{chunks}</span>,
              }}
            />
          )}
          <Button color='media' size='sm' onClick={onToggle}>
            <FormattedMessage
              id='content_warning.media.show_short'
              defaultMessage='Show media'
            />
          </Button>
        </div>
      )}
      <div
        className={classNames(
          mainClasses.contentWarningBlur,
          !visible && mainClasses.contentWarningBlurActive,
          !visible && classes.galleryHideActions,
          mediaFilters.length > 0 && classes.galleryFilterBlur,
        )}
      >
        {deferGallery ? (
          measurementFallback
        ) : (
          <Suspense
            fallback={
              measurementFallback ?? (
                <div className={`media-${type}`} style={{ aspectRatio }} />
              )
            }
          >
            {children}
          </Suspense>
        )}

        {!deferGallery && visible && !statusHidden && (
          <IconButton
            icon={EyeSlashIcon}
            className={classes.gallerySpoilerButton}
            color='media'
            size='xs'
            expandHitArea={3}
            onClick={onToggle}
          >
            <FormattedMessage id='media_gallery.hide' defaultMessage='Hide' />
          </IconButton>
        )}
      </div>
    </div>
  );
};
