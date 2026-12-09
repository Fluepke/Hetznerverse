import { useCallback } from 'react';

import { FormattedMessage, useIntl } from 'react-intl';

import { EyeSlashIcon } from '@phosphor-icons/react';

import {
  toggleStatusSpoilers,
  toggleThreadCWs,
} from '@/mastodon/actions/statuses';
import type { StatusShape } from '@/mastodon/models/status';
import { selectHasAnyRelations } from '@/mastodon/selectors/contexts';
import type { FilterShape } from '@/mastodon/selectors/filters';
import {
  useAppDispatch,
  useAppSelector,
} from '@/mastodon/store/typed_functions';

import { Button } from '../button';
import { Callout } from '../callout/redesign';
import { EmojiHTML } from '../emoji/html';

import { useStatusContext } from './hooks';
import classes from './styles.module.scss';

export const StatusWarning: React.FC<{
  status: Pick<
    StatusShape,
    'id' | 'hidden' | 'spoilerHtml' | 'translation' | 'emojis'
  >;
  filterWarning?: FilterShape[];
  dismissedFilter: boolean;
  onFilterToggle: () => void;
  wrapperId?: string;
}> = ({
  status,
  filterWarning,
  dismissedFilter,
  onFilterToggle,
  wrapperId,
}) => {
  const { contextType } = useStatusContext();
  const intl = useIntl();
  const statusId = status.id;
  const spoilerText = status.translation?.spoilerHtml ?? status.spoilerHtml;

  const dispatch = useAppDispatch();
  const onToggleCW = useCallback(() => {
    dispatch(toggleStatusSpoilers(statusId));
  }, [dispatch, statusId]);

  const hasAnyReplies = useAppSelector((state) =>
    contextType === 'detailed' && !!spoilerText
      ? selectHasAnyRelations(state, statusId)
      : false,
  );
  const onToggleThreadCWs = useCallback(() => {
    dispatch(toggleThreadCWs(statusId));
  }, [dispatch, statusId]);

  return (
    <>
      {filterWarning && (
        <StatusWarningDisplay
          hidden={dismissedFilter}
          onToggle={onFilterToggle}
          wrapperId={wrapperId}
        >
          <FormattedMessage
            id='filter_warning.matches_filter'
            defaultMessage='Matches filter “<span>{title}</span>”'
            values={{
              title: intl.formatList(filterWarning.map(({ title }) => title)),
              span: (chunks) => <span>{chunks}</span>,
            }}
          />
        </StatusWarningDisplay>
      )}
      {!!spoilerText && (!filterWarning || dismissedFilter) && (
        <StatusWarningDisplay
          hidden={!status.hidden}
          onToggle={onToggleCW}
          onThreadToggle={
            contextType === 'detailed' && hasAnyReplies
              ? onToggleThreadCWs
              : undefined
          }
          wrapperId={wrapperId}
        >
          <EmojiHTML htmlString={spoilerText} extraEmojis={status.emojis} />
        </StatusWarningDisplay>
      )}
    </>
  );
};

const StatusWarningDisplay: React.FC<{
  hidden: boolean;
  onToggle: () => void;
  onThreadToggle?: () => void;
  children: React.ReactElement;
  wrapperId?: string;
}> = ({ hidden, onToggle, onThreadToggle, children, wrapperId }) => {
  return (
    <Callout
      className={classes.spoiler}
      aria-controls={wrapperId}
      icon={EyeSlashIcon}
      actions={
        <>
          <Button size='sm' onClick={onToggle}>
            {hidden ? (
              <FormattedMessage
                id='content_warning.hide_post'
                defaultMessage='Hide post'
              />
            ) : (
              <FormattedMessage
                id='content_warning.show_post'
                defaultMessage='Show post'
              />
            )}
          </Button>
          {onThreadToggle && (
            <Button size='sm' onClick={onThreadToggle}>
              {hidden ? (
                <FormattedMessage
                  id='content_warning.hide_thread'
                  defaultMessage='Hide entire thread'
                />
              ) : (
                <FormattedMessage
                  id='content_warning.show_thread'
                  defaultMessage='Show entire thread'
                />
              )}
            </Button>
          )}
        </>
      }
      data-interactive-post-content='true'
    >
      {children}
    </Callout>
  );
};
