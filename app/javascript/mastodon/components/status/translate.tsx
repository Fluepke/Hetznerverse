import { useEffect } from 'react';

import { FormattedMessage, useIntl } from 'react-intl';

import { TranslateIcon } from '@phosphor-icons/react';

import { fetchServerTranslationLanguages } from '@/mastodon/actions/server';
import { useIdentity } from '@/mastodon/identity_context';
import { languages as preloadedLanguages } from '@/mastodon/initial_state';
import type { AnyStatusShape } from '@/mastodon/models/status';
import { useAppDispatch, useAppSelector } from '@/mastodon/store';
import { getStatusSearchText } from '@/mastodon/utils/status_search_text';

import { Button } from '../button';

import classes from './styles.module.scss';

interface TranslateButtonProps {
  status: AnyStatusShape;
  onTranslate: React.MouseEventHandler<HTMLButtonElement>;
}

const TranslationControl: React.FC<
  TranslateButtonProps & { targetLanguage: string }
> = ({ status, onTranslate, targetLanguage }) => {
  const dispatch = useAppDispatch();
  const needsLanguages = useAppSelector(
    (state) => !state.server.translationLanguages.item,
  );
  const canTranslate = useAppSelector(
    (state) =>
      state.server.translationLanguages.item?.[status.language]?.includes(
        targetLanguage,
      ) ?? false,
  );
  const { translation } = status;

  useEffect(() => {
    if (needsLanguages) void dispatch(fetchServerTranslationLanguages());
  }, [dispatch, needsLanguages]);

  if (!canTranslate || getStatusSearchText(status)?.trim().length === 0) {
    return null;
  }

  if (!translation || translation.isLoading) {
    return (
      <div className={classes.translate}>
        <Button
          size='sm'
          clipPadding
          color='accent'
          variant='ghost'
          onClick={onTranslate}
          leadingIcon={TranslateIcon}
          loading={translation?.isLoading}
        >
          <FormattedMessage id='status.translate' defaultMessage='Translate' />
        </Button>
      </div>
    );
  }

  const language = preloadedLanguages?.find(
    (lang) => lang[0] === translation.detected_source_language,
  );
  const languageName = language
    ? language[1]
    : translation.detected_source_language;
  const provider = translation.provider;

  return (
    <div className={classes.translate}>
      <Button
        size='sm'
        clipPadding
        color='accent'
        variant='ghost'
        onClick={onTranslate}
        leadingIcon={TranslateIcon}
      >
        <FormattedMessage
          id='status.show_original'
          defaultMessage='Show original'
        />
      </Button>

      <div className={classes.translateInfo}>
        <FormattedMessage
          id='status.translated_from_with'
          defaultMessage='Translated from {lang} using {provider}'
          values={{ lang: languageName, provider }}
        />
      </div>
    </div>
  );
};

export const TranslateButton: React.FC<TranslateButtonProps> = (props) => {
  const { signedIn } = useIdentity();
  const { locale } = useIntl();
  const { language, visibility } = props.status;
  const targetLanguage = locale.replace(/[_-].*/, '');

  if (
    !signedIn ||
    !['public', 'unlisted'].includes(visibility) ||
    !language ||
    language === targetLanguage
  ) {
    return null;
  }

  return <TranslationControl {...props} targetLanguage={targetLanguage} />;
};
