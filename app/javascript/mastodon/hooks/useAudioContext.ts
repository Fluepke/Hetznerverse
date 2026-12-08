import { useCallback, useEffect, useRef } from 'react';

interface AudioContextOptions {
  audioElementRef: React.RefObject<HTMLAudioElement | null>;
}

/**
 * Create and return an audio context instance for a given audio element [0].
 * Also returns an associated audio source, a gain node, and play and pause actions
 * which should be used instead of `audioElementRef.current.play/pause()`.
 *
 * [0] https://developer.mozilla.org/en-US/docs/Web/API/AudioContext
 */

export const useAudioContext = ({ audioElementRef }: AudioContextOptions) => {
  const audioContextRef = useRef<AudioContext>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode>(null);
  const gainNodeRef = useRef<GainNode>(null);
  const cleanupTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    clearTimeout(cleanupTimeoutRef.current);

    return () => {
      const context = audioContextRef.current;
      if (!context) return;

      // Allow React to reconnect the effects for the same media element.
      cleanupTimeoutRef.current = setTimeout(() => {
        audioContextRef.current = null;
        gainNodeRef.current = null;
        sourceRef.current = null;
        if (context.state !== 'closed') {
          void context.close().catch((error: unknown) => {
            console.error('Could not close the audio context', error);
          });
        }
      }, 0);
    };
  }, []);

  const playAudio = useCallback(() => {
    const audio = audioElementRef.current;
    if (!audio) return;

    if (!audioContextRef.current && typeof AudioContext !== 'undefined') {
      const context = new AudioContext();
      const gain = context.createGain();
      const source = context.createMediaElementSource(audio);
      gain.gain.value = audio.muted ? 0 : audio.volume;
      source.connect(gain);
      gain.connect(context.destination);
      audioContextRef.current = context;
      gainNodeRef.current = gain;
      sourceRef.current = source;
    }

    void audio.play().catch((error: unknown) => {
      if (
        error instanceof DOMException &&
        ['AbortError', 'NotAllowedError'].includes(error.name)
      )
        return;
      console.error('Could not play audio', error);
    });
    const context = audioContextRef.current;
    if (context?.state === 'suspended') {
      void context.resume().catch((error: unknown) => {
        console.error('Could not resume the audio context', error);
      });
    }
  }, [audioElementRef]);

  const pauseAudio = useCallback(() => {
    audioElementRef.current?.pause();
    const context = audioContextRef.current;
    if (context?.state === 'running') {
      void context.suspend().catch((error: unknown) => {
        console.error('Could not suspend the audio context', error);
      });
    }
  }, [audioElementRef]);

  return {
    audioContextRef,
    sourceRef,
    gainNodeRef,
    playAudio,
    pauseAudio,
  };
};
