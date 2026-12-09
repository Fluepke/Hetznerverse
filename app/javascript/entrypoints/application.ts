import { prefetchHomeTimeline } from 'mastodon/actions/timelines';
import { HomeTimeline } from 'mastodon/features/ui/util/async-components';
import { forceSingleColumn, getAccessToken, me } from 'mastodon/initial_state';
import { loadLocale } from 'mastodon/locales';
import main from 'mastodon/main';
import { loadPolyfills } from 'mastodon/polyfills';
import { loadInertPolyfill } from 'mastodon/polyfills/inert';

import '../styles/fonts/inter-app.scss';

const startsOnHome =
  me &&
  forceSingleColumn &&
  getAccessToken() &&
  ['/', '/home', '/timelines/home'].includes(window.location.pathname);

if (startsOnHome) {
  prefetchHomeTimeline();
}

const polyfillsReady = loadPolyfills();
if (startsOnHome) {
  // Start loading the route and its dependencies while the locale loads.
  void polyfillsReady.then(HomeTimeline).catch(() => undefined);
}

Promise.all([polyfillsReady, loadLocale(), loadInertPolyfill()])
  .then(main)
  .catch((e: unknown) => {
    console.error(e);
  });
