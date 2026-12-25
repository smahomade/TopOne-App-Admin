import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { showUnreadOnIcon } from './phoneNotifications';
import { supabase } from './supabase';

const listeners = new Set<() => void>();

/** After marking messages as read, so the number changes even while the live link is down. */
export function refreshUnreadCount() {
  listeners.forEach((listener) => listener());
}

/**
 * How many messages from customers nobody at the salon has opened yet, for the
 * Messages tab and the app's icon. Kept up to date while the app is open.
 */
export function useUnreadCount(): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Counts the loads, so a slow older answer can't replace a newer one.
    let latest = 0;

    const load = async () => {
      const turn = ++latest;
      const { count: unread, error } = await supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('sender_is_admin', false)
        .eq('is_read', false)
        .not('conversation_id', 'is', null);

      // Without a connection, the last number stays.
      if (error || turn !== latest) return;
      setCount(unread ?? 0);
      void showUnreadOnIcon(unread ?? 0);
    };
    // Several changes often come at once, such as a whole conversation being
    // marked as read.
    const loadSoon = () => {
      timer ??= setTimeout(() => {
        timer = null;
        void load();
      }, 300);
    };

    const channel = supabase
      // A name of its own each time: using one again while the old channel is
      // still being removed stops the updates.
      .channel(`unread-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, loadSoon)
      // Also called when the link is back after dropping out.
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') loadSoon();
      });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadSoon();
    });

    listeners.add(loadSoon);
    loadSoon();

    return () => {
      listeners.delete(loadSoon);
      if (timer) clearTimeout(timer);
      latest += 1;
      appState.remove();
      void supabase.removeChannel(channel);
    };
  }, []);

  return count;
}
