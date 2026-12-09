import { SHOULD_AUTOBATCH } from '@reduxjs/toolkit';

import { createPollFromServerJSON } from 'mastodon/models/poll';

import { importAccounts } from './accounts';
import { importCustomEmoji } from './emoji';
import { normalizeStatus } from './normalizer';
import { importStatusEntities } from './status_entities';
import { fetchAccountsForCollectionPreview } from '@/mastodon/reducers/slices/collections';

export const STATUS_IMPORT   = 'STATUS_IMPORT';

function addFirst(entries, object) {
  if (!entries.has(object.id)) {
    entries.set(object.id, object);
  }
}

export function importStatus(status) {
  return { type: STATUS_IMPORT, status };
}

export function importFetchedAccount(account) {
  return importFetchedAccounts([account]);
}

function prepareAccounts(accounts) {
  const normalAccounts = new Map();

  function processAccount(account) {
    addFirst(normalAccounts, account);

    if (account.moved) {
      processAccount(account.moved);
    }

    if (account.emojis?.length && account.username === account.acct) {
      importCustomEmoji(account.emojis);
    }
  }

  for (const account of accounts) {
    processAccount(account);
  }

  return [...normalAccounts.values()];
}

export function importFetchedAccounts(accounts, options = {}) {
  const action = importAccounts({ accounts: prepareAccounts(accounts) });
  return options.batch ? { ...action, meta: { [SHOULD_AUTOBATCH]: true } } : action;
}

export function importFetchedStatus(status, options = {}) {
  return importFetchedStatuses([status], options);
}

export function importFetchedStatuses(statuses, options = {}) {
  return (dispatch, getState) => {
    const state = getState();
    const accounts = new Map();
    const normalStatuses = new Map();
    const polls = new Map();
    const filters = new Map();
    const collections = new Map();

    function processStatus(status) {
      if (!normalStatuses.has(status.id)) {
        normalStatuses.set(status.id, normalizeStatus(status, state.statuses.get(status.id), options));
      }
      addFirst(accounts, status.account);

      if (status.filtered) {
        status.filtered.forEach(result => addFirst(filters, result.filter));
      }

      // Repeated posts can include different nested entities.
      if (status.reblog?.id) {
        processStatus(status.reblog);
      }

      if (status.quote?.quoted_status) {
        processStatus(status.quote.quoted_status);
      }

      if (status.poll?.id && !polls.has(status.poll.id)) {
        polls.set(status.poll.id, createPollFromServerJSON(status.poll, state.polls[status.poll.id]));
      }

      if (status.tagged_collections.length) {
        status.tagged_collections.forEach(collection => addFirst(collections, collection));
      }

      if (status.card) {
        status.card.authors.forEach(author => author.account && addFirst(accounts, author.account));
      }

      if (status.emojis?.length && status.account.username === status.account.acct) {
        importCustomEmoji(status.emojis);
      }
    }

    statuses.forEach(processStatus);

    if (normalStatuses.size > 0 || options.timelinePage) {
      const action = importStatusEntities({
        accounts: prepareAccounts(accounts.values()),
        filters: [...filters.values()],
        polls: [...polls.values()],
        statuses: [...normalStatuses.values()],
        ...(options.timelinePage && {
          timelinePage: {
            ...options.timelinePage,
            statusIds: statuses.map(status => status.id),
          },
        }),
        ...(options.timelineUpdate && { timelineUpdate: options.timelineUpdate }),
      });
      dispatch(options.batch && !options.timelinePage ? { ...action, meta: { [SHOULD_AUTOBATCH]: true } } : action);
    }
    fetchAccountsForCollectionPreview([...collections.values()], dispatch);
  };
}
