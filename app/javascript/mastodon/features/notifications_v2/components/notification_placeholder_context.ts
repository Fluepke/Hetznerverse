import { createContext, useCallback, useContext, useState } from 'react';

export const NotificationPlaceholderContext = createContext(false);

export function useNotificationPlaceholder() {
  const isPlaceholder = useContext(NotificationPlaceholderContext);
  const [hasInteracted, setHasInteracted] = useState(false);
  const retainInteractiveContent = useCallback(() => {
    setHasInteracted(true);
  }, []);

  return {
    compact: isPlaceholder && !hasInteracted,
    retainInteractiveContent,
  };
}
