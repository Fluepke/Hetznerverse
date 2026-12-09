import type { MediaAttachment } from '@/mastodon/models/status';

export function getSingleGalleryAspect(
  media: Pick<Immutable.List<MediaAttachment>, 'size' | 'getIn'>,
) {
  if (media.size !== 1) return undefined;
  const aspect = media.getIn([0, 'meta', 'small', 'aspect']);
  return typeof aspect === 'number' || typeof aspect === 'string'
    ? aspect
    : undefined;
}

export function getMediaGalleryClass(size: number) {
  return `media-gallery media-gallery--layout-${size}`;
}
