import type { IntlShape } from 'react-intl';
import { defineMessages } from 'react-intl';

export const SECOND = 1000;
export const MINUTE = SECOND * 60;
export const HOUR = MINUTE * 60;
export const DAY = HOUR * 24;

export const MAX_TIMEOUT = 2147483647; // Maximum delay for setTimeout in browsers (approximately 24.8 days)

export type TimeUnit = 'second' | 'minute' | 'hour' | 'day';

export function relativeTimeParts(
  ts: number,
  now = Date.now(),
): { value: number; unit: TimeUnit; delta: number } {
  const delta = ts - now;
  const absDelta = Math.abs(delta);
  const sign = Math.sign(delta);

  if (absDelta < MINUTE) {
    return {
      value: sign * Math.floor(absDelta / SECOND),
      unit: 'second',
      delta,
    };
  }

  if (absDelta < HOUR) {
    return {
      value: sign * Math.floor(absDelta / MINUTE),
      unit: 'minute',
      delta,
    };
  }

  if (absDelta < DAY) {
    return { value: sign * Math.floor(absDelta / HOUR), unit: 'hour', delta };
  }

  return { value: sign * Math.floor(absDelta / DAY), unit: 'day', delta };
}

export function isSameUTCDay(ts: number, now = Date.now()): boolean {
  const date = new Date(ts);
  const nowDate = new Date(now);
  return (
    date.getUTCDate() === nowDate.getUTCDate() &&
    date.getUTCMonth() === nowDate.getUTCMonth() &&
    date.getUTCFullYear() === nowDate.getUTCFullYear()
  );
}

export function isSameYear(ts: number, now = Date.now()): boolean {
  const date = new Date(ts);
  const nowDate = new Date(now);
  return date.getFullYear() === nowDate.getFullYear();
}

export function unitToTime(unit: TimeUnit): number {
  switch (unit) {
    case 'second':
      return SECOND;
    case 'minute':
      return MINUTE;
    case 'hour':
      return HOUR;
    case 'day':
      return DAY;
  }
}

const timeMessages = defineMessages({
  today: { id: 'relative_time.today', defaultMessage: 'today' },
  just_now: { id: 'relative_time.just_now', defaultMessage: 'now' },
  just_now_full: {
    id: 'relative_time.full.just_now',
    defaultMessage: 'just now',
  },
  seconds: { id: 'relative_time.seconds', defaultMessage: '{number}s' },
  seconds_full: {
    id: 'relative_time.full.seconds',
    defaultMessage: '{number, plural, one {# second} other {# seconds}} ago',
  },
  minutes: { id: 'relative_time.minutes', defaultMessage: '{number}m' },
  minutes_full: {
    id: 'relative_time.full.minutes',
    defaultMessage: '{number, plural, one {# minute} other {# minutes}} ago',
  },
  hours: { id: 'relative_time.hours', defaultMessage: '{number}h' },
  hours_full: {
    id: 'relative_time.full.hours',
    defaultMessage: '{number, plural, one {# hour} other {# hours}} ago',
  },
  days: { id: 'relative_time.days', defaultMessage: '{number}d' },
  days_full: {
    id: 'relative_time.full.days',
    defaultMessage: '{number, plural, one {# day} other {# days}} ago',
  },
  moments_remaining: {
    id: 'time_remaining.moments',
    defaultMessage: 'Moments remaining',
  },
  seconds_remaining: {
    id: 'time_remaining.seconds',
    defaultMessage: '{number, plural, one {# second} other {# seconds}} left',
  },
  minutes_remaining: {
    id: 'time_remaining.minutes',
    defaultMessage: '{number, plural, one {# minute} other {# minutes}} left',
  },
  hours_remaining: {
    id: 'time_remaining.hours',
    defaultMessage: '{number, plural, one {# hour} other {# hours}} left',
  },
  days_remaining: {
    id: 'time_remaining.days',
    defaultMessage: '{number, plural, one {# day} other {# days}} left',
  },
});

const ABSOLUTE_PAST_AGE = 8 * DAY;
const NOW_SECONDS = 10;

// Most posts in a timeline share an age label, even across remounts.
const pastLabels = new WeakMap<
  Pick<IntlShape, 'formatMessage'>,
  Map<string, string>
>();

function formatPastLabel(
  intl: Pick<IntlShape, 'formatMessage'>,
  message: (typeof timeMessages)[keyof typeof timeMessages],
  value?: number,
) {
  let labels = pastLabels.get(intl);
  if (!labels) {
    labels = new Map();
    pastLabels.set(intl, labels);
  }
  const key = value === undefined ? message.id : `${message.id}:${value}`;
  const cached = labels.get(key);
  if (cached !== undefined) return cached;

  const label = intl.formatMessage(
    message,
    value === undefined ? undefined : { number: value },
  );
  labels.set(key, label);
  return label;
}

const absoluteDateLimit = 512;
const absoluteDates = new WeakMap<
  Pick<IntlShape, 'formatDate'>,
  Map<number, { showYear: boolean; label: string }>
>();

export function nextTimestampUpdate(timestamp: number, now = Date.now()) {
  if (!Number.isFinite(timestamp)) return;

  if (now - timestamp >= ABSOLUTE_PAST_AGE) {
    // An absolute date already showing the year has no scheduled label change.
    if (!isSameYear(timestamp, now)) return;

    // Dates from this year gain a year label at the next local New Year.
    const newYear = new Date(now);
    newYear.setFullYear(newYear.getFullYear() + 1, 0, 1);
    newYear.setHours(0, 0, 0, 0);
    return Math.min(newYear.getTime() - now, MAX_TIMEOUT);
  }

  const { unit, delta } = relativeTimeParts(timestamp, now);
  const unitDelay = unitToTime(unit);
  const remainder = Math.abs(delta % unitDelay);
  return Math.min(
    Math.max(delta < 0 ? unitDelay - remainder : remainder, 10 * SECOND),
    MAX_TIMEOUT,
  );
}

export function formatTime({
  timestamp,
  intl,
  now = Date.now(),
  noTime = false,
  short = false,
}: {
  timestamp: number;
  intl: Pick<IntlShape, 'formatDate' | 'formatMessage'>;
  now?: number;
  noTime?: boolean;
  short?: boolean;
}) {
  const { value, unit } = relativeTimeParts(timestamp, now);

  // If we're only showing days, show "today" for the current day.
  if (noTime && isSameUTCDay(timestamp, now)) {
    return formatPastLabel(intl, timeMessages.today);
  }

  if (value > 0) {
    return formatFuture({ value, unit, intl });
  }

  if (now - timestamp >= ABSOLUTE_PAST_AGE) {
    return formatAbsoluteTime({ timestamp, intl, now });
  }

  return formatRelativePastTime({ value, unit, intl, short });
}

export function formatAbsoluteTime({
  timestamp,
  intl,
  now = Date.now(),
}: {
  timestamp: number;
  intl: Pick<IntlShape, 'formatDate'>;
  now?: number;
}) {
  const showYear = !isSameYear(timestamp, now);
  let dates = absoluteDates.get(intl);
  if (!dates) {
    dates = new Map();
    absoluteDates.set(intl, dates);
  }
  const cached = dates.get(timestamp);
  if (cached?.showYear === showYear) return cached.label;

  const label = intl.formatDate(timestamp, {
    month: 'short',
    day: 'numeric',
    year: showYear ? 'numeric' : undefined,
  });
  if (!cached && dates.size === absoluteDateLimit) {
    const oldest = dates.keys().next();
    if (!oldest.done) dates.delete(oldest.value);
  }
  dates.set(timestamp, { showYear, label });
  return label;
}

export function formatFuture({
  unit,
  value,
  intl,
}: {
  value: number;
  unit: TimeUnit;
  intl: Pick<IntlShape, 'formatMessage'>;
}) {
  if (unit === 'day') {
    return intl.formatMessage(timeMessages.days_remaining, { number: value });
  }

  if (unit === 'hour') {
    return intl.formatMessage(timeMessages.hours_remaining, {
      number: value,
    });
  }

  if (unit === 'minute') {
    return intl.formatMessage(timeMessages.minutes_remaining, {
      number: value,
    });
  }

  if (value > NOW_SECONDS) {
    return intl.formatMessage(timeMessages.seconds_remaining, {
      number: value,
    });
  }

  return intl.formatMessage(timeMessages.moments_remaining);
}

export function formatRelativePastTime({
  value,
  unit,
  intl,
  short = false,
}: {
  value: number;
  unit: TimeUnit;
  intl: Pick<IntlShape, 'formatMessage'>;
  short?: boolean;
}) {
  const absValue = Math.abs(value);
  if (unit === 'day') {
    return formatPastLabel(
      intl,
      short ? timeMessages.days : timeMessages.days_full,
      absValue,
    );
  }

  if (unit === 'hour') {
    return formatPastLabel(
      intl,
      short ? timeMessages.hours : timeMessages.hours_full,
      absValue,
    );
  }

  if (unit === 'minute') {
    return formatPastLabel(
      intl,
      short ? timeMessages.minutes : timeMessages.minutes_full,
      absValue,
    );
  }

  if (absValue >= NOW_SECONDS) {
    return formatPastLabel(
      intl,
      short ? timeMessages.seconds : timeMessages.seconds_full,
      absValue,
    );
  }

  return formatPastLabel(
    intl,
    short ? timeMessages.just_now : timeMessages.just_now_full,
  );
}
