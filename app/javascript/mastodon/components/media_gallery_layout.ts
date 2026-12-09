export function getGalleryAspect(aspect: unknown) {
  return typeof aspect === 'number' || typeof aspect === 'string'
    ? aspect
    : undefined;
}

export function getMediaGalleryClass(size: number) {
  return `media-gallery media-gallery--layout-${size}`;
}
