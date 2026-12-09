import type { ApiCustomEmojiJSON } from '@/mastodon/api_types/custom_emoji';
import { loadCustomEmoji } from '@/mastodon/features/emoji';
import { emojiLogger } from '@/mastodon/features/emoji/utils';
import { onceAsyncByArgs } from '@/mastodon/utils/promises';

const log = emojiLogger('actions');

export async function importCustomEmoji(emojis: ApiCustomEmojiJSON[]) {
  if (emojis.length === 0) {
    return;
  }

  await checkCustomEmoji(emojis.map((emoji) => emoji.shortcode).sort());
}

const checkCustomEmoji = onceAsyncByArgs(async (shortcodes: string[]) => {
  const { countCustomEmojiShortcodes, clearCache } =
    await import('@/mastodon/features/emoji/database');

  const existing = await countCustomEmojiShortcodes(shortcodes);

  // If there's a mismatch, re-import all custom emojis.
  if (existing > 0 && existing < shortcodes.length) {
    await clearCache('custom');
    await loadCustomEmoji();

    log('Custom emojis updated, reloaded cache and picker data.');
  }
});
