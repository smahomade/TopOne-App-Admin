import { useEffect, useRef, useState } from 'react';

import { loadConversations, type Conversation } from './conversations';
import { getStaffCode } from './staff';
import { supabase } from './supabase';
import { useOnScreen } from './useOnScreen';

/** The customers still waiting for the salon, for Home. Kept up to date while it's on screen. */
export function useWaitingConversations() {
  const [waiting, setWaiting] = useState<Conversation[]>([]);
  const [failed, setFailed] = useState(false);
  const [staffId, setStaffId] = useState<string | null>(null);
  const onScreen = useOnScreen();
  const onScreenRef = useRef(onScreen);
  // Counts the loads, so a slow older answer can't replace a newer one.
  const loadRef = useRef(0);
  const shownLoadRef = useRef(0);

  const reload = async () => {
    const load = ++loadRef.current;
    const show = (conversations: Conversation[] | null) => {
      if (load < shownLoadRef.current) return;
      shownLoadRef.current = load;
      setFailed(!conversations);
      if (conversations) setWaiting(conversations.filter((c) => c.needs_reply));
    };

    try {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (error) throw error;
      const id = session?.user.id ?? null;
      const isStaff = id !== null && (id === staffId || (await getStaffCode(id)) !== null);
      setStaffId(isStaff ? id : null);
      show(isStaff ? await loadConversations() : []);
    } catch {
      show(null);
    }
  };
  const reloadRef = useRef(reload);

  useEffect(() => {
    onScreenRef.current = onScreen;
    reloadRef.current = reload;
  });

  useEffect(() => {
    if (onScreen) void reloadRef.current();
  }, [onScreen]);

  useEffect(() => {
    if (!staffId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Several changes often come at once, such as a whole conversation being
    // marked as read.
    const reloadSoon = () => {
      timer ??= setTimeout(() => {
        timer = null;
        if (onScreenRef.current) void reloadRef.current();
      }, 300);
    };

    const channel = supabase
      // A name of its own each time: using one again while the old channel is
      // still being removed stops the updates.
      .channel(`waiting-${staffId}-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, reloadSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_metadata' }, reloadSoon)
      // Also called when the link is back after dropping out.
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') reloadSoon();
      });

    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [staffId]);

  return { failed, reload, waiting };
}
