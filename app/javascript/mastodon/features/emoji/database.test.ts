import type { CompactEmoji } from 'emojibase';
import { IDBFactory } from 'fake-indexeddb';

import { customEmojiFactory, unicodeEmojiFactory } from '@/testing/factories';

import {
  putEmojiData,
  loadEmojiByHexcode,
  loadEmojisByHexcodes,
  testClear,
  testGet,
  putCustomEmojiData,
  putLegacyShortcodes,
  loadLegacyShortcodesByShortcode,
  loadCacheValue,
  findStoredCustomEmojiShortcodes,
  searchCustomEmojisByShortcodes,
} from './database';
import { importCustomEmojiData, importEmojiData } from './loader';

function rawEmojiFactory(data: Partial<CompactEmoji> = {}): CompactEmoji {
  const factory = unicodeEmojiFactory();
  return {
    ...factory,
    ...data,
    tags: data.tags ?? factory.tokens,
  };
}

describe('emoji database', () => {
  beforeEach(async () => {
    await testGet(); // Loads the database schema.
  });

  afterEach(() => {
    testClear();
    indexedDB = new IDBFactory();
    vi.unstubAllGlobals();
  });

  test('recovers a locale whose cached path has no stored emoji', async () => {
    const emoji = rawEmojiFactory();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json([emoji]))
      .mockResolvedValueOnce(Response.json([emoji]))
      .mockResolvedValueOnce(
        Response.json({ [emoji.hexcode]: ['new_shortcode'] }),
      );
    vi.stubGlobal('fetch', fetch);

    await importEmojiData('en', false);
    const { db } = await testGet();
    await db.clear('en');

    await importEmojiData('en');

    expect(fetch).toHaveBeenCalledTimes(3);
    expect((await db.get('en', emoji.hexcode))?.shortcodes).toContain(
      'new_shortcode',
    );
  });

  test('publishes the locale cache only after the combined data is written', async () => {
    const emoji = rawEmojiFactory();
    const { promise: compact, resolve: releaseCompact } =
      Promise.withResolvers<Response>();
    const { promise: shortcodes, resolve: release } =
      Promise.withResolvers<Response>();
    const fetch = vi
      .fn()
      .mockReturnValueOnce(compact)
      .mockReturnValueOnce(shortcodes);
    vi.stubGlobal('fetch', fetch);

    const importing = importEmojiData('de');
    try {
      await vi.waitFor(() => {
        expect(fetch).toHaveBeenCalledTimes(2);
      });
      await expect(loadCacheValue('de')).resolves.toBeUndefined();
    } finally {
      releaseCompact(Response.json([emoji]));
      release(Response.json({ [emoji.hexcode]: ['new_shortcode'] }));
      await importing;
    }

    const { db } = await testGet();
    expect((await db.get('de', emoji.hexcode))?.shortcodes).toContain(
      'new_shortcode',
    );
    await expect(loadCacheValue('de')).resolves.toEqual(expect.any(String));
  });

  describe('putEmojiData', () => {
    test('adds to loaded locales', async () => {
      const { loadedLocales } = await testGet();
      expect(loadedLocales).toHaveLength(0);
      await putEmojiData([], 'en');
      expect(loadedLocales).toContain('en');
    });

    test('loads emoji into indexedDB', async () => {
      await putEmojiData([rawEmojiFactory()], 'en');
      const { db } = await testGet();
      await expect(db.get('en', 'test')).resolves.toEqual(
        unicodeEmojiFactory(),
      );
    });
  });

  describe('putCustomEmojiData', () => {
    test('loads custom emoji into indexedDB', async () => {
      const { db } = await testGet();
      await putCustomEmojiData({ emojis: [customEmojiFactory()] });
      await expect(db.get('custom', 'custom')).resolves.toEqual(
        customEmojiFactory(),
      );
    });

    test('clears existing custom emoji if specified', async () => {
      const { db } = await testGet();
      await putCustomEmojiData({
        emojis: [customEmojiFactory({ shortcode: 'emoji1' })],
      });
      await putCustomEmojiData({
        emojis: [customEmojiFactory({ shortcode: 'emoji2' })],
        clear: true,
      });
      await expect(db.get('custom', 'emoji1')).resolves.toBeUndefined();
      await expect(db.get('custom', 'emoji2')).resolves.toEqual(
        customEmojiFactory({ shortcode: 'emoji2', tokens: ['emoji2'] }),
      );
    });
  });

  test('shares simultaneous forced refreshes after a conditional check', async () => {
    await putCustomEmojiData({
      emojis: [customEmojiFactory({ shortcode: 'old' })],
      etag: '"old"',
    });
    const emoji = customEmojiFactory({ shortcode: 'new' });
    const { promise: conditional, resolve } = Promise.withResolvers<Response>();
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockReturnValueOnce(conditional)
      .mockResolvedValueOnce(
        Response.json([emoji], { headers: { ETag: '"new"' } }),
      );
    vi.stubGlobal('fetch', fetch);

    const initial = importCustomEmojiData();
    const refresh = importCustomEmojiData(true);
    try {
      expect(importCustomEmojiData(true)).toBe(refresh);
      await vi.waitFor(() => {
        expect(fetch).toHaveBeenCalledTimes(1);
      });
    } finally {
      resolve(new Response(null, { status: 304 }));
      await Promise.all([initial, refresh]);
    }

    expect(
      fetch.mock.calls.map(([, init]) =>
        new Headers(init?.headers).get('If-None-Match'),
      ),
    ).toEqual(['"old"', null]);
    await expect(loadCacheValue('custom')).resolves.toBe('"new"');
    await expect(
      findStoredCustomEmojiShortcodes(['old', 'new']),
    ).resolves.toEqual(new Set(['new']));
  });

  test('retains the ready catalog and can retry a failed refresh', async () => {
    await putCustomEmojiData({
      emojis: [customEmojiFactory({ shortcode: 'old' })],
      etag: '"old"',
    });
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(
          Response.json([], { headers: { ETag: '"new"' } }),
        ),
    );

    await expect(importCustomEmojiData(true)).rejects.toThrow(
      'Failed to fetch emoji data',
    );
    await expect(loadCacheValue('custom')).resolves.toBe('"old"');
    await expect(findStoredCustomEmojiShortcodes(['old'])).resolves.toEqual(
      new Set(['old']),
    );
    await expect(importCustomEmojiData(true)).resolves.toEqual([]);
    await expect(loadCacheValue('custom')).resolves.toBe('"new"');
  });

  test.each([0, 20])(
    'returns ordered, unique custom emoji matches with %i extra shortcodes',
    async (extraCount) => {
      const shortcodes = [
        'first',
        ...Array.from(
          { length: extraCount },
          (_, index) => `match_${index}`,
        ).sort(),
        'z_last',
      ];
      await putCustomEmojiData({
        emojis: [...shortcodes, 'unrelated'].map((shortcode) =>
          customEmojiFactory({ shortcode }),
        ),
      });

      const results = await searchCustomEmojisByShortcodes([
        ...shortcodes.toReversed(),
        'missing',
        'first',
      ]);
      expect(results.map(({ shortcode }) => shortcode)).toEqual(shortcodes);
    },
  );

  test('returns only distinct custom emoji keys that exist', async () => {
    await putCustomEmojiData({
      emojis: ['aaa', 'middle', 'zzz'].map((shortcode) =>
        customEmojiFactory({ shortcode }),
      ),
    });

    await expect(findStoredCustomEmojiShortcodes([])).resolves.toEqual(
      new Set(),
    );
    await expect(
      findStoredCustomEmojiShortcodes(['zzz', 'aaa', 'aaa', 'missing']),
    ).resolves.toEqual(new Set(['zzz', 'aaa']));
    await expect(findStoredCustomEmojiShortcodes(['missing'])).resolves.toEqual(
      new Set(),
    );
  });

  describe('putLegacyShortcodes', () => {
    test('loads shortcodes into indexedDB', async () => {
      const { db } = await testGet();
      await putLegacyShortcodes({
        test_hexcode: ['shortcode1', 'shortcode2'],
      });
      await expect(db.get('shortcodes', 'test_hexcode')).resolves.toEqual({
        hexcode: 'test_hexcode',
        shortcodes: ['shortcode1', 'shortcode2'],
      });
    });
  });

  describe('loadEmojiByHexcode', () => {
    test('retrieves the emoji', async () => {
      await putEmojiData([unicodeEmojiFactory()], 'en');
      await expect(loadEmojiByHexcode('test', 'en')).resolves.toEqual(
        unicodeEmojiFactory(),
      );
    });

    test('returns undefined if not found', async () => {
      await putEmojiData([], 'en');
      await expect(loadEmojiByHexcode('test', 'en')).resolves.toBeUndefined();
    });
  });

  test('loads unique base emoji and skin variants while omitting missing keys', async () => {
    const base = rawEmojiFactory({
      hexcode: '1F44D',
      unicode: '👍',
      skins: [rawEmojiFactory({ hexcode: '1F44D-1F3FD', unicode: '👍🏽' })],
    });
    await putEmojiData([base], 'en');

    const results = await loadEmojisByHexcodes(
      ['1F44D', '1F44D-1F3FD', 'missing', '1F44D-1F3FD'],
      'en',
    );
    expect(results.size).toBe(2);
    expect(results.get('1F44D')?.unicode).toBe('👍');
    expect(results.get('1F44D-1F3FD')?.unicode).toBe('👍🏽');
  });

  test('cancels a pending Unicode read and lets the next search use the database', async () => {
    await putEmojiData([rawEmojiFactory()], 'en');
    const controller = new AbortController();
    const reason = new Error('Emoji query superseded');
    // The test double calls the original method with the same store as receiver.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const get = IDBObjectStore.prototype.get;
    const spy = vi
      .spyOn(IDBObjectStore.prototype, 'get')
      .mockImplementationOnce(function (this: IDBObjectStore, key) {
        const request = get.call(this, key);
        queueMicrotask(() => {
          controller.abort(reason);
        });
        return request;
      });
    try {
      await expect(
        loadEmojisByHexcodes(['test'], 'en', controller.signal),
      ).rejects.toBe(reason);
    } finally {
      spy.mockRestore();
    }

    await expect(loadEmojiByHexcode('test', 'en')).resolves.toEqual(
      unicodeEmojiFactory(),
    );
  });

  describe('loadLegacyShortcodesByShortcode', () => {
    const data = {
      hexcode: 'test_hexcode',
      shortcodes: ['shortcode1', 'shortcode2'],
    };

    beforeEach(async () => {
      await putLegacyShortcodes({
        [data.hexcode]: data.shortcodes,
      });
    });

    test('retrieves the shortcodes', async () => {
      await expect(
        loadLegacyShortcodesByShortcode('shortcode1'),
      ).resolves.toEqual(data);
      await expect(
        loadLegacyShortcodesByShortcode('shortcode2'),
      ).resolves.toEqual(data);
    });
  });
});
