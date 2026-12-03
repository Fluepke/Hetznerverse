(() => {
  'use strict';

  const NOTICE = 'Mastodon is free, open-source software, and a trademark of Mastodon gGmbH.';
  const DISCLAIMER = 'The Mastodon™ name is used under the server-use permission in Mastodon gGmbH’s Trademark Policy. This independently operated server is not affiliated with, endorsed by, or approved by Mastodon gGmbH.';
  const POLICY_URL = 'https://joinmastodon.org/eu/trademark';
  const WORD = /\bMastodon(?!™)/g;
  const EXCLUDED = [
    'script', 'style', 'noscript', 'textarea', 'input', 'option', 'code', 'pre', 'svg',
    '.mastodon-trademark-word', '.mastodon-trademark-dialog', '.mastodon-trademark-disclaimer',
    'article', '.status', '.status__content', '.reply-indicator__content',
    '.account__header__content', '.account__bio', '.display-name', '.account__display-name',
    '[contenteditable="true"]', '[data-mastodon-user-content]'
  ].join(',');

  const isExcluded = (node) => {
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return !element || Boolean(element.closest(EXCLUDED));
  };

  const makeTrademark = () => {
    const wrapper = document.createElement('span');
    wrapper.className = 'mastodon-trademark-word';
    wrapper.append('Mastodon');

    const mark = document.createElement('sup');
    mark.className = 'mastodon-trademark-mark';
    mark.textContent = '™';
    mark.tabIndex = 0;
    mark.setAttribute('role', 'button');
    mark.setAttribute('aria-label', 'Open Mastodon trademark notice');
    mark.setAttribute('title', NOTICE);
    wrapper.append(mark);
    return wrapper;
  };

  const replaceTextNode = (node) => {
    if (isExcluded(node) || !node.nodeValue || !WORD.test(node.nodeValue)) return;
    WORD.lastIndex = 0;

    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const match of node.nodeValue.matchAll(WORD)) {
      fragment.append(node.nodeValue.slice(cursor, match.index));
      fragment.append(makeTrademark());
      cursor = match.index + match[0].length;
    }
    fragment.append(node.nodeValue.slice(cursor));
    node.replaceWith(fragment);
  };

  const process = (root) => {
    if (root.nodeType === Node.TEXT_NODE) {
      replaceTextNode(root);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE || isExcluded(root)) return;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(replaceTextNode);

    for (const element of root.querySelectorAll('[title], [aria-label], [placeholder]')) {
      if (isExcluded(element)) continue;
      for (const attribute of ['title', 'aria-label', 'placeholder']) {
        const value = element.getAttribute(attribute);
        if (value) element.setAttribute(attribute, value.replace(WORD, 'Mastodon™'));
      }
    }
  };

  const ensureDialog = () => {
    let dialog = document.querySelector('.mastodon-trademark-dialog');
    if (dialog) return dialog;

    dialog = document.createElement('dialog');
    dialog.className = 'mastodon-trademark-dialog';
    dialog.setAttribute('aria-labelledby', 'mastodon-trademark-title');

    const card = document.createElement('div');
    card.className = 'mastodon-trademark-dialog__card';
    const title = document.createElement('h2');
    title.id = 'mastodon-trademark-title';
    title.textContent = 'Mastodon™ trademark notice';
    const notice = document.createElement('p');
    notice.textContent = NOTICE;
    const disclaimer = document.createElement('p');
    disclaimer.textContent = DISCLAIMER;
    const policy = document.createElement('a');
    policy.href = POLICY_URL;
    policy.target = '_blank';
    policy.rel = 'noopener noreferrer';
    policy.textContent = 'Read the Mastodon gGmbH Trademark Policy';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'mastodon-trademark-dialog__close';
    close.textContent = 'Close';
    close.addEventListener('click', () => dialog.close());
    card.append(title, notice, disclaimer, policy, close);
    dialog.append(card);
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    document.body.append(dialog);
    return dialog;
  };

  const ensureAboutDisclaimer = () => {
    if (location.pathname !== '/about' || document.querySelector('.mastodon-trademark-disclaimer')) return;
    const paragraph = [...document.querySelectorAll('p')].find((candidate) =>
      candidate.textContent.includes('is free, open-source software, and a trademark of')
    );
    if (!paragraph) return;

    paragraph.className = 'mastodon-trademark-disclaimer';
    paragraph.replaceChildren();
    paragraph.append(DISCLAIMER + ' ');
    const link = document.createElement('a');
    link.href = POLICY_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Trademark Policy';
    paragraph.append(link);
  };

  const openNotice = (event) => {
    const mark = event.target.closest?.('.mastodon-trademark-mark');
    if (!mark) return;
    event.preventDefault();
    event.stopPropagation();
    const dialog = ensureDialog();
    if (!dialog.open) dialog.showModal();
  };

  const initialize = () => {
    document.title = document.title.replace(WORD, 'Mastodon™');
    for (const meta of document.querySelectorAll('meta[content]')) {
      if (meta.content.includes('Mastodon')) meta.content = meta.content.replace(WORD, 'Mastodon™');
    }
    process(document.body);
    ensureAboutDisclaimer();

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') replaceTextNode(mutation.target);
        mutation.addedNodes.forEach(process);
      }
      ensureAboutDisclaimer();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    document.addEventListener('click', openNotice, true);
    document.addEventListener('keydown', (event) => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.mastodon-trademark-mark')) {
        openNotice(event);
      }
    }, true);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }
})();
