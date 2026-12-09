import { length } from 'stringz';

import { replaceMentions, replaceUrls } from './url_regex';

const requiresGraphemeScan = /[^\t\n\r -~]/;

export function countGraphemes(text: string) {
  return requiresGraphemeScan.test(text) ? length(text) : text.length;
}

// Mentions first, URLs second. uts58 will pull a partial URL out of
// some IDN hosts when the leading '@' tells it the start isn't a URL;
// matching mentions first means the legitimate '@user@host' span gets
// claimed before the URL extractor sees what's left.
export function countableText(inputText: string) {
  return replaceUrls(
    replaceMentions(inputText, (m: { username: string }) => `@${m.username}`),
    'xxxxxxxxxxxxxxxxxxxxxxx',
  );
}
