import type { ApiCustomEmojiJSON } from '@/mastodon/api_types/custom_emoji';

type CatalogEmoji = Pick<
  ApiCustomEmojiJSON,
  'shortcode' | 'url' | 'static_url' | 'category'
>;

export interface CustomEmojiCatalog {
  custom: Record<string, Pick<CatalogEmoji, 'url' | 'static_url'>>;
  customCategories: Record<string, string[]>;
}

export function buildCustomEmojiCatalog(
  emojis: readonly CatalogEmoji[],
): CustomEmojiCatalog {
  // Match IndexedDB's key order and keep the last entry for a duplicate key.
  const byShortcode = new Map(emojis.map((emoji) => [emoji.shortcode, emoji]));
  const categories = new Map<string, string[]>();
  const custom = Object.fromEntries(
    Array.from(byShortcode)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([shortcode, { category, url, static_url }]) => {
        if (category) {
          const codes = categories.get(category);
          if (codes) codes.push(shortcode);
          else categories.set(category, [shortcode]);
        }
        return [shortcode, { url, static_url }];
      }),
  );
  return { custom, customCategories: Object.fromEntries(categories) };
}
