import type { ApiCustomEmojiJSON } from '@/mastodon/api_types/custom_emoji';
import { loadCustomEmoji } from '@/mastodon/features/emoji';
import { emojiLogger } from '@/mastodon/features/emoji/utils';
import { onceAsyncByArgs } from '@/mastodon/utils/promises';

const log = emojiLogger('actions');

export function importCustomEmojiGroups(groups: ApiCustomEmojiJSON[][]) {
  if (groups.length === 0) {
    return;
  }

  const shortcodeGroups = groups.map((emojis) =>
    [...new Set(emojis.map((emoji) => emoji.shortcode))].sort(),
  );
  return checkCustomEmojiGroups(shortcodeGroups);
}

const checkCustomEmojiGroups = onceAsyncByArgs(
  async (shortcodeGroups: string[][]) => {
    const { findStoredCustomEmojiShortcodes, clearCache } =
      await import('@/mastodon/features/emoji/database');

    const existing = await findStoredCustomEmojiShortcodes(
      shortcodeGroups.flat(),
    );

    // Share the lookup across the import. Only a partially present group
    // should refresh the local custom emoji catalog.
    if (
      shortcodeGroups.some(
        (group) =>
          group.some((code) => existing.has(code)) &&
          group.some((code) => !existing.has(code)),
      )
    ) {
      await clearCache('custom');
      await loadCustomEmoji();

      log('Custom emojis updated, reloaded cache and picker data.');
    }
  },
);
