import { SHOULD_AUTOBATCH } from '@reduxjs/toolkit';

import { createPollFromServerJSON } from 'mastodon/models/poll';

import { importAccounts } from './accounts';
import { importCustomEmojiGroups } from './emoji';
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

function prepareAccounts(accounts, emojiGroups) {
  const normalAccounts = new Map();

  function processAccount(account) {
    addFirst(normalAccounts, account);

    if (account.moved) {
      processAccount(account.moved);
    }

    if (account.emojis?.length && account.username === account.acct) {
      emojiGroups.push(account.emojis);
    }
  }

  for (const account of accounts) {
    processAccount(account);
  }

  return [...normalAccounts.values()];
}

export function importFetchedAccounts(accounts, options = {}) {
  const emojiGroups = [];
  const action = importAccounts({ accounts: prepareAccounts(accounts, emojiGroups) });
  void importCustomEmojiGroups(emojiGroups);
  return options.batch ? { ...action, meta: { [SHOULD_AUTOBATCH]: true } } : action;
}

export function importFetchedStatus(status, options = {}) {
  return importFetchedStatuses([status], options);
}

/**
 * @param {import('../../api_types/statuses').ApiStatusJSON[]} statuses
 * @param {(batch: import('../../api_types/statuses').ApiStatusJSON[]) => void} publish
 */
export function publishIndependentStatusBatches(statuses, publish) {
  let batch = [];
  const ids = new Set();
  const flush = () => {
    if (batch.length) publish(batch);
    batch = [];
    ids.clear();
  };

  for (const status of statuses) {
    // Let each dependent import see the reducer state from earlier events.
    if (ids.has(status.id) || status.reblog || status.quote?.quoted_status ||
        status.poll || status.filtered?.length || status.tagged_collections.length) {
      flush();
      publish([status]);
    } else {
      batch.push(status);
      ids.add(status.id);
    }
  }
  flush();
}

export function importFetchedStatuses(statuses, options = {}) {
  return (dispatch, getState) => {
    const state = getState();
    const accounts = new Map();
    const normalStatuses = new Map();
    const polls = new Map();
    const filters = new Map();
    const collections = new Map();
    const emojiGroups = [];
    const accountBatches = options.accountBatches;
    const leadingAccounts = accountBatches
      ? prepareAccounts(accountBatches.before, emojiGroups)
      : [];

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
        emojiGroups.push(status.emojis);
      }
    }

    const orderedAccounts = options.timelineUpdates || options.preserveAccountOrder ? [] : null;
    for (const status of statuses) {
      processStatus(status);
      if (orderedAccounts) {
        // Keep the account snapshots in the same order as individual events.
        for (const account of prepareAccounts(accounts.values(), emojiGroups)) {
          orderedAccounts.push(account);
        }
        accounts.clear();
      }
    }

    if (normalStatuses.size > 0 || leadingAccounts.length || accountBatches?.after.length) {
      const statusAccounts = orderedAccounts ?? prepareAccounts(accounts.values(), emojiGroups);
      // Keep successive versions of an account in their original import order.
      const importedAccounts = accountBatches
        ? leadingAccounts.concat(statusAccounts, prepareAccounts(accountBatches.after, emojiGroups))
        : statusAccounts;

      const action = importStatusEntities({
        accounts: importedAccounts,
        filters: [...filters.values()],
        polls: [...polls.values()],
        statuses: [...normalStatuses.values()],
        ...(options.timelineUpdate && { timelineUpdate: options.timelineUpdate }),
        ...(options.timelineUpdates && { timelineUpdates: options.timelineUpdates }),
      });
      dispatch(options.batch ? { ...action, meta: { [SHOULD_AUTOBATCH]: true } } : action);
    }
    void importCustomEmojiGroups(emojiGroups);
    fetchAccountsForCollectionPreview([...collections.values()], dispatch);
  };
}
