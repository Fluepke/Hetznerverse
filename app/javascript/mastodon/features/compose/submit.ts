import { isList } from 'immutable';

import { length } from 'stringz';

import { changeCompose, submitCompose } from '@/mastodon/actions/compose';
import { PRIVATE_QUOTE_MODAL_ID } from '@/mastodon/actions/compose_typed';
import { openModal } from '@/mastodon/actions/modal';
import type {
  ApiStatusJSON,
  StatusVisibility,
} from '@/mastodon/api_types/statuses';
import {
  addComposerError,
  getComposerTextarea,
  resetComposer,
} from '@/mastodon/reducers/slices/composer';
import { createAppThunk } from '@/mastodon/store/typed_functions';

import { countableText } from './util/counter';

export const submitComposer = createAppThunk(
  (
    arg: undefined | { redirectOnSuccess?: boolean; force?: boolean } = {},
    { getState, dispatch },
  ) => {
    const textareaValue = getComposerTextarea()?.value;
    if (
      textareaValue &&
      (getState().compose.get('text') as string) !== textareaValue
    ) {
      dispatch(changeCompose(textareaValue));
    }

    const { compose, meta, statuses, server, settings } = getState();

    const text =
      (compose.get('text') as string) + (compose.get('spoiler_text') as string);

    const attachments = compose.get('media_attachments');
    if (!text.trim() && isList(attachments) && attachments.isEmpty()) {
      dispatch(addComposerError('empty'));
    }

    const maxChars =
      server.server.item?.configuration.statuses.max_characters ?? 500;
    const textLength = length(countableText(text));
    if (textLength > maxChars) {
      dispatch(addComposerError('too-long'));
    }

    // We need to get a fresh state to detect the dispatched errors.
    const {
      composer: { publishErrors },
    } = getState();
    if (publishErrors.length > 0) {
      return;
    }

    const privacy = compose.get('privacy') as StatusVisibility;
    const missingAltText = (
      compose.get('media_attachments') as unknown as Immutable.List<
        Immutable.Map<string, string>
      >
    ).some(
      (media) =>
        ['image', 'gifv'].includes(media.get('type') ?? '') &&
        (media.get('description') ?? '').length === 0,
    );
    const me = meta.get('me') as string | null;
    const quotedStatusId = compose.get('quoted_status_id') as string | null;
    const quoteToPrivate =
      !!quotedStatusId &&
      privacy === 'private' &&
      statuses.getIn([quotedStatusId, 'account']) !== me &&
      !settings.getIn(['dismissed_banners', PRIVATE_QUOTE_MODAL_ID]);

    const { force, redirectOnSuccess } = arg;

    if (
      !!meta.get('missing_alt_text_modal') &&
      missingAltText &&
      privacy !== 'direct' &&
      !force
    ) {
      dispatch(
        openModal({
          modalType: 'CONFIRM_MISSING_ALT_TEXT',
          modalProps: {},
        }),
      );
    } else if (quoteToPrivate && !force) {
      dispatch(
        openModal({
          modalType: 'CONFIRM_PRIVATE_QUOTE_NOTIFY',
          modalProps: {},
        }),
      );
    } else {
      dispatch(
        submitCompose((status: ApiStatusJSON) => {
          if (redirectOnSuccess) {
            window.location.assign(status.url);
          }

          dispatch(resetComposer());
        }),
      );
    }
  },
);
