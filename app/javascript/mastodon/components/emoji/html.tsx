import { useMemo } from 'react';

import type { CustomEmojiMapArg } from '@/mastodon/features/emoji/types';
import type {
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
    let hasEmoji = !skipEmptyEmojiContexts;
    const contents = htmlStringToComponents(
      htmlString,
      {
        onText: skipEmptyEmojiContexts
          ? (text) => {
              const parts = textToEmojis(text);
              hasEmoji ||= parts.some((part) => typeof part !== 'string');
              return parts;
            }
          : textToEmojis,
        onElement,
        onAttribute,
        extraArgs,
      },
      htmlFragment,
    );
    return { contents, needsEmojiContexts: hasEmoji };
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
