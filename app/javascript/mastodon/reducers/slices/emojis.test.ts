import { buildCustomEmojiCatalog } from '@/mastodon/features/emoji/catalog';
import { customEmojiFactory } from '@/testing/factories';

import { emojis, loadCustomEmojis, replaceCustomEmojiCatalog } from './emojis';

describe('custom emoji catalog', () => {
  it('uses database key order and replaces removed or moved emoji', () => {
    const old = buildCustomEmojiCatalog([
      customEmojiFactory({ shortcode: 'removed', category: 'Old' }),
      customEmojiFactory({ shortcode: 'moved', category: 'Old' }),
    ]);
    const next = buildCustomEmojiCatalog([
      customEmojiFactory({ shortcode: 'moved', category: 'New' }),
      customEmojiFactory({ shortcode: 'added', category: 'Mistake' }),
      customEmojiFactory({ shortcode: 'added', category: 'New' }),
    ]);

    const initial = emojis(undefined, replaceCustomEmojiCatalog(old));
    const state = emojis(initial, replaceCustomEmojiCatalog(next));
    expect(Object.keys(state.custom)).toEqual(['added', 'moved']);
    expect(state.customCategories).toEqual({ New: ['added', 'moved'] });
  });

  it('keeps the authoritative snapshot when pending startup hydration completes', () => {
    const old = buildCustomEmojiCatalog([
      customEmojiFactory({ shortcode: 'old' }),
    ]);
    const empty = buildCustomEmojiCatalog([]);
    const state = emojis(undefined, replaceCustomEmojiCatalog(empty));

    expect(state.customLoaded).toBe(true);
    expect(emojis(state, loadCustomEmojis.fulfilled(old, 'startup'))).toBe(
      state,
    );
  });
});
