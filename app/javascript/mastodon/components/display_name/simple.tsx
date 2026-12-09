import type { ComponentPropsWithoutRef, FC } from 'react';

import type { DisplayNameProps } from './index';
import { DisplayNameText } from './text';

export const DisplayNameSimple: FC<
  Omit<DisplayNameProps, 'variant'> & ComponentPropsWithoutRef<'span'>
> = ({ account, localDomain: _, ...props }) => {
  if (!account) {
    return null;
  }

  return (
    <bdi>
      <DisplayNameText {...props} as='span' account={account} />
    </bdi>
  );
};
