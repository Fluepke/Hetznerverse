import { useCallback, useRef, useState } from 'react';

import { FormattedMessage } from 'react-intl';

import classNames from 'classnames';

import { CaretRightIcon } from '@phosphor-icons/react';

import { VERTICAL_LANG_CODES } from '@/mastodon/locales';
import type {
  ExpandedStatusShape,
  StatusShape,
} from '@/mastodon/models/status';

import { Button } from '../button';
import { EmojiHTML } from '../emoji/html';

import classes from './content.module.scss';
import { useHandlersForStatus } from './hooks';

const MAX_LINES = 35;

const overflowChecks = new WeakMap<
  Element,
  { checkHorizontal: boolean; setOverflowing: (overflowing: boolean) => void }
>();
let overflowObserver: ResizeObserver | undefined;

function observeOverflow(
  node: HTMLDivElement,
  checkHorizontal: boolean,
  setOverflowing: (overflowing: boolean) => void,
) {
  overflowObserver ??= new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const check = overflowChecks.get(target);
      if (check) {
        check.setOverflowing(
          target.scrollHeight > target.clientHeight ||
            (check.checkHorizontal &&
              target.scrollWidth - target.clientWidth > 1),
        );
      }
    }
  });
  overflowChecks.set(node, { checkHorizontal, setOverflowing });
  overflowObserver.observe(node);
  return () => {
    overflowObserver?.unobserve(node);
    overflowChecks.delete(node);
  };
}

export const StatusContent: React.FC<
  {
    status: Omit<StatusShape | ExpandedStatusShape, 'reblog'>;
    statusContent?: string;
    htmlFragment?: DocumentFragment;
    onTranslate?: () => void;
    onReadMore?: () => void;
    collapsible?: boolean;
  } & React.ComponentPropsWithRef<'div'>
> = ({
  status,
  statusContent,
  htmlFragment,
  onTranslate,
  onReadMore,
  collapsible,
  children,
  className,
  ...props
}) => {
  const text =
    statusContent ?? status.translation?.contentHtml ?? status.contentHtml;
  const language = status.translation?.language ?? status.language;

  const canCollapse = !!onReadMore && !!collapsible;
  const checkHorizontal = VERTICAL_LANG_CODES.includes(language);
  const [overflowing, setOverflowing] = useState(false);
  const lastOverflow = useRef(false);
  const reportOverflow = useCallback((next: boolean) => {
    if (lastOverflow.current === next) return;
    lastOverflow.current = next;
    setOverflowing(next);
  }, []);
  const onRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !canCollapse) return undefined;
      return observeOverflow(node, checkHorizontal, reportOverflow);
    },
    // Text edits can change the overflow while the capped box stays the same size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canCollapse, checkHorizontal, reportOverflow, text, htmlFragment],
  );

  const htmlHandlers = useHandlersForStatus(status);

  const isCollapsed = canCollapse && overflowing;

  const style = {
    '--max-height': `${MAX_LINES}lh`,
    ...props.style,
  } as React.CSSProperties;

  const content = (
    <div
      {...props}
      className={classNames(
        className,
        classes.root,
        canCollapse && classes.collapsible,
        isCollapsed && classes.collapsed,
      )}
      ref={onRef}
      style={style}
    >
      {text.trim().length > 0 && (
        <EmojiHTML
          className={classes.text}
          lang={language}
          htmlString={text}
          htmlFragment={htmlFragment}
          extraEmojis={status.emojis}
          skipEmptyEmojiContexts
          {...htmlHandlers}
        />
      )}

      {children}
    </div>
  );

  if (!canCollapse) return content;

  return (
    <div
      className={classNames(
        classes.collapsibleFrame,
        isCollapsed && classes.frameWithControl,
      )}
    >
      {content}
      {isCollapsed && (
        <Button
          size='sm'
          onClick={onReadMore}
          trailingIcon={CaretRightIcon}
          className={classes.readMore}
        >
          <FormattedMessage
            id='status.view_post'
            defaultMessage='View full post'
          />
        </Button>
      )}
    </div>
  );
};
