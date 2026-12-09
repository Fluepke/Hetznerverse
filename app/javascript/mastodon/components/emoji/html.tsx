import { useMemo } from 'react';

import { weakMapMemoize } from '@reduxjs/toolkit';

import type { CustomEmojiMapArg } from '@/mastodon/features/emoji/types';
import type {
  HTMLToStringOptions,
  OnAttributeHandler,
  OnElementHandler,
} from '@/mastodon/utils/html';
import { htmlStringToComponents } from '@/mastodon/utils/html';
import type { PolymorphicProps } from '@/types/polymorphic';

import { AnimateEmojiProvider, CustomEmojiProvider } from './context';
import { textToEmojis } from './index';

export interface EmojiHTMLProps<
  Arg extends Record<string, unknown> = Record<string, unknown>,
> {
  htmlString: string;
  htmlFragment?: DocumentFragment;
  extraEmojis?: CustomEmojiMapArg;
  className?: string;
  onElement?: OnElementHandler<Arg>;
  onAttribute?: OnAttributeHandler<Arg>;
  extraArgs?: Arg;
  skipEmptyEmojiContexts?: boolean;
}

function renderEmojiHTML<Arg extends Record<string, unknown>>(
  html: string,
  fragment: DocumentFragment | undefined,
  skipEmptyEmojiContexts: boolean,
  options?: HTMLToStringOptions<Arg>,
) {
  let hasEmoji = !skipEmptyEmojiContexts;
  const contents = htmlStringToComponents(
    html,
    {
      ...options,
      onText: skipEmptyEmojiContexts
        ? (text) => {
            const parts = textToEmojis(text);
            hasEmoji ||= parts.some((part) => typeof part !== 'string');
            return parts;
          }
        : textToEmojis,
    },
    fragment,
  );
  return { contents, needsEmojiContexts: hasEmoji };
}

// Cached fragments supplied by callers are read-only. Handler-free React
// elements can be reused after a post or display name remounts.
const renderCachedFragment = weakMapMemoize(
  (fragment: DocumentFragment, skipEmptyEmojiContexts: boolean) =>
    renderEmojiHTML('', fragment, skipEmptyEmojiContexts),
);

export const EmojiHTML = <
  As extends React.ElementType = 'div',
  Arg extends Record<string, unknown> = Record<string, unknown>,
>({
  extraEmojis,
  htmlString,
  htmlFragment,
  onElement,
  onAttribute,
  extraArgs,
  skipEmptyEmojiContexts = false,
  children,
  ...props
}: PolymorphicProps<EmojiHTMLProps<Arg>, As>) => {
  const { contents, needsEmojiContexts } = useMemo(() => {
    if (htmlFragment && !onElement && !onAttribute) {
      return renderCachedFragment(htmlFragment, skipEmptyEmojiContexts);
    }

    return renderEmojiHTML(htmlString, htmlFragment, skipEmptyEmojiContexts, {
      onElement,
      onAttribute,
      extraArgs,
    });
  }, [
    extraArgs,
    htmlFragment,
    htmlString,
    onAttribute,
    onElement,
    skipEmptyEmojiContexts,
  ]);
  // Callers opt in only when their element handler cannot inject emojis.
  const enableEmoji = needsEmojiContexts || children != null;

  return (
    <CustomEmojiProvider emojis={enableEmoji ? extraEmojis : undefined}>
      <AnimateEmojiProvider {...props} enabled={enableEmoji}>
        {contents}

        {children}
      </AnimateEmojiProvider>
    </CustomEmojiProvider>
  );
};
