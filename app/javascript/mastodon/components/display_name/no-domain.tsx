import type { ComponentPropsWithoutRef, FC } from 'react';

import classNames from 'classnames';

import { AnimateEmojiProvider } from '../emoji/context';
import { Skeleton } from '../skeleton';

import type { DisplayNameProps } from './index';
import { DisplayNameText, isPlainDisplayName } from './text';

export const DisplayNameWithoutDomain: FC<
  Omit<DisplayNameProps, 'variant'> & ComponentPropsWithoutRef<'span'>
> = ({ account, className, children, localDomain: _, ...props }) => {
  return (
    <AnimateEmojiProvider
      {...props}
      as='span'
      enabled={
        children != null ||
        (account != null && !isPlainDisplayName(account.display_name_html))
      }
      className={classNames('display-name', className)}
    >
      <bdi>
        {account ? (
          <DisplayNameText
            account={account}
            className='display-name__html'
            as='strong'
          />
        ) : (
          <strong className='display-name__html'>
            <Skeleton width='10ch' />
          </strong>
        )}
      </bdi>
      {children}
    </AnimateEmojiProvider>
  );
};
