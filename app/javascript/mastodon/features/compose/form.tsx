import type React from 'react';
import { useCallback, useEffect, useId } from 'react';

import classNames from 'classnames';

import { insertEmojiCompose } from '@/mastodon/actions/compose';
import type { OnEmojiPick } from '@/mastodon/components/emoji/picker';
import { normalizeKey } from '@/mastodon/components/hotkeys/utils';
import {
  closeOrMinimizeComposer,
  getComposerTextarea,
} from '@/mastodon/reducers/slices/composer';
import { useAppDispatch, useAppSelector } from '@/mastodon/store';

import { ComposeAttachments } from './components/attachments';
import { ComposeFooter } from './components/footer';
import { ComposeFormHeader } from './components/header';
import { ComposeHints } from './components/hints';
import { LanguageButton } from './components/language';
import { LanguageGuessProvider } from './components/language_guess';
import { ComposeReply } from './components/reply';
import { selectComposePrivacy } from './components/selectors';
import { ComposeSensitiveField } from './components/sensitive';
import { ComposeSettingsMenu } from './components/settings';
import { ComposeTextarea } from './components/textarea';
import { ComposeVisibility } from './components/visibility';
import classes from './styles.module.scss';
import { submitComposer } from './submit';

interface ComposeFormProps {
  autoFocus?: boolean;
  headless?: boolean;
  className?: string;
  noMinimize?: boolean;
  redirectOnSuccess?: boolean;
}

export const ComposeForm: React.FC<
  ComposeFormProps & React.ComponentPropsWithRef<'form'>
> = ({
  autoFocus,
  headless,
  className,
  noMinimize,
  redirectOnSuccess,
  ...props
}) => {
  const visibility = useAppSelector(selectComposePrivacy);

  const { onEmojiPick, onSubmit } = useComposeHandlers({
    redirectOnSuccess,
  });

  const titleId = useId();
  const hintsId = useId();

  return (
    <LanguageGuessProvider>
      <form
        {...props}
        role='dialog'
        onSubmit={onSubmit}
        aria-labelledby={titleId}
        className={classNames(
          className,
          classes.root,
          headless && classes.headless,
          visibility === 'direct' && classes.background,
        )}
      >
        {!headless && (
          <ComposeFormHeader id={titleId} noMinimize={noMinimize} />
        )}

        <div className={classes.toolbar}>
          <ComposeVisibility className={classes.flexGrowWrap} />

          <LanguageButton />

          <ComposeSettingsMenu />
        </div>

        <ComposeTextarea
          autoFocus={autoFocus}
          aria-describedby={hintsId}
          beforeTextArea={
            <>
              <ComposeReply />

              <ComposeSensitiveField />
            </>
          }
        >
          <ComposeAttachments className={classes.attachments} />
        </ComposeTextarea>

        <ComposeHints id={hintsId} />

        <ComposeFooter onEmojiPick={onEmojiPick} />
      </form>
    </LanguageGuessProvider>
  );
};

function useComposeHandlers({
  redirectOnSuccess,
}: {
  redirectOnSuccess?: boolean;
}) {
  const dispatch = useAppDispatch();

  const isModalOpen = useAppSelector((state) => state.modal.stack.size > 0);
  useEffect(() => {
    function escapeComposer(event: KeyboardEvent) {
      const key = normalizeKey(event.key);
      if (key !== 'escape' || isModalOpen) {
        return;
      }

      if (!event.defaultPrevented) {
        dispatch(closeOrMinimizeComposer());
      }
    }

    document.addEventListener('keydown', escapeComposer);
    return () => {
      document.removeEventListener('keydown', escapeComposer);
    };
  }, [dispatch, isModalOpen]);

  const onEmojiPick: OnEmojiPick = useCallback(
    (emoji) => {
      const position = getComposerTextarea()?.selectionStart ?? 0;
      dispatch(insertEmojiCompose(position, emoji));
    },
    [dispatch],
  );

  // Submit status
  const onSubmit = useCallback(
    (event?: React.SubmitEvent) => {
      if (event?.defaultPrevented) {
        return false;
      }
      dispatch(
        submitComposer({
          redirectOnSuccess,
        }),
      );

      event?.preventDefault();
      return false;
    },
    [dispatch, redirectOnSuccess],
  );

  return {
    onSubmit,
    onEmojiPick,
  };
}
