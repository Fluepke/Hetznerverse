import { joinShortcodes } from 'emojibase';
import type { CompactEmoji, Locale, ShortcodesDataset } from 'emojibase';

import { onceAsyncByArgs } from '@/mastodon/utils/promises';

import {
  putEmojiData,
  putCustomEmojiData,
  putCacheValue,
  putLegacyShortcodes,
  loadCacheValue,
  hasEmojiLocaleData,
} from './database';
import { toSupportedLocale, toValidCacheKey } from './locale';
import type { CustomEmojiData } from './types';
import { emojiLogger } from './utils';

const log = emojiLogger('loader');

export async function importEmojiData(localeString: string, shortcodes = true) {
  const locale = toSupportedLocale(localeString);

  return importEmojiDataOnce(locale, shortcodes);
}

const importEmojiDataOnce = onceAsyncByArgs(
  (locale: Locale, shortcodes: boolean) => {
    const load = () => importEmojiDataImpl(locale, shortcodes);
    // Both the worker and the window can discover a missing locale.
    // Check the cache and populate it while holding the same origin-wide lock.
    return typeof navigator.locks === 'undefined'
      ? load()
      : navigator.locks.request(`mastodon-emoji-locale-${locale}`, load);
  },
);

async function importEmojiDataImpl(locale: Locale, shortcodes: boolean) {
  log(
    'importing emoji data for locale %s%s',
    locale,
    shortcodes ? ' and shortcodes' : '',
  );

  const path = localeToEmojiPath(locale);
  if (
    (await loadCacheValue(locale)) === path &&
    (await hasEmojiLocaleData(locale))
  ) {
    return;
  }

  const [response, shortcodesResponse] = await Promise.all([
    fetchAndCheckEtag({ path }),
    shortcodes
      ? fetchAndCheckEtag({ path: localeToShortcodesPath(locale) })
      : null,
  ]);
  if (!response) return;
  if (shortcodes && !shortcodesResponse) {
    throw new Error(`No shortcodes data found for locale ${locale}`);
  }
  const [emojis, shortcodesData] = await Promise.all([
    response.json() as Promise<CompactEmoji[]>,
    shortcodesResponse?.json() as Promise<ShortcodesDataset> | undefined,
  ]);

  const localized = joinShortcodes(
    emojis,
    shortcodesData ? [shortcodesData] : [],
  );
  await putEmojiData(localized, locale);
  // The worker and window are separate importers. Publish cache freshness
  // only once the locale data and its shortcodes are available together.
  await putCacheValue(locale, path);
  return localized;
}

let customImportQueue = Promise.resolve();

const queueCustomEmojiImport = onceAsyncByArgs((force: boolean) => {
  // A refresh following a conditional check must still fetch the full catalog.
  const result = customImportQueue.then(() => fetchCustomEmojiData(force));
  customImportQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
});

export function importCustomEmojiData(force = false) {
  return queueCustomEmojiImport(force);
}

async function fetchCustomEmojiData(force: boolean) {
  const response = await fetchAndCheckEtag({
    oldEtag: force ? undefined : await loadCacheValue('custom'),
    path: '/api/v1/custom_emojis',
  });

  if (!response) {
    return;
  }

  const etag = response.headers.get('ETag');
  if (!etag) {
    log('No etag found in response for custom emoji data');
  }

  const emojis = (await response.json()) as CustomEmojiData[];
  await putCustomEmojiData({ emojis, clear: true, etag });
  return emojis;
}

export async function importLegacyShortcodes() {
  const globPaths = import.meta.glob<string>(
    // We use import.meta.glob to eagerly load the URL, as the regular import() doesn't work inside the Web Worker.
    '../../../../../node_modules/emojibase-data/en/shortcodes/iamcal.json',
    { eager: true, import: 'default', query: '?url' },
  );
  const path = Object.values(globPaths)[0];
  if (!path) {
    throw new Error('IAMCAL shortcodes path not found');
  }
  const shortcodesData = await fetchIfNotLoaded<ShortcodesDataset>({
    key: 'shortcodes',
    path,
  });
  if (!shortcodesData) {
    return;
  }
  await putLegacyShortcodes(shortcodesData);
  return Object.keys(shortcodesData);
}

function localeToEmojiPath(locale: Locale) {
  const key = `../../../../../node_modules/emojibase-data/${locale}/compact.json`;
  const emojiModules = import.meta.glob<string>(
    '../../../../../node_modules/emojibase-data/**/compact.json',
    {
      query: '?url',
      import: 'default',
      eager: true,
    },
  );
  const path = emojiModules[key];
  if (!path) {
    throw new Error(`Unsupported locale: ${locale}`);
  }
  return path;
}

function localeToShortcodesPath(locale: Locale) {
  const key = `../../../../../node_modules/emojibase-data/${locale}/shortcodes/cldr.json`;
  const shortcodesModules = import.meta.glob<string>(
    '../../../../../node_modules/emojibase-data/**/shortcodes/cldr.json',
    {
      query: '?url',
      import: 'default',
      eager: true,
    },
  );
  const path = shortcodesModules[key];
  if (!path) {
    throw new Error(`Unsupported locale for shortcodes: ${locale}`);
  }
  return path;
}

async function fetchIfNotLoaded<ResultType extends object[] | object>({
  key: rawKey,
  path,
}: {
  key: string;
  path: string;
}): Promise<ResultType | null> {
  const key = toValidCacheKey(rawKey);

  const value = await loadCacheValue(key);

  if (value === path) {
    log('data for %s already loaded, skipping fetch', key);
    return null;
  }

  const response = await fetchAndCheckEtag({ path });
  if (!response) {
    return null;
  }

  log('data for %s fetched successfully, storing etag', key);
  await putCacheValue(key, path);

  return (await response.json()) as ResultType;
}

async function fetchAndCheckEtag({
  oldEtag,
  path,
}: {
  oldEtag?: string;
  path: string;
}) {
  const headers = new Headers({
    'Content-Type': 'application/json',
  });
  if (oldEtag) {
    headers.set('If-None-Match', oldEtag);
  }

  // Use location.origin as this script may be loaded from a CDN domain.
  const url = new URL(path, location.origin);
  const response = await fetch(url, { headers });

  // If not modified, return null
  if (response.status === 304) {
    log('etag not modified for %s', path);
    return null;
  }

  if (!response.ok) {
    throw new Error(
      `Failed to fetch emoji data for ${path}: ${response.statusText}`,
    );
  }

  return response;
}
