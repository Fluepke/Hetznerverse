import { createContext, useContext, useEffect, useState } from 'react';

import { useDebouncedCallback } from 'use-debounce';

import { useAppSelector } from '@/mastodon/store';

import {
  removeHashtags,
  replaceMentions,
  replaceUrls,
} from '../util/url_regex';

const minGuessLength = 40;
const LanguageGuessContext = createContext('');

export const LanguageGuessProvider: React.FC<React.PropsWithChildren> = ({
  children,
}) => {
  const rawText = useAppSelector(
    (state) => state.compose.get('text') as string,
  );
  const [guess, setGuess] = useState('');

  const detect = useDebouncedCallback(
    async (input: string, signal: AbortSignal) => {
      const text = removeHashtags(replaceUrls(replaceMentions(input))).trim();
      if (text.length <= minGuessLength) {
        setGuess('');
        return;
      }

      try {
        const { guessLanguage } = await import('../util/language_detection');
        if (!signal.aborted) setGuess(guessLanguage(text) ?? '');
      } catch {
        if (!signal.aborted) setGuess('');
      }
    },
    500,
    { maxWait: 1500 },
  );

  const tooShort = rawText.length <= minGuessLength;
  if (tooShort && guess) setGuess('');

  useEffect(() => {
    if (tooShort) {
      detect.cancel();
      return;
    }

    const controller = new AbortController();
    void detect(rawText, controller.signal);
    return () => {
      controller.abort();
    };
  }, [detect, rawText, tooShort]);

  useEffect(
    () => () => {
      detect.cancel();
    },
    [detect],
  );

  return (
    <LanguageGuessContext value={tooShort ? '' : guess}>
      {children}
    </LanguageGuessContext>
  );
};

export function useLanguageGuess() {
  return useContext(LanguageGuessContext);
}
