import { useSafeAreaInsets } from 'react-native-safe-area-context';

// The space under the last button of a pop-up that sits at the bottom of the
// screen. On Android the pop-up runs on underneath the phone's own bar, and a
// bar with three buttons is taller than the usual space, so it covered half of
// that button.
export function useSheetBottom(): number {
  const { bottom } = useSafeAreaInsets();

  return Math.max(32, bottom + 12);
}
