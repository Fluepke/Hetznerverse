import debug from 'debug';

import { onceAsyncByArgs } from '@/mastodon/utils/promises';

import { EMOJI_DB_NAME_SHORTCODES, EMOJI_TYPE_CUSTOM } from './constants';
import {
  importCustomEmojiData,
  importEmojiData,
  importLegacyShortcodes,
} from './loader';
import type { EmojiWorkerMessage } from './types';

addEventListener('message', handleMessage);
self.postMessage({ type: 'ready' } satisfies EmojiWorkerMessage); // After the worker is ready, notify the main thread

function handleMessage(event: MessageEvent<EmojiWorkerMessage>) {
  const { data } = event;
  if (data.type === 'debug') {
    debug.enable(data.debugValue);
  } else if (data.type === 'load') {
    void loadData(data.storeName, data.force ?? false);
  }
}

const loadData = onceAsyncByArgs(async (storeName: string, force: boolean) => {
  let importCount: number | undefined;
  if (storeName === EMOJI_TYPE_CUSTOM) {
    importCount = (await importCustomEmojiData(force))?.length;
  } else if (storeName === EMOJI_DB_NAME_SHORTCODES) {
    importCount = (await importLegacyShortcodes())?.length;
  } else {
    importCount = (await importEmojiData(storeName))?.length;
  }

  if (importCount) {
    self.postMessage({
      type: 'done',
      storeName,
      importCount,
    } satisfies EmojiWorkerMessage);
  }
});
