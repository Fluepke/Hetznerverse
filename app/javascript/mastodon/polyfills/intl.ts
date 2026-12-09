import { shouldPolyfill as shoudPolyfillDurationFormat } from '@formatjs/intl-durationformat/should-polyfill.js';
// import { shouldPolyfill as shouldPolyfillCanonicalLocales } from '@formatjs/intl-getcanonicallocales/should-polyfill';
// import { shouldPolyfill as shouldPolyfillLocale } from '@formatjs/intl-locale/should-polyfill';
// import { shouldPolyfill as shouldPolyfillNumberFormat } from '@formatjs/intl-numberformat/should-polyfill';
// import { shouldPolyfill as shouldPolyfillIntlDateTimeFormat } from '@formatjs/intl-datetimeformat/should-polyfill';
// import { shouldPolyfill as shouldPolyfillIntlRelativeTimeFormat } from '@formatjs/intl-relativetimeformat/should-polyfill';

// async function loadGetCanonicalLocalesPolyfill() {
//   // This platform already supports Intl.getCanonicalLocales
//   if (shouldPolyfillCanonicalLocales()) {
//     await import('@formatjs/intl-getcanonicallocales/polyfill');
//   }
// }

// async function loadLocalePolyfill() {
//   // This platform already supports Intl.Locale
//   if (shouldPolyfillLocale()) {
//     await import('@formatjs/intl-locale/polyfill');
//   }
// }

// async function loadIntlNumberFormatPolyfill(locale: string) {
//   const unsupportedLocale = shouldPolyfillNumberFormat(locale);
//   // This locale is supported
//   if (!unsupportedLocale) {
//     return;
//   }
//   // Load the polyfill 1st BEFORE loading data
//   await import('@formatjs/intl-numberformat/polyfill-force');
//   await import(`@formatjs/intl-numberformat/locale-data/${unsupportedLocale}`);
// }

// async function loadIntlDateTimeFormatPolyfill(locale: string) {
//   const unsupportedLocale = shouldPolyfillIntlDateTimeFormat(locale);
//   // This locale is supported
//   if (!unsupportedLocale) {
//     return;
//   }
//   // Load the polyfill 1st BEFORE loading data
//   await import('@formatjs/intl-datetimeformat/polyfill-force');

//   // Parallelize CLDR data loading
//   const dataPolyfills = [
//     import('@formatjs/intl-datetimeformat/add-all-tz'),
//     import(`@formatjs/intl-datetimeformat/locale-data/${unsupportedLocale}`),
//   ];
//   await Promise.all(dataPolyfills);
// }

const pluralRulesLocaleData = import.meta.glob(
  '../../../../node_modules/@formatjs/intl-pluralrules/locale-data/*.js',
  { query: '?with-plural-rules-polyfill' },
);

function supportsNativePluralRules(locale: string) {
  try {
    // Keep the FormatJS feature checks without downloading its locale matcher.
    // The string form intentionally preserves the source's trailing zero.
    const decimalOne = '1.0' as unknown as number;
    const keep = new Intl.PluralRules('en');
    const strip = new Intl.PluralRules('en', {
      trailingZeroDisplay: 'stripToMinimum',
    } as Intl.PluralRulesOptions);
    return (
      keep.select(decimalOne) === 'other' &&
      keep.select(1) === 'one' &&
      strip.select(decimalOne) === 'one' &&
      new Intl.PluralRules('en', { minimumFractionDigits: 2 }).select(1) !==
        'one' &&
      Intl.PluralRules.supportedLocalesOf(locale).length === 1
    );
  } catch {
    return false;
  }
}

function pluralRulesDataFor(locale: string) {
  return pluralRulesLocaleData[
    `../../../../node_modules/@formatjs/intl-pluralrules/locale-data/${locale}.js`
  ];
}

async function loadIntlPluralRulesPolyfills(locale: string) {
  if (supportsNativePluralRules(locale)) return;

  let loadLocaleData = pluralRulesDataFor(locale);
  if (!loadLocaleData) {
    const { shouldPolyfill } =
      await import('@formatjs/intl-pluralrules/should-polyfill.js');
    const fallbackLocale = shouldPolyfill(locale);
    if (!fallbackLocale) return;
    loadLocaleData = pluralRulesDataFor(fallbackLocale);
  }

  if (!loadLocaleData) throw new Error('Plural rules locale data missing');

  await loadLocaleData();
}

async function loadIntlDurationFormatPolyfills() {
  const unsupportedLocale = shoudPolyfillDurationFormat();
  // This locale is supported
  if (!unsupportedLocale) {
    return;
  }
  // Load the polyfill 1st BEFORE loading data
  await import('@formatjs/intl-durationformat/polyfill-force.js');
}

// async function loadIntlRelativeTimeFormatPolyfill(locale: string) {
//   const unsupportedLocale = shouldPolyfillIntlRelativeTimeFormat(locale);
//   // This locale is supported
//   if (!unsupportedLocale) {
//     return;
//   }
//   // Load the polyfill 1st BEFORE loading data
//   await import(
//     '@formatjs/intl-relativetimeformat/polyfill-force'
//   );
//   await import(
//     `@formatjs/intl-relativetimeformat/locale-data/${unsupportedLocale}`
//   );
// }

export async function loadIntlPolyfills() {
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- we want to match empty strings
  const locale = document.querySelector('html')?.lang || 'en';

  // order is important here

  // Supported in IE11 and most other browsers, not useful
  // await loadGetCanonicalLocalesPolyfill()

  // Supported in IE11 and most other browsers, not useful
  // await loadLocalePolyfill()

  // Supported in IE11 and most other browsers, not useful
  // await loadIntlNumberFormatPolyfill(locale)

  // Supported in IE11 and most other browsers, not useful
  // await loadIntlDateTimeFormatPolyfill(locale)

  // Supported from Safari 16.4+
  await loadIntlDurationFormatPolyfills();

  // Supported from Safari 13+, may still be useful
  await loadIntlPluralRulesPolyfills(locale);

  // This is not used yet in the codebase yet
  // Supported from Safari 14+
  // await loadIntlRelativeTimeFormatPolyfill(locale);
}
