import { useAccountStatus } from '@/mastodon/hooks/useStatus';

import { LegacyDropdownMenuItems } from '../menu';

import { useStatusMenuActions } from './hooks';
import type { StatusContextType } from './types';

interface StatusMenuItemsProps {
  statusId: string;
  reblogId?: string;
  contextType?: StatusContextType;
  withDismiss?: boolean;
}

export const StatusMenuItems: React.FC<StatusMenuItemsProps> = ({
  statusId,
  reblogId,
  contextType,
  withDismiss,
}) => {
  const reblogStatus = useAccountStatus(reblogId);
  const items = useStatusMenuActions({
    statusId,
    reblogStatus,
    contextType,
    withDismiss,
  });

  return <LegacyDropdownMenuItems items={items} />;
};
