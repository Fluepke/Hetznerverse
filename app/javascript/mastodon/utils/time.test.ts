import { createIntl } from 'react-intl';

import {
  DAY,
  HOUR,
  MAX_TIMEOUT,
  MINUTE,
  SECOND,
  relativeTimeParts,
  formatTime,
  nextTimestampUpdate,
} from './time';

describe('relativeTimeParts', () => {
  const now = Date.now();

  test.concurrent.each([
    // Now
    [0, { value: 0, unit: 'second' }],

    // Past
    [-30 * SECOND, { value: -30, unit: 'second' }],
    [-60 * SECOND, { value: -1, unit: 'minute' }],
    [-90 * SECOND, { value: -1, unit: 'minute' }],
    [-30 * MINUTE, { value: -30, unit: 'minute' }],
    [-60 * MINUTE, { value: -1, unit: 'hour' }],
    [-90 * MINUTE, { value: -1, unit: 'hour' }],
    [-5 * HOUR, { value: -5, unit: 'hour' }],
    [-24 * HOUR, { value: -1, unit: 'day' }],
    [-36 * HOUR, { value: -1, unit: 'day' }],
    [-47 * HOUR, { value: -1, unit: 'day' }],
    [-3 * DAY, { value: -3, unit: 'day' }],

    // Future
    [SECOND, { value: 1, unit: 'second' }],
    [59 * SECOND, { value: 59, unit: 'second' }],
    [MINUTE, { value: 1, unit: 'minute' }],
    [MINUTE + SECOND, { value: 1, unit: 'minute' }],
    [59 * MINUTE, { value: 59, unit: 'minute' }],
    [HOUR, { value: 1, unit: 'hour' }],
    [HOUR + MINUTE, { value: 1, unit: 'hour' }],
    [23 * HOUR, { value: 23, unit: 'hour' }],
    [DAY, { value: 1, unit: 'day' }],
    [DAY + HOUR, { value: 1, unit: 'day' }],
    [2 * DAY, { value: 2, unit: 'day' }],
  ])('should return correct value and unit for %d ms', (input, expected) => {
    expect(relativeTimeParts(now + input, now)).toMatchObject(expected);
  });
});

describe('nextTimestampUpdate', () => {
  const now = new Date(2026, 11, 31, 23, 55).getTime();

  test('keeps refreshing relative past dates and future countdowns', () => {
    expect(nextTimestampUpdate(now - 30 * SECOND, now)).toBe(10 * SECOND);
    expect(nextTimestampUpdate(now + 90 * MINUTE, now)).toBe(30 * MINUTE);
    expect(nextTimestampUpdate(now - 8 * DAY + MINUTE, now)).toBe(MINUTE);
  });

  test('refreshes an older date at local New Year and then stops', () => {
    const timestamp = new Date(2026, 7, 1).getTime();
    expect(nextTimestampUpdate(timestamp, now)).toBe(5 * MINUTE);
    expect(nextTimestampUpdate(timestamp, now + 5 * MINUTE)).toBeUndefined();
  });

  test('caps a distant New Year timeout and skips invalid dates', () => {
    const summer = new Date(2026, 6, 1).getTime();
    expect(nextTimestampUpdate(summer - 20 * DAY, summer)).toBe(MAX_TIMEOUT);
    expect(nextTimestampUpdate(Number.NaN, now)).toBeUndefined();
  });
});

describe('formatTime with day-only timestamps', () => {
  const intl = createIntl({ locale: 'en' });

  const now = Date.parse('2026-08-20T22:56:00Z');

  test.concurrent.each([
    ['2026-08-20', 'today'],
    ['2026-08-19', '1 day ago'],
    ['2026-08-17', '3 days ago'],
  ])('should format the day-only value %s as "%s"', (date, expected) => {
    expect(
      formatTime({ timestamp: Date.parse(date), intl, now, noTime: true }),
    ).toBe(expected);
  });
});

describe('formatTime label reuse', () => {
  test('shares localized age labels without merging different ages or formats', () => {
    const intl = createIntl({ locale: 'en' });
    const formatMessage = vi.spyOn(intl, 'formatMessage');
    const now = new Date(2026, 8, 1, 12).getTime();
    const timestamp = now - 2 * HOUR;

    expect(formatTime({ timestamp, now, intl, short: true })).toBe('2h');
    expect(
      formatTime({ timestamp: timestamp - MINUTE, now, intl, short: true }),
    ).toBe('2h');
    expect(formatMessage).toHaveBeenCalledTimes(1);
    expect(formatTime({ timestamp, now, intl })).toBe('2 hours ago');
    expect(formatTime({ timestamp, now: now + HOUR, intl })).toBe(
      '3 hours ago',
    );

    const german = createIntl({
      locale: 'de',
      messages: { 'relative_time.hours': '{number} Std.' },
    });
    expect(formatTime({ timestamp, now, intl: german, short: true })).toBe(
      '2 Std.',
    );
  });

  test('reuses the absolute date but updates its label at New Year', () => {
    const intl = createIntl({ locale: 'en' });
    const formatDate = vi.spyOn(intl, 'formatDate');
    const timestamp = new Date(2026, 7, 1, 12).getTime();
    const now = new Date(2026, 11, 31, 23).getTime();

    expect(formatTime({ timestamp, now, intl })).toBe('Aug 1');
    expect(formatTime({ timestamp, now: now + MINUTE, intl })).toBe('Aug 1');
    expect(formatDate).toHaveBeenCalledTimes(1);
    expect(formatTime({ timestamp, now: now + HOUR, intl })).toBe(
      'Aug 1, 2026',
    );
    expect(formatDate).toHaveBeenCalledTimes(2);
  });
});
