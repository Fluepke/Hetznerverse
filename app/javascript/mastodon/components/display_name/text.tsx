import type { ComponentPropsWithoutRef, FC } from 'react';

import { parseHtmlFragment } from '@/mastodon/utils/html';

import { EmojiHTML } from '../emoji/html';

import type { DisplayNameProps } from './index';

const hasMarkupOrEmoji = /[&:<]|[^\x20-\x7e]/;
export const isPlainDisplayName = (html: string) =>
  !hasMarkupOrEmoji.test(html);
const displayNameFragments = new Map<string, DocumentFragment>();
const displayNameFragmentLimit = 128;
const displayNameFragmentMaxLength = 512;

function getDisplayNameFragment(html: string) {
  if (html.length > displayNameFragmentMaxLength)
    return parseHtmlFragment(html);

  const cached = displayNameFragments.get(html);
  if (cached) return cached;

  const fragment = parseHtmlFragment(html);
  if (displayNameFragments.size === displayNameFragmentLimit) {
    const oldest = displayNameFragments.keys().next();
    if (!oldest.done) displayNameFragments.delete(oldest.value);
  }
  displayNameFragments.set(html, fragment);
  return fragment;
}

export const DisplayNameText: FC<
  ComponentPropsWithoutRef<'span'> & {
    account: NonNullable<DisplayNameProps['account']>;
    as: 'span' | 'strong';
  }
> = ({ account, as: Wrapper, children, ...props }) => {
  const html = account.display_name_html;

  // Printable ASCII without markup, entities, or shortcodes is safe to render as text.
  if (children == null && isPlainDisplayName(html)) {
    return <Wrapper {...props}>{html}</Wrapper>;
  }

  return (
    <EmojiHTML
      {...props}
      as={Wrapper}
      htmlString={html}
      htmlFragment={getDisplayNameFragment(html)}
      extraEmojis={account.emojis}
    >
      {children}
    </EmojiHTML>
  );
};
