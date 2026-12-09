import { useAccountStatus } from '@/mastodon/hooks/useStatus';
import type { AccountStatusShape } from '@/mastodon/models/status';

import { LegacyDropdownMenuItems } from '../menu';

import { useStatusMenuActions } from './hooks';
import type { StatusContextType } from './types';

interface StatusMenuItemsProps {
  status: Omit<AccountStatusShape, 'reblog'>;
  reblogId?: string;
  contextType?: StatusContextType;
  withDismiss?: boolean;
}

export const StatusMenuItems: React.FC<StatusMenuItemsProps> = ({
  status,
  reblogId,
  contextType,
  withDismiss,
}) => {
  const reblogStatus = useAccountStatus(reblogId);
  const items = useStatusMenuActions({
    status,
    reblogStatus,
    contextType,
    withDismiss,
  });

  return <LegacyDropdownMenuItems items={items} />;
};
