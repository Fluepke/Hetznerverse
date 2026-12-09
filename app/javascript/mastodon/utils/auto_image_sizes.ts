export const supportsAutoSizes = (() => {
  // The module can run before the body is available.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (typeof document === 'undefined' || !document.body) return false;

  const image = document.createElement('img');
  if (!('loading' in image)) return false;

  // Browsers implementing automatic sizes add size containment to the image.
  image.loading = 'lazy';
  image.hidden = true;
  document.body.append(image);
  const before = getComputedStyle(image).contain;
  image.sizes = 'auto';
  const supported =
    before !== 'size' && getComputedStyle(image).contain === 'size';
  image.remove();
  return supported;
})();
