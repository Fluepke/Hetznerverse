import { eld } from 'eld/extrasmall';

import { languages } from '@/mastodon/initial_state';

if (languages) {
  eld.setLanguageSubset(languages.map(([code]) => code));
}

export function guessLanguage(text: string) {
  const guess = eld.detect(text);

  if (!guess.isReliable()) {
    return null;
  }

  return guess.language;
}
