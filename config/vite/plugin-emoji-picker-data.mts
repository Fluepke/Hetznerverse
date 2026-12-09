import { readFile } from 'node:fs/promises';

import type { Plugin } from 'vite';

const imageFlags = {
  has_img_apple: 'd',
  has_img_google: 'e',
  has_img_twitter: 'f',
  has_img_facebook: 'h',
} as const;

interface PickerEmoji extends Partial<Record<'d' | 'e' | 'f' | 'h', boolean>> {
  skin_variations?: Record<string, Record<string, unknown>>;
}

interface PickerData {
  compressed: boolean;
  emojis: Record<string, PickerEmoji>;
}

export function compactEmojiPickerData(data: PickerData) {
  if (!data.compressed) return data;

  for (const emoji of Object.values(data.emojis)) {
    for (const variant of Object.values(emoji.skin_variations ?? {})) {
      // The sprite builder uses the source data. The picker only reads the
      // variant's codepoints, sprite coordinates, and image availability.
      delete variant.image;
      delete variant.added_in;
      for (const [flag, baseFlag] of Object.entries(imageFlags)) {
        if (
          variant[flag] === true &&
          (emoji[baseFlag] === true || emoji[baseFlag] === undefined)
        ) {
          delete variant[flag];
        }
      }
    }
  }
  return data;
}

export function MastodonEmojiPickerData(): Plugin {
  return {
    name: 'mastodon:emoji-picker-data',
    enforce: 'pre',
    load: {
      filter: { id: /\/mastodon\/features\/emoji\/emoji_data\.json$/ },
      async handler(id) {
        this.addWatchFile(id);
        const source = await readFile(id, 'utf8');
        const data = JSON.parse(source) as PickerData;
        return JSON.stringify(compactEmojiPickerData(data));
      },
    },
  };
}
