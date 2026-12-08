import { memo, useRef, useEffect } from 'react';

import { decode } from 'blurhash';

import { whenMediaNearViewport } from '@/mastodon/utils/media_viewport';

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
  width = 32,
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
        const pixels = decode(hash, width, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const imageData = ctx.createImageData(width, height);
        imageData.data.set(pixels);
        ctx.putImageData(imageData, 0, 0);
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
