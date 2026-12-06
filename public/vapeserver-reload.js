(() => {
  'use strict';

  const navigation = performance.getEntriesByType('navigation')[0];
  if (navigation?.type !== 'reload' || window !== window.top) return;

  const overlay = document.createElement('dialog');
  if (typeof overlay.showModal !== 'function') return;

  const countKey = 'hetznerverse:vapeserver-reloads';
  try {
    const reloads = (Number(sessionStorage.getItem(countKey)) || 0) + 1;
    sessionStorage.setItem(countKey, String(reloads % 4));
    if (reloads % 4 !== 0) return;
  } catch {
    // The interstitial is optional if the browser blocks storage.
    return;
  }

  overlay.setAttribute('aria-label', 'VapeServer satire');
  Object.assign(overlay.style, {
    inset: '0',
    width: '100%',
    height: '100%',
    maxWidth: 'none',
    maxHeight: 'none',
    margin: '0',
    padding: '0',
    border: '0',
    overflow: 'hidden',
  });

  const frame = document.createElement('iframe');
  frame.title = 'VapeServer proof-of-work parody';
  frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
  frame.referrerPolicy = 'no-referrer';
  Object.assign(frame.style, {
    display: 'block',
    width: '100%',
    height: '100%',
    border: '0',
  });

  let watchdog;
  function closeOverlay() {
    clearTimeout(watchdog);
    window.removeEventListener('message', onMessage);
    window.removeEventListener('pagehide', closeOverlay);
    overlay.close();
    overlay.remove();
  }

  function onMessage(event) {
    if (
      event.origin === 'null' &&
      event.source === frame.contentWindow &&
      event.data === 'hetznerverse:vapeserver-finished'
    ) {
      closeOverlay();
    }
  }

  overlay.addEventListener('cancel', event => event.preventDefault());
  frame.src = '/vapeserver-challenge.html';
  overlay.append(frame);
  document.body.append(overlay);
  window.addEventListener('message', onMessage);
  window.addEventListener('pagehide', closeOverlay);
  overlay.showModal();
  // Restore access if the frame or its script fails to load.
  watchdog = setTimeout(closeOverlay, 15_000);
})();
