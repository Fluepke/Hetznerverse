import type { ApiStatusJSON } from '@/mastodon/api_types/statuses';
import type { StatusShape } from '@/mastodon/models/status';

const domParser = new DOMParser();
const parsedText = new Map<string, string>();
const cacheLimit = 512;

export function statusSearchHtml(
  status: Pick<ApiStatusJSON, 'content' | 'poll' | 'media_attachments'>,
  spoilerText: string,
) {
  return [
    spoilerText,
    status.content,
    ...(status.poll?.options.map(({ title }) => title) ?? []),
    ...status.media_attachments.map(({ description }) => description),
  ].join('\n\n');
}

export function getStatusSearchText({
  search_index_html: html,
  search_index: text,
}: Pick<StatusShape, 'search_index' | 'search_index_html'>) {
  if (html === undefined) return text;

  const cached = parsedText.get(html);
  if (cached !== undefined) return cached;

  const source = html.replace(/<br\s*\/?>/g, '\n').replace(/<\/p><p>/g, '\n\n');
  const result = domParser.parseFromString(source, 'text/html').documentElement.textContent;
  if (parsedText.size === cacheLimit) {
    const oldest = parsedText.keys().next();
    if (!oldest.done) parsedText.delete(oldest.value);
  }
  parsedText.set(html, result);
  return result;
}
