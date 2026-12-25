import type { NotificationResponse } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { askForNotifications, forgetPhone, getConversationId, Notifications, savePhone } from './phoneNotifications';
import { supabase } from './supabase';
import { refreshUnreadCount } from './useUnreadCount';

/**
 * Keeps this phone saved for whoever is signed in, and asks them about
 * notifications the first time. For the tabs, which are only for staff.
 */
export function useSavedPhone() {
  useEffect(() => {
    const save = async () => {
      const { data: { session }, error } = await supabase.auth.getSession();

      if (session) {
        await askForNotifications(session.user.id);
        await savePhone(session.user.id);
      } else if (!error) {
        // Signing out does this too. This is for when it couldn't then, or
        // when the sign-in ended by itself.
        await forgetPhone();
      }
    };

    void save();

    // They may have just turned notifications on in the phone's settings.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void save();
    });

    return () => subscription.remove();
  }, []);
}

/**
 * Opens the conversation when a notification is tapped, also when that's what
 * started the app. For the root layout; `isReady` is once it shows its pages.
 */
export function useNotificationTaps(isReady: boolean) {
  useEffect(() => {
    if (!Notifications || !isReady) return;

    const open = ({ notification }: NotificationResponse) => {
      const conversationId = getConversationId(notification);

      // Otherwise it would open again the next time the app starts.
      Notifications?.clearLastNotificationResponse();

      if (conversationId) {
        // `tap` is new each time, so the same conversation can be opened again.
        router.navigate({ pathname: '/book', params: { conversationId, tap: String(Date.now()) } });
      }
    };

    // The tap that started the app came before anything was listening.
    const firstTap = Notifications.getLastNotificationResponse();
    if (firstTap) open(firstTap);

    const taps = Notifications.addNotificationResponseReceivedListener(open);
    // Also changes the number on Messages when the live link is down.
    const arrivals = Notifications.addNotificationReceivedListener(refreshUnreadCount);

    return () => {
      taps.remove();
      arrivals.remove();
    };
  }, [isReady]);
}
