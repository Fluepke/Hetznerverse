import { lazy, Suspense, useCallback } from 'react';

import { removePictureInPicture } from 'mastodon/actions/picture_in_picture';
import { VideoOnDemand } from 'mastodon/features/video/lazy';
import { useAppDispatch, useAppSelector } from 'mastodon/store/typed_functions';

import { Footer } from './components/footer';
import { Header } from './components/header';

const Audio = lazy(() => import('mastodon/features/audio'));

export const PictureInPicture: React.FC = () => {
  const dispatch = useAppDispatch();

  const handleClose = useCallback(() => {
    dispatch(removePictureInPicture());
  }, [dispatch]);

  const pipState = useAppSelector((s) => s.picture_in_picture);

  if (pipState.type === null) {
    return null;
  }

  const {
    type,
    src,
    currentTime,
    accountId,
    statusId,
    volume,
    muted,
    poster,
    backgroundColor,
    foregroundColor,
    accentColor,
  } = pipState;

  if (!src) {
    return null;
  }

  let player;

  switch (type) {
    case 'video':
      player = (
        <VideoOnDemand
          src={src}
          startTime={currentTime}
          startVolume={volume}
          startMuted={muted}
          startPlaying
          alwaysVisible
        />
      );
      break;
    case 'audio':
      player = (
        <Suspense fallback={null}>
          <Audio
            src={src}
            startTime={currentTime}
            startVolume={volume}
            startMuted={muted}
            startPlaying
            poster={poster}
            backgroundColor={backgroundColor}
            foregroundColor={foregroundColor}
            accentColor={accentColor}
          />
        </Suspense>
      );
  }

  return (
    <div className='picture-in-picture'>
      <Header accountId={accountId} statusId={statusId} onClose={handleClose} />

      {player}

      <Footer statusId={statusId} onClose={handleClose} />
    </div>
  );
};
