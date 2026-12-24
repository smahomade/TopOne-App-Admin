import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * Tells whether a pop-up is still on the screen, so the one underneath can wait
 * for it to go.
 *
 * An iPhone that has to close two stacked pop-ups in the same moment only closes
 * the top one. The other stays behind, empty and invisible, and blocks every tap
 * until the app is closed (https://github.com/facebook/react-native/pull/55005).
 *
 * Give `onDismiss` to the pop-up on top, and keep the one underneath visible
 * while `isShowing` is true.
 */
export function useStillShowing(isOpen: boolean) {
  const [isOnScreen, setIsOnScreen] = useState(false);

  // Only an iPhone says when a pop-up has gone. Android closes both at once.
  useEffect(() => {
    if (isOpen && Platform.OS === 'ios') setIsOnScreen(true);
  }, [isOpen]);

  const onDismiss = useCallback(() => setIsOnScreen(false), []);

  return { isShowing: isOpen || isOnScreen, onDismiss };
}
