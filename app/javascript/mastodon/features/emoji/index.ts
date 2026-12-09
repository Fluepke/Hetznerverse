import type { ApiCustomEmojiJSON } from '@/mastodon/api_types/custom_emoji';
import { initialState } from '@/mastodon/initial_state';
import { onceAsyncByArgs } from '@/mastodon/utils/promises';

import type { CustomEmojiCatalog } from './catalog';
import { EMOJI_DB_RELOAD_EVENT } from './constants';
import { toSupportedLocale } from './locale';
import type { EmojiWorkerMessage } from './types';
import { emojiLogger } from './utils';

const userLocale = toSupportedLocale(initialState?.meta.locale ?? 'en');

let worker: Worker | null = null;

const log = emojiLogger('index');
const workerLog = emojiLogger('worker');

// This is too short, but better to fallback quickly than wait.
const WORKER_TIMEOUT = 2_000;

// Handle reload events
window.addEventListener(
  EMOJI_DB_RELOAD_EVENT,
  () => void handleEmojiDbReload(),
);

export async function initializeEmoji() {
  log('initializing emojis');

  // Create a temp worker, and assign it to the module-level worker once we know it's ready.
  let tempWorker: Worker | null = null;
  if (!worker && 'Worker' in window) {
    try {
      const { default: EmojiWorker } = await import('./worker?worker&inline');
      tempWorker = new EmojiWorker();
    } catch (err) {
      console.warn('Error creating web worker:', err);
    }
  }

  if (!tempWorker) {
    void fallbackLoad();
    return;
  }

  const timeoutId = setTimeout(() => {
    log('worker is not ready after timeout');
    void fallbackLoad();
  }, WORKER_TIMEOUT);

  tempWorker.addEventListener(
    'message',
    (event: MessageEvent<EmojiWorkerMessage>) => {
      const { data: message } = event;

      worker ??= tempWorker;
      clearTimeout(timeoutId);

      const { type } = message;
      if (type === 'log') {
        workerLog(message.message);
      } else if (type === 'custom-catalog') {
        void loadEmojisToStore(message.catalog);
      } else if (type === 'db-blocked') {
        window.dispatchEvent(new Event(EMOJI_DB_RELOAD_EVENT));
      }

      if (type !== 'ready') {
        return; // Exit for other messages.
      }

      const debugValue = localStorage.getItem('debug');
      if (debugValue) {
        messageWorker({ type: 'debug', debugValue });
      }

      workerLog('loading data');
      messageWorker(userLocale);
      messageWorker('custom');
      messageWorker('shortcodes');
      void loadEmojisToStore();
    },
  );
}

async function fallbackLoad() {
  log('falling back to main thread for loading');

  const { importCustomEmojiData, importLegacyShortcodes, importEmojiData } =
    await import('./loader');

  const customEmojis = await importCustomEmojiData();
  if (customEmojis) await publishCustomEmojis(customEmojis);
  else await loadEmojisToStore();

  const shortcodes = await importLegacyShortcodes();
  if (shortcodes?.length) {
    log('loaded %d legacy shortcodes', shortcodes.length);
  }

  const emojis = await importEmojiData(userLocale);
  if (emojis) {
    log('loaded %d emojis to locale %s', emojis.length, userLocale);
  }
}

export async function loadCustomEmoji() {
  if (worker) {
    messageWorker({ type: 'load', storeName: 'custom', force: true });
    return;
  }
  await refreshCustomEmojiWithoutWorker();
}

const refreshCustomEmojiWithoutWorker = onceAsyncByArgs(async () => {
  const { importCustomEmojiData } = await import('./loader');
  const emojis = await importCustomEmojiData(true);
  if (emojis) await publishCustomEmojis(emojis);
});

async function publishCustomEmojis(emojis: ApiCustomEmojiJSON[]) {
  const { buildCustomEmojiCatalog } = await import('./catalog');
  await loadEmojisToStore(buildCustomEmojiCatalog(emojis));
}

function messageWorker(data: EmojiWorkerMessage | string) {
  if (!worker) {
    return;
  }
  if (typeof data === 'string') {
    worker.postMessage({
      type: 'load',
      storeName: data,
    } satisfies EmojiWorkerMessage);
  } else {
    worker.postMessage(data);
  }
}

async function loadEmojisToStore(catalog?: CustomEmojiCatalog) {
  const { store } = await import('@/mastodon/store');
  const { loadCustomEmojis, replaceCustomEmojiCatalog } =
    await import('@/mastodon/reducers/slices/emojis');

  if (catalog) {
    store.dispatch(replaceCustomEmojiCatalog(catalog));
  } else {
    await store.dispatch(loadCustomEmojis());
  }

  log('loaded emoji data into store');
}

async function handleEmojiDbReload() {
  log('Emoji database reload needed, triggering warning');
  const { store } = await import('@/mastodon/store');
  const { needsReload } = await import('@/mastodon/actions/app');
  store.dispatch(needsReload());
}
