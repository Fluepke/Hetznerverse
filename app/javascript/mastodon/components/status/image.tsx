import { useCallback } from 'react';

import classNames from 'classnames';

import { openAttachmentGallery } from '@/mastodon/actions/interactions_typed';
import { Blurhash } from '@/mastodon/components/blurhash';
import { useToggle } from '@/mastodon/hooks/useToggle';
import { useBlurhash } from '@/mastodon/initial_state';
import type { MediaAttachmentShape } from '@/mastodon/models/status';
import { useAppDispatch } from '@/mastodon/store';
import { supportsAutoSizes } from '@/mastodon/utils/auto_image_sizes';
import {
  observeResize,
  unobserveResize,
} from '@/mastodon/utils/observe_resize';

import { AltTextBadge } from '../alt_text_badge';

import classes from './image.module.scss';
import mainClasses from './styles.module.scss';
import type { StatusImageAttachmentJSON } from './types';
import { attachmentAspectRatio } from './utils';

interface StatusImageProps {
  attachment:
    | StatusImageAttachmentJSON
    | MediaAttachmentShape<StatusImageAttachmentJSON>;
  statusId?: string;
  children?: React.ReactNode;
  sensitive?: boolean;
  showAlt?: boolean;
  lazyLoad?: boolean;
  measurementOnly?: boolean;
  autoPlay?: boolean;
  style?: React.CSSProperties;
  index?: number;
  className?: string;
}

export const StatusImage: React.FC<
  StatusImageProps & React.ComponentPropsWithRef<'div'>
> = ({
  attachment,
  statusId,
  children,
  sensitive,
  className,
  style,
  index,
  showAlt = false,
  lazyLoad = false,
  measurementOnly = false,
  ...props
}) => {
  const [loaded, { onTrue: onLoaded }] = useToggle();

  const wrapperStyle = {
    '--aspect': attachmentAspectRatio(attachment),
    ...style,
  };

  return (
    <div
      {...props}
      className={classNames(classes.image, className)}
      data-color-scheme='dark'
      data-index={index}
      style={wrapperStyle}
    >
      {!measurementOnly && (sensitive || !loaded) && attachment.blurhash && (
        <Blurhash
          hash={attachment.blurhash}
          className={classes.blurHash}
          dummy={!useBlurhash}
          lazyLoad={lazyLoad}
        />
      )}

      {!measurementOnly && !sensitive && (
        <StatusImageContent
          attachment={attachment}
          statusId={statusId}
          onLoaded={onLoaded}
          lazyLoad={lazyLoad}
        />
      )}

      {!measurementOnly && children}

      {!measurementOnly && attachment.description && showAlt && (
        <AltTextBadge
          description={attachment.description}
          className={classes.imageAltBadge}
        />
      )}
    </div>
  );
};

const StatusImageContent: React.FC<
  Pick<StatusImageProps, 'attachment' | 'statusId' | 'lazyLoad'> & {
    onLoaded: () => void;
  }
> = ({ attachment, statusId, onLoaded, lazyLoad }) => {
  const dispatch = useAppDispatch();
  const handleClick: React.MouseEventHandler<HTMLAnchorElement> = useCallback(
    (event) => {
      if (statusId && event.button === 0 && !(event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        dispatch(
          openAttachmentGallery({ statusId, attachmentId: attachment.id }),
        );
      }

      event.stopPropagation();
    },
    [attachment.id, dispatch, statusId],
  );

  const { original, small, focus } = attachment.meta ?? {};

  let srcSet = '';
  if (original?.width && small?.width && attachment.type === 'image') {
    srcSet = `${attachment.url} ${original.width}w, ${attachment.preview_url} ${small.width}w`;
  }

  const autoSizes = lazyLoad && supportsAutoSizes;
  const needsMeasuredSize = !!srcSet && !autoSizes;
  const previewUrl = attachment.preview_url;
  const imgRef = useCallback(
    (node: HTMLImageElement | null) => {
      if (!node) return;

      observeResize(node, ({ contentRect }) => {
        const width = Math.round(contentRect.width);
        if (width <= 0) return;

        // The fallback owns these attributes. Supply sizes before sources so
        // the browser can pick the right file without another React render.
        const sizes = `${width}px`;
        if (node.sizes !== sizes) node.sizes = sizes;
        if (node.srcset !== srcSet) node.srcset = srcSet;
        if (node.getAttribute('src') !== previewUrl) node.src = previewUrl;
      });
      return () => {
        unobserveResize(node);
      };
    },
    [previewUrl, srcSet],
  );

  let x = 50;
  let y = 50;
  if (focus) {
    x = (focus.x / 2 + 0.5) * 100;
    y = (focus.y / -2 + 0.5) * 100;
  }

  let alt = attachment.description;
  if ('translation' in attachment && attachment.translation?.description) {
    alt = attachment.translation.description;
  }

  const image = (
    <img
      key={needsMeasuredSize ? 'measured' : 'native'}
      alt={alt}
      src={needsMeasuredSize ? undefined : previewUrl}
      srcSet={needsMeasuredSize ? undefined : srcSet}
      sizes={srcSet && autoSizes ? 'auto' : undefined}
      loading={lazyLoad ? 'lazy' : undefined}
      style={{ objectPosition: `${x}% ${y}%` }}
      onLoad={onLoaded}
      ref={needsMeasuredSize ? imgRef : undefined}
    />
  );

  if (!statusId) {
    return image;
  }

  return (
    <a
      href={attachment.remote_url ?? attachment.url}
      onClick={handleClick}
      target='_blank'
      rel='noopener'
    >
      {image}
    </a>
  );
};

export const StatusImageGrid: React.FC<
  {
    count: number;
    children: React.ReactNode;
    className?: string;
    sensitive?: boolean;
  } & React.ComponentPropsWithRef<'div'>
> = ({ count, children, className, sensitive, ...props }) => {
  if (count <= 1) {
    return (
      <div
        className={classNames(
          className,
          classes.mediaRoot,
          classes.mediaSingle,
          mainClasses.contentWarningBlur,
          sensitive && mainClasses.contentWarningBlurActive,
        )}
        {...props}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className={classNames(
        className,
        classes.mediaRoot,
        classes.mediaGrid,
        mainClasses.contentWarningBlur,
        sensitive && mainClasses.contentWarningBlurActive,
      )}
      data-number={count}
      {...props}
    >
      {children}
    </div>
  );
};
