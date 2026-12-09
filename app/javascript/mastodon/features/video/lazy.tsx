import { lazy, useCallback } from 'react';
import type { ComponentProps } from 'react';

import Bundle from '@/mastodon/features/ui/components/bundle';

import type { Video } from './index';

const loadVideo = () => import('./index');

export const LazyVideo = lazy(loadVideo);

export const VideoOnDemand: React.FC<ComponentProps<typeof Video>> = (
  props,
) => {
  const { aspectRatio } = props;
  const loading = useCallback(
    () =>
      aspectRatio ? (
        <div aria-hidden className='video-player' style={{ aspectRatio }} />
      ) : null,
    [aspectRatio],
  );
  return (
    <Bundle fetchComponent={loadVideo} loading={loading}>
      {(Player: typeof Video) => <Player {...props} />}
    </Bundle>
  );
};
