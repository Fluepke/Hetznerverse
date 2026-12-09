import { memo, useState, useCallback, useId } from 'react';

import { FormattedMessage, useIntl } from 'react-intl';

import classNames from 'classnames';

import { XIcon } from '@phosphor-icons/react';

import { useSelectableClick } from '@/mastodon/hooks/useSelectableClick';

import { Button, IconButton } from '../button';
import { Popover } from '../popover';
import type { PopoverChildProps } from '../popover';

import classes from './styles.module.scss';

interface AltTextBadgeProps {
  description: string;
  className?: string;
}

export const AltTextBadge = memo(function AltTextBadge({
  description,
  className,
}: AltTextBadgeProps) {
  const uniqueId = useId();
  const popoverId = `${uniqueId}-popover`;
  const titleId = `${uniqueId}-title`;
  const [openReference, setOpenReference] = useState<HTMLButtonElement | null>(
    null,
  );
  const handleClick = useCallback<React.MouseEventHandler<HTMLButtonElement>>(
    (event) => {
      const button = event.currentTarget;
      setOpenReference((open) => (open ? null : button));
    },
    [],
  );

  const handleClose = useCallback(() => {
    setOpenReference(null);
    openReference?.focus({ preventScroll: true });
  }, [openReference]);

  return (
    <>
      <Button
        size='xs'
        type='button'
        color='media'
        expandHitArea={3}
        className={classNames('media-gallery__alt__label', className)}
        onClick={handleClick}
        aria-expanded={openReference !== null}
        aria-controls={openReference ? popoverId : undefined}
        aria-haspopup='dialog'
        tooltip={{
          type: 'description',
          text: (
            <FormattedMessage
              id='alt_text_badge.title'
              defaultMessage='Image description'
            />
          ),
        }}
      >
        ALT
        {/* Not translatable so it stays compact, like an icon */}
      </Button>

      {openReference && (
        <Popover
          isOpen
          onClose={handleClose}
          reference={openReference}
          placement='bottom-start'
          offset={4}
        >
          {({ props }) => (
            <AltTextDialog
              popoverProps={props}
              popoverId={popoverId}
              titleId={titleId}
              description={description}
              onClose={handleClose}
            />
          )}
        </Popover>
      )}
    </>
  );
});

function focusDialog(node: HTMLDivElement | null) {
  node?.focus({ preventScroll: true });
}

const AltTextDialog: React.FC<{
  popoverProps: PopoverChildProps;
  popoverId: string;
  titleId: string;
  description: string;
  onClose: () => void;
}> = ({ popoverProps, popoverId, titleId, description, onClose }) => {
  const intl = useIntl();
  const [handleMouseDown, handleMouseUp] = useSelectableClick(onClose);

  return (
    <div {...popoverProps} className='hover-card-controller'>
      <div // eslint-disable-line jsx-a11y/no-noninteractive-element-interactions
        className='info-tooltip dropdown-animation'
        role='dialog'
        aria-labelledby={titleId}
        ref={focusDialog}
        id={popoverId}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        <h4 id={titleId}>
          <FormattedMessage
            id='alt_text_badge.title'
            defaultMessage='Image description'
          />
        </h4>
        <IconButton
          icon={XIcon}
          onClick={onClose}
          variant='ghost'
          className={classes.closeButton}
          tooltipPlacement='top'
        >
          {intl.formatMessage({
            id: 'lightbox.close',
            defaultMessage: 'Close',
          })}
        </IconButton>
        <p>{description}</p>
      </div>
    </div>
  );
};
