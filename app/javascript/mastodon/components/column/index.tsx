import { useCallback, useRef, useMemo } from 'react';

import classNames from 'classnames';

import { getColumnSkipLinkId } from '@/mastodon/features/ui/components/skip_links';
import { useScrollSensor } from '@/mastodon/hooks/useScrollSensor';
import { scrollTop } from 'mastodon/scroll';

import {
  ColumnContext,
  ColumnScrollSensorContext,
  useColumnIndexContext,
} from './context';
import classes from './styles.module.scss';

interface ColumnProps {
  children?: React.ReactNode;
  label?: string;
  bindToDocument?: boolean;
  className?: string;
}

const scrollSensorOptions = { placement: 'top', tolerance: 4 } as const;

export const Column: React.FC<ColumnProps> = ({
  children,
  label,
  bindToDocument,
  className,
}) => {
  const nodeRef = useRef<HTMLDivElement>(null);

  const { sensor: scrollSensor, isInViewport: isSensorInViewport } =
    useScrollSensor(scrollSensorOptions);

  const scrollToTop = useCallback(() => {
    const scrollable = bindToDocument
      ? document.scrollingElement
      : nodeRef.current?.querySelector('.scrollable');
    if (scrollable) scrollTop(scrollable);
  }, [bindToDocument]);

  const contextValue = useMemo(
    () => ({
      isScrolledToTop: isSensorInViewport,
      scrollTop: scrollToTop,
    }),
    [isSensorInViewport, scrollToTop],
  );

  const columnIndex = useColumnIndexContext();

  return (
    <div
      role='region'
      ref={nodeRef}
      className={classNames(classes.root, className)}
      data-column-root // Used by hotkey handling code
      aria-label={label}
      aria-labelledby={
        label === undefined ? getColumnSkipLinkId(columnIndex) : undefined
      }
    >
      {
        // In multi-column mode, the scrollSensor is attached in <Scrollable>
        bindToDocument ? scrollSensor : null
      }
      <ColumnContext.Provider value={contextValue}>
        <ColumnScrollSensorContext.Provider
          value={bindToDocument ? null : scrollSensor}
        >
          {children}
        </ColumnScrollSensorContext.Provider>
      </ColumnContext.Provider>
    </div>
  );
};
