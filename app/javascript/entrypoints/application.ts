import { prefetchHomeTimeline } from 'mastodon/actions/timelines';
import { forceSingleColumn, getAccessToken, me } from 'mastodon/initial_state';
import { loadLocale } from 'mastodon/locales';
import main from 'mastodon/main';
import { loadPolyfills } from 'mastodon/polyfills';
import { loadInertPolyfill } from 'mastodon/polyfills/inert';

import '../styles/fonts/inter-app.scss';

if (
  me &&
  forceSingleColumn &&
  getAccessToken() &&
  ['/', '/home', '/timelines/home'].includes(window.location.pathname)
) {
  prefetchHomeTimeline();
}

Promise.all([loadPolyfills(), loadLocale(), loadInertPolyfill()])
  .then(main)
  .catch((e: unknown) => {
    console.error(e);
  });
