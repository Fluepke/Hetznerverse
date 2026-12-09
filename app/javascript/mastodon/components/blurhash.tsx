import { memo, useRef, useEffect } from 'react';

import { decode } from 'blurhash';

import { whenMediaNearViewport } from '@/mastodon/utils/media_viewport';

const previewSize = 32;
const previewCacheLimit = 128; // 512 KiB of pixel data.
const previewCache = new Map<string, ImageData>();

function getPreview(hash: string, width: number, height: number) {
  const cacheable = width === previewSize && height === previewSize;
  const cached = cacheable ? previewCache.get(hash) : undefined;
  if (cached) {
    previewCache.delete(hash);
    previewCache.set(hash, cached);
    return cached;
  }

  // The decoder allocates its pixel array with an ordinary ArrayBuffer.
  const pixels = decode(hash, width, height) as Uint8ClampedArray<ArrayBuffer>;
  const imageData = new ImageData(pixels, width, height);

  if (cacheable) {
    if (previewCache.size === previewCacheLimit) {
      const oldest = previewCache.keys().next();
      if (!oldest.done) previewCache.delete(oldest.value);
    }
    previewCache.set(hash, imageData);
  }

  return imageData;
}

interface Props extends React.HTMLAttributes<HTMLCanvasElement> {
  hash: string;
  width?: number;
  height?: number;
  dummy?: boolean; // Whether dummy mode is enabled. If enabled, nothing is rendered and canvas left untouched
  lazyLoad?: boolean;
  children?: never;
}
const Blurhash: React.FC<Props> = ({
  hash,
  width = previewSize,
  height = width,
  dummy = false,
  lazyLoad = false,
  ...canvasProps
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hasDrawn = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (hasDrawn.current) {
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      hasDrawn.current = false;
    }

    if (dummy || !hash) return;

    const draw = () => {
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.putImageData(getPreview(hash, width, height), 0, 0);
        hasDrawn.current = true;
      } catch (err) {
        console.error('Blurhash decoding failure', { err, hash });
      }
    };

    if (lazyLoad) return whenMediaNearViewport(canvas, draw);

    draw();
    return;
  }, [dummy, hash, width, height, lazyLoad]);

  return (
    <canvas {...canvasProps} ref={canvasRef} width={width} height={height} />
  );
};

const MemoizedBlurhash = memo(Blurhash);

export { MemoizedBlurhash as Blurhash };
