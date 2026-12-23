import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useFocusEffect, useIsFocused } from 'expo-router';
import {
  AppState,
  View,
  Text,
  FlatList,
  ScrollView,
  RefreshControl,
  TextInput,
  TouchableOpacity,
  Image,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Modal,
  Linking,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { images, icons } from '../../constants';
import { useLocation } from '../../context/LocationContext';
import SalonLogo from '../../components/SalonLogo';

// No bottom edge: the tab bar already leaves room for the phone's bottom bar,
// and leaving it twice cut the page off above the tabs.
const PAGE_EDGES: Edge[] = ['top', 'left', 'right'];


const generateUUID = (): string =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });



type Message = {
  id: string;
  user_id: string;
  conversation_id: string;
  sender_is_admin: boolean;
  content: string;
  created_at: string;
  is_read: boolean;
};

type Conversation = {
  conversation_id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  phone_number: string | null;
  last_message: string;
  last_message_at: string;
  started_at: string;
  unread_count: number;
  closed_at: string | null;
  location_id: string | null;
};

type UserConversation = {
  conversation_id: string;
  last_message: string;
  last_message_at: string;
  started_at: string;
  closed_at: string | null;
};

// The customer app starts booking requests with "[BOOKING_REQUEST]".
// Older ones may have no brackets.
const BOOKING_PREFIX_PATTERN = /^\[?BOOKING_REQUEST\]?\s*/;

const isBookingRequestText = (content: string) => BOOKING_PREFIX_PATTERN.test(content);
const stripBookingPrefix = (content: string) => content.replace(BOOKING_PREFIX_PATTERN, '');

// Inbox preview: a readable label instead of the raw tag.
const previewText = (content: string) =>
  isBookingRequestText(content) ? `Booking request: ${stripBookingPrefix(content)}` : content;

// The number to dial for a customer, or null when it doesn't look like a whole
// phone number. Some old accounts hold short test values such as "999", and
// tapping one of those must never open the dialer with an emergency number.
const dialableNumber = (phone: string | null) => {
  const compact = (phone ?? '').replace(/[\s()-]/g, '');
  return /^\+\d{8,15}$/.test(compact) || /^0\d{9,10}$/.test(compact) ? compact : null;
};

const callCustomer = (phone: string) => {
  Linking.openURL(`tel:${phone}`).catch(() =>
    Alert.alert("Couldn't start a call", `This device can't make phone calls. The number is ${phone}.`)
  );
};

const Book = () => {
  const { locations } = useLocation();

  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);

  // Customer: conversation list
  const [userConversations, setUserConversations] = useState<UserConversation[]>([]);
  // Customer: active thread
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [activeConvClosedAt, setActiveConvClosedAt] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const customerListRef = useRef<FlatList>(null);

  // Admin: conversation list
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(false);
  const [filterLocationId, setFilterLocationId] = useState<string | null>(null);
  // Admin: open thread
  const [selectedConv, setSelectedConv] = useState<Conversation | null>(null);
  const [convMessages, setConvMessages] = useState<Message[]>([]);
  // Newest first, for the upside-down list the open conversation uses.
  const newestFirst = useMemo(() => [...convMessages].reverse(), [convMessages]);
  const adminListRef = useRef<FlatList>(null);

  // Confirm dialog
  const [confirmDialog, setConfirmDialog] = useState<{ visible: boolean; title: string; body: string; onConfirm: () => void } | null>(null);
  const showConfirm = (title: string, body: string, onConfirm: () => void) =>
    setConfirmDialog({ visible: true, title, body, onConfirm });
  const hideConfirm = () => setConfirmDialog(null);

  // Read by the realtime handler, so the subscription doesn't have to be torn
  // down and re-created whenever a different conversation is opened.
  const selectedConvRef = useRef<Conversation | null>(null);
  const activeConvIdRef = useRef<string | null>(null);
  useEffect(() => { selectedConvRef.current = selectedConv; }, [selectedConv]);
  useEffect(() => { activeConvIdRef.current = activeConvId; }, [activeConvId]);

  // Whether staff can actually see this screen: it's the open tab and the app
  // is in the foreground. Read by the realtime handler too.
  const isFocused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const onScreen = isFocused && appActive;
  const onScreenRef = useRef(onScreen);
  useEffect(() => { onScreenRef.current = onScreen; }, [onScreen]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  // State updates are async, so a quick double tap could send twice.
  const sendingRef = useRef(false);

  useEffect(() => { initUser(); }, []);

  // Refresh admin conversation list every time the tab is focused
  useFocusEffect(
    useCallback(() => {
      if (isAdmin) fetchConversations({ silent: true });
    }, [isAdmin])
  );

  const initUser = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) { setLoading(false); return; }
      const uid = session.user.id;
      setUserId(uid);

      const { data: profile } = await supabase
        .from('profiles').select('admin_code').eq('id', uid).single();

      const admin = !!(profile?.admin_code);
      setIsAdmin(admin);

      if (admin) {
        await fetchConversations();
      } else {
        await fetchUserConversations(uid);
      }
    } catch (err) {
      console.error('initUser error:', err);
    } finally {
      setLoading(false);
    }
  };

  

  const fetchUserConversations = async (uid: string) => {
    const { data, error } = await supabase
      .from('messages')
      .select('conversation_id, content, created_at')
      .eq('user_id', uid)
      .not('conversation_id', 'is', null)
      .order('created_at', { ascending: false });
    if (error) { console.error('fetchUserConversations error:', error.message); return; }

    const map: Record<string, UserConversation> = {};
    for (const m of data ?? []) {
      if (!map[m.conversation_id]) {
        map[m.conversation_id] = {
          conversation_id: m.conversation_id,
          last_message: m.content,
          last_message_at: m.created_at,
          started_at: m.created_at,
          closed_at: null,
        };
      } else {
        // Descending order means later items are older track earliest
        map[m.conversation_id].started_at = m.created_at;
      }
    }
    // Join closed_at from conversation_metadata
    const convIds = Object.keys(map);
    if (convIds.length > 0) {
      const { data: metadata } = await supabase
        .from('conversation_metadata')
        .select('conversation_id, closed_at')
        .in('conversation_id', convIds);
      for (const m of metadata ?? []) {
        if (map[m.conversation_id]) map[m.conversation_id].closed_at = m.closed_at ?? null;
      }
    }

    setUserConversations(
      Object.values(map).sort(
        (a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
      )
    );
  };

  const openUserConversation = async (convId: string) => {
    setActiveConvId(convId);
    setMessages([]);
    // Set closed status from already-fetched list
    const found = userConversations.find(c => c.conversation_id === convId);
    setActiveConvClosedAt(found?.closed_at ?? null);
    const { data, error } = await supabase
      .from('messages').select('*')
      .eq('conversation_id', convId)
      .order('created_at', { ascending: true });
    if (!error) setMessages(data ?? []);
    else Alert.alert('Could not load messages', error.message);
  };

  const startNewConversation = () => {
    setActiveConvId(generateUUID());
    setMessages([]);
  };

  const sendMessage = async () => {
    if (sendingRef.current || !inputText.trim() || !userId || !activeConvId) return;
    sendingRef.current = true;
    const content = inputText.trim();
    setInputText('');
    setSending(true);
    const { error } = await supabase.from('messages').insert({
      user_id: userId,
      conversation_id: activeConvId,
      sender_is_admin: false,
      content,
      is_read: false,
    });
    if (error) {
      setInputText(content);
      Alert.alert('Send failed', error.message);
    }
    sendingRef.current = false;
    setSending(false);
  };

  // Supabase returns at most 1,000 rows per request.
  const PAGE_SIZE = 1000;

  // silent: refresh in the background without replacing the list with a spinner.
  const fetchConversations = async ({ silent = false }: { silent?: boolean } = {}) => {
    if (!silent) setLoadingConvs(true);
    try {
      // Old conversations are purged server-side by the nightly
      // purge-old-conversations pg_cron job, not here.
      const msgs: any[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data: page, error } = await supabase
          .from('messages')
          .select('user_id, conversation_id, content, created_at, is_read, sender_is_admin, location_id')
          .not('conversation_id', 'is', null)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        msgs.push(...(page ?? []));
        if (!page || page.length < PAGE_SIZE) break;
      }

      const userIds = [...new Set((msgs ?? []).map((m) => m.user_id))];
      const { data: profiles } = await supabase
        .from('profiles').select('id, first_name, last_name, phone_number').in('id', userIds);

      const profileMap: Record<string, { first_name: string; last_name: string; phone_number: string | null }> = {};
      for (const p of profiles ?? []) {
        profileMap[p.id] = {
          first_name: p.first_name ?? 'Customer',
          last_name: p.last_name ?? '',
          phone_number: p.phone_number?.trim() || null,
        };
      }

      const map: Record<string, Conversation> = {};
      for (const m of msgs ?? []) {
        const key = m.conversation_id;
        if (!map[key]) {
          map[key] = {
            conversation_id: key,
            user_id: m.user_id,
            first_name: profileMap[m.user_id]?.first_name ?? 'Customer',
            last_name: profileMap[m.user_id]?.last_name ?? '',
            phone_number: profileMap[m.user_id]?.phone_number ?? null,
            last_message: m.content,
            last_message_at: m.created_at,
            started_at: m.created_at,
            unread_count: 0,
            closed_at: null,
            location_id: m.location_id ?? null,
          };
        } else {
          map[key].started_at = m.created_at;
        }
        if (!m.sender_is_admin && !m.is_read) map[key].unread_count++;
      }
      const { data: metadata } = await supabase
        .from('conversation_metadata')
        .select('conversation_id, closed_at');
      const metaMap: Record<string, string | null> = {};
      for (const m of metadata ?? []) metaMap[m.conversation_id] = m.closed_at ?? null;
      for (const key of Object.keys(map)) {
        map[key].closed_at = metaMap[key] ?? null;
      }

      setConversations(
        Object.values(map).sort(
          (a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
        )
      );
    } catch (err: any) {
      if (!silent) Alert.alert('Error', err?.message || 'Could not load conversations.');
    } finally {
      if (!silent) setLoadingConvs(false);
    }
  };

  const openConversation = async (conv: Conversation) => {
    setSelectedConv(conv);
    setConvMessages([]);
    const { data, error } = await supabase
      .from('messages').select('*')
      .eq('conversation_id', conv.conversation_id)
      .order('created_at', { ascending: true });
    if (!error) setConvMessages(data ?? []);
    // Marked read by the effect below.
  };

  const markConversationRead = async (conversationId: string) => {
    await supabase.from('messages').update({ is_read: true })
      .eq('conversation_id', conversationId)
      .eq('sender_is_admin', false).eq('is_read', false);

    await fetchConversations({ silent: true });
  };

  // Customer messages that arrive while the app is in the background, or
  // while another tab is showing, haven't been seen, so they stay unread and
  // are emailed to the salon if nobody opens them
  // (scripts/message_notifications.sql in the customer app's repo). Once the
  // open conversation is back on screen, they have been seen.
  const openConvId = selectedConv?.conversation_id ?? null;
  useEffect(() => {
    if (isAdmin && onScreen && openConvId) void markConversationRead(openConvId);
  }, [isAdmin, onScreen, openConvId]);

  const sendAdminReply = async () => {
    if (sendingRef.current || !inputText.trim() || !selectedConv) return;
    sendingRef.current = true;
    const content = inputText.trim();
    setInputText('');
    setSending(true);
    const { error } = await supabase.from('messages').insert({
      user_id: selectedConv.user_id,
      conversation_id: selectedConv.conversation_id,
      sender_is_admin: true,
      content,
      is_read: false,
      location_id: selectedConv.location_id ?? null,
    });
    if (error) {
      setInputText(content);
      Alert.alert('Send failed', error.message);
    }
    sendingRef.current = false;
    setSending(false);
  };
  const closeConversation = () => {
    if (!selectedConv) return;
    showConfirm(
      'Close Conversation',
      'Are you sure you want to close this conversation? The customer will no longer be able to send messages.',
      async () => {
        const now = new Date().toISOString();
        const { error } = await supabase.from('conversation_metadata').upsert(
          { conversation_id: selectedConv.conversation_id, closed_at: now },
          { onConflict: 'conversation_id' }
        );
        if (error) {
          Alert.alert('Could not close conversation', error.message);
          return;
        }
        const updated = { ...selectedConv, closed_at: now };
        setSelectedConv(updated);
        setConversations(prev => prev.map(c =>
          c.conversation_id === selectedConv.conversation_id ? { ...c, closed_at: now } : c
        ));
      }
    );
  };

  const reopenConversation = async () => {
    if (!selectedConv) return;
    const { error } = await supabase.from('conversation_metadata').upsert(
      { conversation_id: selectedConv.conversation_id, closed_at: null },
      { onConflict: 'conversation_id' }
    );
    if (error) {
      Alert.alert('Could not reopen conversation', error.message);
      return;
    }
    const updated = { ...selectedConv, closed_at: null };
    setSelectedConv(updated);
    setConversations(prev => prev.map(c =>
      c.conversation_id === selectedConv.conversation_id ? { ...c, closed_at: null } : c
    ));
  };

  const getDeleteCountdown = (closedAt: string): string => {
    const deleteAt = new Date(closedAt).getTime() + 14 * 24 * 60 * 60 * 1000;
    const msLeft = deleteAt - Date.now();
    if (msLeft <= 0) return 'deleting soon';
    const days = Math.floor(msLeft / (24 * 60 * 60 * 1000));
    const hours = Math.floor((msLeft % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
    if (days > 0) return `deletes in ${days}d ${hours}h`;
    const mins = Math.floor((msLeft % (60 * 60 * 1000)) / 60000);
    return `deletes in ${hours}h ${mins}m`;
  };
  

  // One subscription per user and role. Re-subscribing under the same channel
  // name while the old one is still being removed hands back the dying channel
  // and live updates stop, so the open conversation is read from refs instead.
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`messages-realtime-${userId}-${isAdmin ? 'staff' : 'customer'}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const msg = payload.new as Message;
          const addOnce = (prev: Message[]) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev, msg];
          if (!isAdmin) {
            if (msg.user_id === userId && msg.conversation_id === activeConvIdRef.current) {
              setMessages(addOnce);
              setTimeout(() => customerListRef.current?.scrollToEnd({ animated: true }), 100);
            }
            if (msg.user_id === userId) fetchUserConversations(userId);
          } else {
            const open = selectedConvRef.current;
            const isOpen = !!open && msg.conversation_id === open.conversation_id;
            if (isOpen) {
              setConvMessages(addOnce);
              setTimeout(() => adminListRef.current?.scrollToOffset({ offset: 0, animated: true }), 100);
            }
            if (isOpen && onScreenRef.current && !msg.sender_is_admin && !msg.is_read) {
              // Staff are looking at it, so it shouldn't count as unread.
              void supabase.from('messages').update({ is_read: true }).eq('id', msg.id)
                .then(() => fetchConversations({ silent: true }));
            } else {
              fetchConversations({ silent: true });
            }
          }
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [userId, isAdmin]);


  const renderBubble = (msg: Message) => {
    const isMine = isAdmin ? msg.sender_is_admin : !msg.sender_is_admin;
    const isBookingRequest = isAdmin && !msg.sender_is_admin && isBookingRequestText(msg.content);

    // ── Admin sees booking requests as a highlight card ──────────────────────
    if (isBookingRequest) {
      // "John would like to book for\n<services>\n\nPreferred dates:\n<dates>\n\n(Please John wait ...)"
      // The last part is a note for the customer, so it's left off here.
      const parts = stripBookingPrefix(msg.content).split('\n\n').map((part) => part.trim());
      const mainLine = parts[0];
      const note = parts.find((part) => part.startsWith('Preferred dates'));

      return (
        <View key={msg.id} style={{ marginHorizontal: 12, marginVertical: 8 }}>
          {/* Card */}
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 16,
              borderWidth: 1.5,
              borderColor: '#1A1817',
              overflow: 'hidden',
            }}
          >
            {/* Coloured header bar */}
            <View style={{ backgroundColor: '#1A1817', paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Image source={icons.scissors} style={{ width: 16, height: 16 }} tintColor="#F4F1EC" resizeMode="contain" />
              <Text style={{ color: '#F4F1EC', fontSize: 12, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                New Booking Request
              </Text>
            </View>
            {/* Body */}
            <View style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
              <Text style={{ color: '#1A1817', fontSize: 16, fontWeight: '600', lineHeight: 24 }}>
                {mainLine}
              </Text>
              {!!note && (
                <Text style={{ color: '#6B635A', fontSize: 14, marginTop: 10, lineHeight: 20 }}>
                  {note}
                </Text>
              )}
            </View>
          </View>
          <Text style={{ color: '#8A8178', fontSize: 11, marginTop: 4, marginHorizontal: 4 }}>
            {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>
      );
    }

    // ── Regular bubble ────────────────────────────────────────────────────────
    return (
      <View
        key={msg.id}
        style={{ alignSelf: isMine ? 'flex-end' : 'flex-start', maxWidth: '78%', marginVertical: 3, marginHorizontal: 16 }}
      >
        <View
          style={{
            backgroundColor: isMine ? '#1A1817' : '#FFFFFF',
            borderRadius: 18,
            borderBottomRightRadius: isMine ? 4 : 18,
            borderBottomLeftRadius: isMine ? 18 : 4,
            paddingHorizontal: 14,
            paddingVertical: 10,
          }}
        >
          <Text style={{ color: isMine ? '#F4F1EC' : '#1A1817', fontSize: 15, lineHeight: 21 }}>
            {msg.content}
          </Text>
        </View>
        <Text style={{ color: '#8A8178', fontSize: 11, marginTop: 2, marginHorizontal: 4, alignSelf: isMine ? 'flex-end' : 'flex-start' }}>
          {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
      </View>
    );
  };

  

  const renderInputBar = (onSend: () => void) => (
    <View
      style={{
        flexDirection: 'row', alignItems: 'flex-end',
        paddingHorizontal: 12, paddingVertical: 10,
        borderTopWidth: 1, borderTopColor: '#E4DDD3',
        backgroundColor: '#F4F1EC', gap: 8,
      }}
    >
      <TextInput
        value={inputText}
        onChangeText={setInputText}
        placeholder="Type a message..."
        placeholderTextColor="#8A8178"
        multiline
        style={{
          flex: 1, backgroundColor: '#FFFFFF', color: '#1A1817', borderWidth: 1, borderColor: '#E4DDD3',
          borderRadius: 20, paddingHorizontal: 16,
          paddingTop: 10, paddingBottom: 10, fontSize: 15, maxHeight: 120,
        }}
        onSubmitEditing={onSend}
        blurOnSubmit={false}
      />
      <TouchableOpacity
        onPress={onSend}
        disabled={sending || !inputText.trim()}
        style={{
          width: 44, height: 44, borderRadius: 22,
          backgroundColor: inputText.trim() ? '#1A1817' : '#E4DDD3',
          alignItems: 'center', justifyContent: 'center',
        }}
        activeOpacity={0.8}
      >
        {sending ? (
          <ActivityIndicator size="small" color="#F4F1EC" />
        ) : (
          <Image
            source={icons.upload}
            style={{ width: 20, height: 20, transform: [{ rotate: '90deg' }] }}
            tintColor={inputText.trim() ? '#F4F1EC' : '#8A8178'}
            resizeMode="contain"
          />
        )}
      </TouchableOpacity>
    </View>
  );

  // Rendered by every screen below. It used to live only in the customer list
  // screen, so staff's Close button opened a dialog that never appeared.
  const confirmModal = confirmDialog && (
    <Modal transparent animationType="fade" visible={confirmDialog.visible} onRequestClose={hideConfirm}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 }}>
        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 20, padding: 28, width: '100%', borderWidth: 1, borderColor: '#EDE8E1' }}>
          {/* Icon */}
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: '#FBEAE8', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 16 }}>
            <Text style={{ fontSize: 24 }}>⚠️</Text>
          </View>
          {/* Title */}
          <Text style={{ color: '#1A1817', fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: 10 }}>
            {confirmDialog.title}
          </Text>
          {/* Body */}
          <Text style={{ color: '#6B635A', fontSize: 14, textAlign: 'center', lineHeight: 21, marginBottom: 28 }}>
            {confirmDialog.body}
          </Text>
          {/* Buttons */}
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <TouchableOpacity
              onPress={hideConfirm}
              activeOpacity={0.8}
              style={{ flex: 1, paddingVertical: 13, borderRadius: 12, backgroundColor: '#EDE8E1', alignItems: 'center' }}
            >
              <Text style={{ color: '#1A1817', fontSize: 15, fontWeight: '600' }}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => { confirmDialog.onConfirm(); hideConfirm(); }}
              activeOpacity={0.8}
              style={{ flex: 1, paddingVertical: 13, borderRadius: 12, backgroundColor: '#E8B4AE', alignItems: 'center', borderWidth: 1, borderColor: '#B3261E' }}
            >
              <Text style={{ color: '#B3261E', fontSize: 15, fontWeight: '700' }}>Confirm</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );

  if (loading) {
    return (
      <SafeAreaView edges={PAGE_EDGES} style={{ flex: 1, backgroundColor: '#F4F1EC', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color="#1A1817" />
      </SafeAreaView>
    );
  }

  if (!userId) {
    return (
      <SafeAreaView edges={PAGE_EDGES} style={{ flex: 1, backgroundColor: '#F4F1EC', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
        <Text style={{ color: '#6B635A', fontSize: 16, textAlign: 'center' }}>
          Please sign in to access messages.
        </Text>
      </SafeAreaView>
    );
  }

  
  if (isAdmin && selectedConv) {
    return (
      <SafeAreaView edges={PAGE_EDGES} style={{ flex: 1, backgroundColor: '#F4F1EC' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#E4DDD3' }}>
          <TouchableOpacity onPress={() => { setSelectedConv(null); setConvMessages([]); }} style={{ marginRight: 12 }}>
            <Image source={icons.leftArrow} style={{ width: 22, height: 22 }} tintColor="#1A1817" resizeMode="contain" />
          </TouchableOpacity>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#E4DDD3', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
            <Text style={{ color: '#1A1817', fontSize: 17, fontWeight: '600' }}>
              {selectedConv.first_name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#1A1817', fontSize: 17, fontWeight: '600' }}>
              {selectedConv.first_name} {selectedConv.last_name}
            </Text>
            {/* The customer's number, which the salon uses to confirm bookings.
                Tapping it opens the phone's dialer; anything that isn't a whole
                number is shown but can't be tapped. */}
            {selectedConv.phone_number ? (
              dialableNumber(selectedConv.phone_number) ? (
                <TouchableOpacity
                  onPress={() => callCustomer(dialableNumber(selectedConv.phone_number)!)}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${selectedConv.first_name}, ${selectedConv.phone_number}`}
                  style={{ alignSelf: 'flex-start' }}
                >
                  <Text style={{ color: '#1A1817', fontSize: 13, fontWeight: '600' }}>
                    {selectedConv.phone_number}
                  </Text>
                </TouchableOpacity>
              ) : (
                <Text style={{ color: '#6B635A', fontSize: 13 }}>{selectedConv.phone_number}</Text>
              )
            ) : null}
            <Text style={{ color: '#8A8178', fontSize: 12 }}>
              Started {new Date(selectedConv.started_at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}
            </Text>
          </View>
          {selectedConv.closed_at ? (
            <TouchableOpacity onPress={reopenConversation} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#E6F4EA', borderWidth: 1, borderColor: '#1D7A46' }}>
              <Text style={{ color: '#1D7A46', fontSize: 13, fontWeight: '600' }}>Reopen</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={closeConversation} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#FBEAE8', borderWidth: 1, borderColor: '#B3261E' }}>
              <Text style={{ color: '#B3261E', fontSize: 13, fontWeight: '600' }}>Close</Text>
            </TouchableOpacity>
          )}
        </View>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
          <FlatList
            ref={adminListRef}
            // Upside down, so it starts at the newest message and stays there
            // when the keyboard opens. (Scrolling to the end instead stopped
            // at the tenth message, hiding the newest ones.)
            inverted
            data={newestFirst}
            keyExtractor={(m) => m.id}
            renderItem={({ item }) => renderBubble(item)}
            // flex-end is the top here: a short conversation starts at the top.
            contentContainerStyle={{ paddingVertical: 12, flexGrow: 1, justifyContent: 'flex-end' }}
            ListEmptyComponent={
              <View style={{ alignItems: 'center', paddingTop: 40 }}>
                <Text style={{ color: '#8A8178', fontSize: 14 }}>No messages yet.</Text>
              </View>
            }
          />
          {selectedConv.closed_at ? (
            <View style={{ paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: '#E4DDD3', alignItems: 'center', backgroundColor: '#F4F1EC' }}>
              <Text style={{ color: '#B3261E', fontSize: 13 }}>This conversation is closed</Text>
              <Text style={{ color: '#8A8178', fontSize: 11, marginTop: 3 }}>{getDeleteCountdown(selectedConv.closed_at)}</Text>
            </View>
          ) : renderInputBar(sendAdminReply)}
        </KeyboardAvoidingView>
        {confirmModal}
      </SafeAreaView>
    );
  }

  
  if (isAdmin) {
    return (
      <SafeAreaView edges={PAGE_EDGES} style={{ flex: 1, backgroundColor: '#F4F1EC' }}>
        <View style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 12 }}>
          <SalonLogo style={{ width: 160, height: 64 }} resizeMode="contain"
          />
        </View>
        <View style={{ paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#E4DDD3' }}>
          <Text style={{ color: '#1A1817', fontSize: 28, fontFamily: 'PlayfairDisplay-SemiBold' }}>Messages</Text>
          <Text style={{ color: '#8A8178', fontSize: 13, marginTop: 2 }}>
            {conversations.length} conversation{conversations.length !== 1 ? 's' : ''}
          </Text>
          <Text style={{ color: '#8A8178', fontSize: 12, marginTop: 4 }}>
            Messages nobody opens within 5 minutes are emailed to the salon.
          </Text>
        </View>
        {locations.length > 1 && (
          <View style={{ height: 52, borderBottomWidth: 1, borderBottomColor: '#E4DDD3' }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}>
              <TouchableOpacity
                onPress={() => setFilterLocationId(null)}
                style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, backgroundColor: filterLocationId === null ? '#1A1817' : '#E4DDD3', borderWidth: 1, borderColor: filterLocationId === null ? '#1A1817' : '#D5CDC2' }}
              >
                <Text style={{ color: filterLocationId === null ? '#F4F1EC' : '#6B635A', fontSize: 13, fontWeight: '600' }}>All</Text>
              </TouchableOpacity>
              {locations.map(loc => (
                <TouchableOpacity
                  key={loc.id}
                  onPress={() => setFilterLocationId(loc.id)}
                  style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, backgroundColor: filterLocationId === loc.id ? '#1A1817' : '#E4DDD3', borderWidth: 1, borderColor: filterLocationId === loc.id ? '#1A1817' : '#D5CDC2' }}
                >
                  <Text style={{ color: filterLocationId === loc.id ? '#F4F1EC' : '#6B635A', fontSize: 13, fontWeight: '600' }}>{loc.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
        {loadingConvs && conversations.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="large" color="#1A1817" />
          </View>
        ) : conversations.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
            <Text style={{ color: '#6B635A', fontSize: 16, textAlign: 'center' }}>
              No messages yet.{'\n'}Customers will appear here when they message you.
            </Text>
          </View>
        ) : (
          <FlatList
            data={filterLocationId ? conversations.filter(c => c.location_id === filterLocationId) : conversations}
            keyExtractor={(c) => c.conversation_id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: 8, paddingBottom: 24 }}
            refreshControl={
              <RefreshControl
                refreshing={loadingConvs}
                onRefresh={fetchConversations}
                tintColor="#1A1817"
                colors={['#1A1817']}
              />
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => openConversation(item)}
                activeOpacity={0.75}
                style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#E4DDD3' }}
              >
                <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: '#E4DDD3', alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
                  <Text style={{ color: '#1A1817', fontSize: 22, fontWeight: '700' }}>
                    {item.first_name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#1A1817', fontSize: 18, fontWeight: '700', letterSpacing: 0.2 }}>
                    {item.first_name} {item.last_name}
                  </Text>
                  <Text style={{ color: '#1A1817', fontSize: 11, marginTop: 2 }}>
                    {new Date(item.started_at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}
                  </Text>
                  <Text style={{ color: '#6B635A', fontSize: 14, marginTop: 3, lineHeight: 20 }} numberOfLines={2}>
                    {previewText(item.last_message)}
                  </Text>
                </View>
                {item.closed_at && (
                  <View style={{ backgroundColor: '#FBEAE8', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3, marginLeft: 6, alignItems: 'center' }}>
                    <Text style={{ color: '#B3261E', fontSize: 11, fontWeight: '600' }}>Closed</Text>
                    <Text style={{ color: '#8A8178', fontSize: 10, marginTop: 1 }}>{getDeleteCountdown(item.closed_at)}</Text>
                  </View>
                )}
                {item.unread_count > 0 && (
                  <View style={{ backgroundColor: '#1A1817', borderRadius: 12, minWidth: 24, height: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, marginLeft: 8 }}>
                    <Text style={{ color: '#F4F1EC', fontSize: 12, fontWeight: '700' }}>{item.unread_count}</Text>
                  </View>
                )}
                <Image source={icons.rightArrow} style={{ width: 16, height: 16, marginLeft: 8 }} tintColor="#8A8178" resizeMode="contain" />
              </TouchableOpacity>
            )}
          />
        )}
        {confirmModal}
      </SafeAreaView>
    );
  }


  if (activeConvId) {
    return (
      <SafeAreaView edges={PAGE_EDGES} style={{ flex: 1, backgroundColor: '#F4F1EC' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#E4DDD3' }}>
          <TouchableOpacity
            onPress={() =>
              showConfirm(
                'Leave Conversation',
                'Are you sure you want to go back? Your conversation will remain saved.',
                () => { setActiveConvId(null); setActiveConvClosedAt(null); setMessages([]); if (userId) fetchUserConversations(userId); }
              )
            }
            style={{ marginRight: 12 }}
          >
            <Image source={icons.leftArrow} style={{ width: 22, height: 22 }} tintColor="#1A1817" resizeMode="contain" />
          </TouchableOpacity>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#E4DDD3', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
            <Image source={icons.scissors} style={{ width: 22, height: 22 }} tintColor="#1A1817" resizeMode="contain" />
          </View>
          <View>
            <Text style={{ color: '#1A1817', fontSize: 17, fontWeight: '600' }}>TopOne Salon</Text>
            <Text style={{ color: '#8A8178', fontSize: 12 }}>Richmond</Text>
          </View>
        </View>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
          <FlatList
            ref={customerListRef}
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={({ item }) => renderBubble(item)}
            contentContainerStyle={{ paddingVertical: 12 }}
            onContentSizeChange={() => customerListRef.current?.scrollToEnd({ animated: false })}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={{ alignItems: 'center', paddingTop: 60, paddingHorizontal: 32 }}>
                <Text style={{ color: '#6B635A', fontSize: 16, textAlign: 'center', lineHeight: 24 }}>
                  Send your first message to{'\n'}TopOne Salon!
                </Text>
              </View>
            }
          />
          {activeConvClosedAt ? (
            <View style={{ paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: '#E4DDD3', alignItems: 'center', backgroundColor: '#F4F1EC' }}>
              <Text style={{ color: '#B3261E', fontSize: 13, fontWeight: '600' }}>This conversation has been closed</Text>
              <Text style={{ color: '#8A8178', fontSize: 12, marginTop: 3 }}>The salon will no longer receive new messages here</Text>
            </View>
          ) : renderInputBar(sendMessage)}
        </KeyboardAvoidingView>
        {confirmModal}
      </SafeAreaView>
    );
  }


  return (
    <SafeAreaView edges={PAGE_EDGES} style={{ flex: 1, backgroundColor: '#F4F1EC' }}>
      <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#E4DDD3' }}>
        <Text style={{ color: '#1A1817', fontSize: 28, fontFamily: 'PlayfairDisplay-SemiBold' }}>Messages</Text>
      </View>

      <TouchableOpacity
        onPress={startNewConversation}
        style={{ margin: 16, backgroundColor: '#1A1817', borderRadius: 16, height: 56, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}
        activeOpacity={0.8}
      >
        <Image source={icons.plus} style={{ width: 20, height: 20 }} tintColor="#F4F1EC" resizeMode="contain" />
        <Text style={{ color: '#F4F1EC', fontSize: 16, fontWeight: '600' }}>New Conversation</Text>
      </TouchableOpacity>

      {userConversations.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
          <Image source={icons.scissors} style={{ width: 64, height: 64, marginBottom: 16, opacity: 0.4 }} tintColor="#6B635A" resizeMode="contain" />
          <Text style={{ color: '#6B635A', fontSize: 16, textAlign: 'center', lineHeight: 24 }}>
            No conversations yet.{'\n'}Tap "New Conversation" to get started.
          </Text>
        </View>
      ) : (
        <FlatList
          data={userConversations}
          keyExtractor={(c) => c.conversation_id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => openUserConversation(item.conversation_id)}
              activeOpacity={0.75}
              style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#E4DDD3' }}
            >
              <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#E4DDD3', alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
                <Image source={icons.scissors} style={{ width: 22, height: 22 }} tintColor="#1A1817" resizeMode="contain" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#1A1817', fontSize: 16, fontWeight: '600' }}>TopOne Salon</Text>
                <Text style={{ color: '#1A1817', fontSize: 11, marginTop: 1 }}>
                  {new Date(item.started_at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}
                </Text>
                <Text style={{ color: '#8A8178', fontSize: 13, marginTop: 2 }} numberOfLines={1}>
                  {previewText(item.last_message)}
                </Text>
              </View>
              <Image source={icons.rightArrow} style={{ width: 16, height: 16, marginLeft: 8 }} tintColor="#8A8178" resizeMode="contain" />
            </TouchableOpacity>
          )}
        />
      )}
      {confirmModal}
    </SafeAreaView>
  );
};

export default Book;
