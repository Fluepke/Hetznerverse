import type { AccountStatusShape } from '@/mastodon/models/status';

import { LegacyDropdownMenuItems } from '../menu';

import { useStatusMenuActions } from './hooks';
import type { StatusContextType } from './types';

interface StatusMenuItemsProps {
  status: Omit<AccountStatusShape, 'reblog'>;
  reblogStatus?: AccountStatusShape | null;
  contextType?: StatusContextType;
  withDismiss?: boolean;
}

export const StatusMenuItems: React.FC<StatusMenuItemsProps> = ({
  status,
  reblogStatus = null,
  contextType,
  withDismiss,
}) => {
  const items = useStatusMenuActions({
    status,
    reblogStatus,
    contextType,
    withDismiss,
  });

  return <LegacyDropdownMenuItems items={items} />;
};
