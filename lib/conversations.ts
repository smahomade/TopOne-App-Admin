import { supabase } from './supabase';

export type Conversation = {
  conversation_id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  phone_number: string | null;
  last_message: string;
  last_message_at: string;
  started_at: string;
  unread_count: number;
  // A new request needs one until somebody replies. After that, only a message
  // nobody has opened does, so a "Thank you!" doesn't stay on the list.
  needs_reply: boolean;
  closed_at: string | null;
  location_id: string | null;
};

// The customer app starts booking requests with "[BOOKING_REQUEST]".
// Older ones may have no brackets.
const BOOKING_PREFIX_PATTERN = /^\[?BOOKING_REQUEST\]?\s*/;

export const isBookingRequestText = (content: string) => BOOKING_PREFIX_PATTERN.test(content);
export const stripBookingPrefix = (content: string) => content.replace(BOOKING_PREFIX_PATTERN, '');

/**
 * What a booking request says, to show in our own words. The customer app
 * writes "John would like to book for\n<services>\n\nPreferred dates:\n<dates>
 * \n\n(Please John wait ...)", and that stays: older versions of both apps read
 * it too. The last part is a note for the customer, so it's left out. Null when
 * it's worded some other way.
 */
export const readBookingRequest = (content: string) => {
  if (!isBookingRequestText(content)) return null;

  const [main, ...others] = stripBookingPrefix(content).split('\n\n').map((part) => part.trim());
  const match = main.match(/^(.*?)\s+would like to book for\s*([\s\S]+)$/i);
  if (!match) return null;

  return {
    name: match[1],
    // "(Creative Director (Cayom))" reads better as "(Creative Director, Cayom)".
    services: match[2].split('\n').map((line) => line.trim().replace(/\(([^()]+?)\s*\(([^()]+)\)\)/, '($1, $2)')),
    dates: others.find((part) => part.startsWith('Preferred dates:'))?.split('\n').slice(1) ?? [],
  };
};

// Inbox preview: a readable label instead of the raw tag.
export const previewText = (content: string) => {
  if (!isBookingRequestText(content)) return content;
  return `Booking request: ${readBookingRequest(content)?.services.join(', ') ?? stripBookingPrefix(content)}`;
};

// The same on one line, for Home. The customer app writes the dates they'd like
// as "Tue Dec 29, 2:30pm"; here that's "Wants Tue 29 Dec, 2:30pm".
export const shortPreviewText = (content: string) => {
  const dates = readBookingRequest(content)?.dates ?? [];
  if (dates.length === 0) return previewText(content).replace(/\s+/g, ' ');

  const tidied = dates.map((date) =>
    date.replace(
      /^(\S+) (\S+) (\d+)(, .+)?$/,
      (_, weekday, month, day, time = '') => `${weekday} ${day} ${month}${time.toLowerCase()}`
    )
  );
  return `Wants ${tidied.join(' or ')}`;
};

// Supabase returns at most 1,000 rows per request.
export const PAGE_SIZE = 1000;
// Ids go in the web address of a request, which can only be so long.
const IDS_PER_REQUEST = 100;

export const inGroups = (ids: string[]) => {
  const groups: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) groups.push(ids.slice(i, i + IDS_PER_REQUEST));
  return groups;
};

/** Every customer's conversations, the latest first. For staff only. */
export async function loadConversations(): Promise<Conversation[]> {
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

  const userIds = [...new Set(msgs.map((m) => m.user_id))];
  const profileMap: Record<string, { first_name: string; last_name: string; phone_number: string | null }> = {};
  for (const ids of inGroups(userIds)) {
    const { data: profiles, error } = await supabase
      .from('profiles').select('id, first_name, last_name, phone_number').in('id', ids);
    // Better the list from before than one where nobody has a name.
    if (error) throw error;
    for (const p of profiles ?? []) {
      // Some people save spaces, or only one of the two names.
      const first = p.first_name?.trim() ?? '';
      const last = p.last_name?.trim() ?? '';
      profileMap[p.id] = {
        first_name: first || last || 'Customer',
        last_name: first ? last : '',
        phone_number: p.phone_number?.trim() || null,
      };
    }
  }

  const map: Record<string, Conversation> = {};
  const replied = new Set<string>();
  for (const m of msgs) {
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
        needs_reply: false,
        closed_at: null,
        location_id: m.location_id ?? null,
      };
    } else {
      map[key].started_at = m.created_at;
    }
    if (!m.sender_is_admin && !m.is_read) map[key].unread_count++;
    // They come newest first, so until one from staff it's all since their last reply.
    if (m.sender_is_admin) replied.add(key);
    else if (!replied.has(key) && (!m.is_read || isBookingRequestText(m.content))) map[key].needs_reply = true;
  }
  for (const ids of inGroups(Object.keys(map))) {
    const { data: metadata, error } = await supabase
      .from('conversation_metadata')
      .select('conversation_id, closed_at')
      .in('conversation_id', ids);
    if (error) throw error;
    for (const m of metadata ?? []) map[m.conversation_id].closed_at = m.closed_at ?? null;
  }

  return Object.values(map)
    .map((c) => ({ ...c, needs_reply: !c.closed_at && (c.needs_reply || !replied.has(c.conversation_id)) }))
    .sort((a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime());
}
