import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { FC } from 'react';

import { useIntl } from 'react-intl';
import type { IntlShape } from 'react-intl';

import {
  formatTime,
  MAX_TIMEOUT,
  relativeTimeParts,
  SECOND,
  unitToTime,
} from '@/mastodon/utils/time';

import { MeasuringArticleContext } from '../scrollable_list/measurement_context';

const dateFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
} as const;

// Timeline posts remount when they scroll back into view.
const timestampTitles = new WeakMap<IntlShape, Map<number, string>>();
const timestampTitleLimit = 128;

function formatTimestampTitle(intl: IntlShape, timestamp: number) {
  let titles = timestampTitles.get(intl);
  if (!titles) {
    titles = new Map();
    timestampTitles.set(intl, titles);
  }

  const cached = titles.get(timestamp);
  if (cached !== undefined) return cached;

  const title = intl.formatDate(timestamp, dateFormatOptions);
  if (titles.size === timestampTitleLimit) {
    const oldest = titles.keys().next();
    if (!oldest.done) titles.delete(oldest.value);
  }
  titles.set(timestamp, title);
  return title;
}

export const RelativeTimestamp: FC<
  {
    timestamp: string;
    long?: boolean;
    noTime?: boolean;
    hasFuture?: boolean;
  } & Omit<React.ComponentPropsWithRef<'time'>, 'dateTime' | 'title'>
> = ({
  timestamp,
  long = false,
  noTime = false,
  hasFuture = false,
  ...props
}) => {
  const intl = useIntl();
  const measuring = useContext(MeasuringArticleContext);
  const refreshOnReveal = useRef(measuring);
  const [now, setNow] = useState(() => Date.now());

  const date = useMemo(() => {
    const date = new Date(timestamp);
    return !hasFuture ? new Date(Math.min(date.getTime(), now)) : date;
  }, [hasFuture, now, timestamp]);
  const ts = date.getTime();

  useEffect(() => {
    if (measuring) {
      refreshOnReveal.current = true;
      return;
    }

    let timeoutId = 0;
    const scheduleNextUpdate = () => {
      const { unit, delta } = relativeTimeParts(ts);
      const unitDelay = unitToTime(unit);
      const remainder = Math.abs(delta % unitDelay);
      const minDelay = 10 * SECOND;
      const delay = Math.min(
        Math.max(delta < 0 ? unitDelay - remainder : remainder, minDelay),
        MAX_TIMEOUT,
      );

      timeoutId = window.setTimeout(update, delay);
    };

    const update = () => {
      refreshOnReveal.current = false;
      setNow(Date.now());
      scheduleNextUpdate();
    };

    if (refreshOnReveal.current) {
      // The label may have crossed a time boundary during measurement.
      timeoutId = window.setTimeout(update, 0);
    } else {
      scheduleNextUpdate();
    }

    return () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [measuring, ts]);

  const daysOnly = !timestamp.includes('T') || noTime;
  const relativeTime = useMemo(
    () =>
      formatTime({
        timestamp: ts,
        intl,
        short: !long,
        noTime: daysOnly,
        now,
      }),
    [ts, intl, long, daysOnly, now],
  );

  return (
    <time
      {...props}
      dateTime={timestamp}
      title={measuring ? undefined : formatTimestampTitle(intl, ts)}
    >
      {relativeTime}
    </time>
  );
};
