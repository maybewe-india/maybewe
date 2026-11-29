// ============================================================================
// MAYBEWE GROUP CHAT & REALTIME SERVICE (lib/groupChat.js)
// Zero TypeScript, Pure JavaScript/JSX
// Full Supabase Realtime + RLS + Safe Dual-Mode Storage Adapter
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { getPlaceById, getAllPlaces } from './places.js';
import { getTripById } from './tripPlanner.js';
import { resolveDestinationImageUri } from './destinationImageResolver.js';
import { logNotificationEvent } from './notifications.js';
import { uploadMedia, isLocalMediaUri, deleteMedia, CANONICAL_BUCKETS } from './storage.js';
import { getUserBlockedIds, isUserBlocked } from './safetyBlocks.js';

const CHAT_GROUPS_KEY = '@maybewe_chat_groups_v1';
const CHAT_MESSAGES_KEY = '@maybewe_chat_messages_v1';
const CHAT_REACTIONS_KEY = '@maybewe_chat_reactions_v1';
const CHAT_READS_KEY = '@maybewe_chat_reads_v1';

export const ALLOWED_REACTIONS = ['❤️', '👍', '😂', '🔥', '✈️', '📍'];

// Demo seed conversations for offline / demo mode
const INITIAL_DEMO_GROUPS = [
  {
    id: 'group-goa-circle',
    name: 'North Goa Sunset Circle',
    description: 'Planning golden hour at Vagator, cliffside dinner at Thalassa, and Saturday night markets.',
    avatar_url: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=500&auto=format&fit=crop&q=80',
    creator_id: 'user-demo-priya',
    hangout_id: 'hangout-goa-sunset',
    trip_id: 'trip-demo-goa',
    is_direct: false,
    destination: 'Goa',
    created_at: new Date(Date.now() - 86400000 * 3).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    members: [
      { user_id: 'user-demo-priya', name: 'Priya Sharma', role: 'admin', avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80', online: true },
      { user_id: 'user-demo-arjun', name: 'Arjun Mehta', role: 'member', avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80', online: true },
      { user_id: 'user-demo-rohan', name: 'Rohan Verma', role: 'member', avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500&auto=format&fit=crop&q=80', online: false },
    ],
  },
  {
    id: 'group-jaipur-heritage',
    name: 'Jaipur Architecture Walk',
    description: 'Old city photo walk from Hawa Mahal to City Palace at sunrise.',
    avatar_url: 'https://images.unsplash.com/photo-1477587458883-47145ed94245?w=500&auto=format&fit=crop&q=80',
    creator_id: 'user-demo-priya',
    hangout_id: 'hangout-jaipur-heritage',
    trip_id: null,
    is_direct: false,
    destination: 'Jaipur',
    created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    members: [
      { user_id: 'user-demo-priya', name: 'Priya Sharma', role: 'admin', avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80', online: true },
      { user_id: 'user-demo-arjun', name: 'Arjun Mehta', role: 'member', avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80', online: true },
    ],
  },
  {
    id: 'group-direct-arjun',
    name: 'Arjun Mehta',
    description: 'Direct traveler conversation',
    avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80',
    creator_id: 'user-demo-arjun',
    hangout_id: null,
    trip_id: null,
    is_direct: true,
    destination: 'Goa',
    created_at: new Date(Date.now() - 86400000 * 4).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    members: [
      { user_id: 'user-demo-priya', name: 'Priya Sharma', role: 'member', avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80', online: true },
      { user_id: 'user-demo-arjun', name: 'Arjun Mehta', role: 'member', avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80', online: true },
    ],
  },
];

const INITIAL_DEMO_MESSAGES = {
  'group-goa-circle': [
    {
      id: 'msg-goa-1',
      group_id: 'group-goa-circle',
      sender_id: 'user-demo-priya',
      sender_name: 'Priya Sharma',
      sender_avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
      content: 'Welcome everyone to the Goa Sunset Circle! I started a hangout for Saturday golden hour.',
      message_type: 'text',
      created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
    },
    {
      id: 'msg-goa-2',
      group_id: 'group-goa-circle',
      sender_id: 'system',
      sender_name: 'MaybeWe Concierge',
      content: 'Priya Sharma created the hangout "Anjuna Golden Hour & Seafood"',
      message_type: 'system',
      created_at: new Date(Date.now() - 86400000 * 2 + 1000).toISOString(),
    },
    {
      id: 'msg-goa-3',
      group_id: 'group-goa-circle',
      sender_id: 'user-demo-arjun',
      sender_name: 'Arjun Mehta',
      sender_avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80',
      content: 'Check out this viewpoint place near Chapora fort — it has an incredible panoramic view of the coastline.',
      message_type: 'place_share',
      shared_place_id: 'goa-1',
      metadata: {
        place_id: 'goa-1',
        place_name: 'Chapora Fort & Vagator Bluff',
        destination: 'Goa',
        category: 'Heritage & Viewpoint',
        rating: 4.8,
        image_url: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=800',
      },
      created_at: new Date(Date.now() - 86400000 * 1).toISOString(),
    },
    {
      id: 'msg-goa-4',
      group_id: 'group-goa-circle',
      sender_id: 'user-demo-rohan',
      sender_name: 'Rohan Verma',
      sender_avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500&auto=format&fit=crop&q=80',
      content: 'Agreed! We can catch the sunset there around 5:30 PM.',
      reply_to_id: 'msg-goa-3',
      message_type: 'text',
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
    },
    {
      id: 'msg-goa-5',
      group_id: 'group-goa-circle',
      sender_id: 'user-demo-priya',
      sender_name: 'Priya Sharma',
      sender_avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
      content: 'I added the hangout schedule to our shared itinerary!',
      message_type: 'hangout_share',
      shared_hangout_id: 'hangout-goa-sunset',
      metadata: {
        hangout_id: 'hangout-goa-sunset',
        title: 'Anjuna Golden Hour & Seafood',
        destination: 'Goa',
        proposed_date: '2026-10-18',
        proposed_time: '17:30',
        proposed_place: 'Chapora Fort Steps',
        status: 'planning',
        participants_count: 3,
      },
      created_at: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    },
  ],
  'group-jaipur-heritage': [
    {
      id: 'msg-jpr-1',
      group_id: 'group-jaipur-heritage',
      sender_id: 'user-demo-priya',
      sender_name: 'Priya Sharma',
      sender_avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
      content: 'Looking forward to the sunrise walk! Meeting outside Tattoo Cafe at 7 AM.',
      message_type: 'text',
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    },
  ],
  'group-direct-arjun': [
    {
      id: 'msg-dir-1',
      group_id: 'group-direct-arjun',
      sender_id: 'user-demo-arjun',
      sender_name: 'Arjun Mehta',
      sender_avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80',
      content: 'Hey Priya, do you need a ride from the airport or are you arriving by train?',
      message_type: 'text',
      created_at: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    },
  ],
};

const INITIAL_DEMO_REACTIONS = [
  { message_id: 'msg-goa-3', user_id: 'user-demo-priya', reaction: '❤️' },
  { message_id: 'msg-goa-3', user_id: 'user-demo-rohan', reaction: '🔥' },
  { message_id: 'msg-goa-5', user_id: 'user-demo-arjun', reaction: '✈️' },
];

// Helper: load stored groups
export async function getStoredGroups() {
  try {
    const raw = await AsyncStorage.getItem(CHAT_GROUPS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Error reading chat groups from storage:', err);
  }
  await AsyncStorage.setItem(CHAT_GROUPS_KEY, JSON.stringify(INITIAL_DEMO_GROUPS));
  return INITIAL_DEMO_GROUPS;
}

// Helper: load stored messages map
async function getStoredMessagesMap() {
  try {
    const raw = await AsyncStorage.getItem(CHAT_MESSAGES_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Error reading chat messages from storage:', err);
  }
  await AsyncStorage.setItem(CHAT_MESSAGES_KEY, JSON.stringify(INITIAL_DEMO_MESSAGES));
  return INITIAL_DEMO_MESSAGES;
}

// Helper: load stored reactions list
async function getStoredReactions() {
  try {
    const raw = await AsyncStorage.getItem(CHAT_REACTIONS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Error reading chat reactions from storage:', err);
  }
  await AsyncStorage.setItem(CHAT_REACTIONS_KEY, JSON.stringify(INITIAL_DEMO_REACTIONS));
  return INITIAL_DEMO_REACTIONS;
}

// Helper: load stored user read watermarks
export async function getStoredReads() {
  try {
    const raw = await AsyncStorage.getItem(CHAT_READS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) {}
  return {};
}

// Helper: save read watermarks
export async function saveStoredReads(reads) {
  try {
    await AsyncStorage.setItem(CHAT_READS_KEY, JSON.stringify(reads));
  } catch (err) {}
}

/**
 * 1. Fetch all conversations for a user
 * Returns formatted list of Direct, Hangout, and Trip group chats with unread counts
 */
export async function fetchConversations(userId = 'user-demo-priya') {
  // If Supabase is connected and user is a real Supabase user
  if (isSupabaseConfigured && userId && isValidUUID(userId)) {
    try {
      const { data: memberRows, error: mErr } = await supabase
        .from('chat_group_members')
        .select(`
          group_id,
          last_read_at,
          chat_groups (
            id,
            name,
            description,
            avatar_url,
            creator_id,
            hangout_id,
            trip_id,
            is_direct,
            created_at,
            updated_at
          )
        `)
        .eq('user_id', userId);

      if (!mErr && memberRows && memberRows.length > 0) {
        const localReads = await getStoredReads();
        const blockedIds = await getUserBlockedIds(userId);
        const conversations = [];
        for (const row of memberRows) {
          const g = row.chat_groups;
          if (!g) continue;

          // Fetch latest message
          const { data: latestMsg } = await supabase
            .from('chat_messages')
            .select('id, content, message_type, created_at, sender_id')
            .eq('group_id', g.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .single();

          // Determine effective read watermark: max of DB last_read_at and local read timestamp
          const localReadAt = localReads[`${g.id}_${userId}`];
          const dbReadAt = row.last_read_at;
          const effectiveReadAt = localReadAt && (!dbReadAt || localReadAt > dbReadAt)
            ? localReadAt
            : dbReadAt;

          // Count unread messages (messages created after effectiveReadAt, excluding current user's own messages)
          let unreadQuery = supabase
            .from('chat_messages')
            .select('id', { count: 'exact', head: true })
            .eq('group_id', g.id)
            .neq('sender_id', userId);

          if (effectiveReadAt) {
            unreadQuery = unreadQuery.gt('created_at', effectiveReadAt);
          }

          const { count: unreadCount } = await unreadQuery;

          // If local watermark is newer than DB row, sync it to chat_group_members in the background
          if (localReadAt && (!dbReadAt || localReadAt > dbReadAt)) {
            supabase
              .from('chat_group_members')
              .update({ last_read_at: localReadAt })
              .eq('group_id', g.id)
              .eq('user_id', userId)
              .then(() => {})
              .catch(() => {});
          }

          let lastMsgText = 'No messages yet';
          if (latestMsg) {
            if (latestMsg.message_type === 'image') {
              lastMsgText = latestMsg.content ? `📷 ${latestMsg.content}` : '📷 Photo';
            } else if (latestMsg.message_type === 'place_share') {
              lastMsgText = '📍 Shared a place';
            } else if (latestMsg.message_type === 'trip_share') {
              lastMsgText = '✈️ Shared a trip';
            } else if (latestMsg.message_type === 'hangout_share') {
              lastMsgText = '🍷 Shared a meetup';
            } else if (latestMsg.message_type === 'live_location_share') {
              const sessStatus = latestMsg.metadata?.status;
              if (sessStatus === 'stopped' || latestMsg.content?.includes('stopped')) {
                lastMsgText = '📍 Live location sharing stopped';
              } else {
                lastMsgText = '📍 Live location shared';
              }
            } else if (latestMsg.message_type === 'live_location_stop') {
              lastMsgText = '📍 Live location sharing stopped';
            } else if (latestMsg.content) {
              lastMsgText = latestMsg.content;
            }
          }

          let partnerId = null;
          let partnerName = g.name;
          let partnerAvatar = g.avatar_url;
          let partnerVerified = false;

          if (g.is_direct) {
            try {
              const { data: otherMember } = await supabase
                .from('chat_group_members')
                .select('user_id')
                .eq('group_id', g.id)
                .neq('user_id', userId)
                .limit(1)
                .maybeSingle();

              if (otherMember?.user_id) {
                partnerId = otherMember.user_id;
                // If this direct chat is with a blocked traveler, omit it from active inbox
                if (blockedIds.includes(partnerId)) {
                  continue;
                }
                const { data: uProfile } = await supabase
                  .from('users')
                  .select('id, name, avatar_url, verification_status')
                  .eq('id', otherMember.user_id)
                  .maybeSingle();
                if (uProfile) {
                  partnerName = uProfile.name || partnerName;
                  partnerAvatar = uProfile.avatar_url || null;
                  partnerVerified = uProfile.verification_status === 'verified';
                }
              }
            } catch (err) {
              console.warn('Error resolving direct chat partner in fetchConversations:', err);
            }
          }

          conversations.push({
            id: g.id,
            name: partnerName,
            description: g.description,
            avatar_url: partnerAvatar || null,
            is_direct: g.is_direct,
            partner_id: partnerId,
            hangout_id: g.hangout_id,
            trip_id: g.trip_id,
            destination: g.is_direct ? null : (g.description?.includes('Goa') ? 'Goa' : null),
            last_message: lastMsgText,
            last_message_time: latestMsg?.created_at || g.updated_at,
            unread_count: unreadCount || 0,
            online: false, // Honored by real presence only
            verified: partnerVerified,
          });
        }
        return conversations.sort((a, b) => new Date(b.last_message_time) - new Date(a.last_message_time));
      }

      // If user has no conversations in database, honestly return empty list
      return [];
    } catch (err) {
      console.warn('Supabase fetchConversations fallback to local:', err);
      return [];
    }
  }

  // Local / Demo mode fallback — strictly when Supabase is NOT configured
  const groups = await getStoredGroups();
  const messagesMap = await getStoredMessagesMap();
  const reads = await getStoredReads();
  const localBlockedIds = await getUserBlockedIds(userId);

  // Filter groups where user is a member
  const userGroups = groups.filter((g) =>
    g.members.some((m) => m.user_id === userId)
  );

  const formatted = userGroups.map((g) => {
    const msgs = messagesMap[g.id] || [];
    const latest = msgs.length > 0 ? msgs[msgs.length - 1] : null;

    const userReadTime = reads[`${g.id}_${userId}`] || '1970-01-01T00:00:00Z';
    const unreadCount = msgs.filter((m) => m.created_at > userReadTime && m.sender_id !== userId).length;

    let preview = 'No messages yet';
    if (latest) {
      if (latest.message_type === 'place_share') preview = '📍 Shared a place';
      else if (latest.message_type === 'trip_share') preview = '🎒 Shared a trip';
      else if (latest.message_type === 'hangout_share') preview = '🍷 Shared hangout plan';
      else if (latest.message_type === 'activity_share') preview = '📅 Shared itinerary activity';
      else if (latest.message_type === 'image') preview = '📷 Photo';
      else if (latest.message_type === 'live_location_share') {
        const sessStatus = latest.metadata?.status;
        preview = (sessStatus === 'stopped' || latest.content?.includes('stopped'))
          ? '📍 Live location sharing stopped'
          : '📍 Live location shared';
      }
      else if (latest.message_type === 'live_location_stop') {
        preview = '📍 Live location sharing stopped';
      }
      else preview = latest.content;
    }

    // Direct chat avatar & name calculation
    let displayName = g.name;
    let displayAvatar = g.avatar_url;
    let isOnline = true;

    if (g.is_direct) {
      const otherMember = g.members.find((m) => m.user_id !== userId) || g.members[0];
      if (otherMember) {
        if (localBlockedIds.includes(otherMember.user_id)) {
          return null;
        }
        displayName = otherMember.name;
        displayAvatar = otherMember.avatar_url;
        isOnline = otherMember.online !== false;
      }
    }

    return {
      id: g.id,
      name: displayName,
      description: g.description,
      avatar_url: displayAvatar,
      is_direct: g.is_direct,
      hangout_id: g.hangout_id,
      trip_id: g.trip_id,
      destination: g.destination || 'India',
      last_message: preview,
      last_message_time: latest ? latest.created_at : g.updated_at,
      unread_count: unreadCount,
      members_count: g.members.length,
      online: isOnline,
    };
  });

  return formatted.filter(Boolean).sort((a, b) => new Date(b.last_message_time) - new Date(a.last_message_time));
}

/**
 * 2. Get or create a direct 1:1 conversation between two users
 */
export async function getOrCreateDirectChat(userId, targetUserId, targetUserInfo = {}) {
  if (isSupabaseConfigured && isValidUUID(userId) && isValidUUID(targetUserId)) {
    try {
      // 1. Look for existing direct chat group where both users are members
      const { data: myMemberships } = await supabase
        .from('chat_group_members')
        .select('group_id')
        .eq('user_id', userId);

      if (Array.isArray(myMemberships) && myMemberships.length > 0) {
        const myGroupIds = myMemberships.map((m) => m.group_id);
        const { data: targetMemberships } = await supabase
          .from('chat_group_members')
          .select('group_id, group:chat_groups(id, is_direct, name, avatar_url, updated_at)')
          .eq('user_id', targetUserId)
          .in('group_id', myGroupIds);

        const found = targetMemberships?.find((m) => m.group?.is_direct);
        if (found?.group?.id) {
          return {
            id: found.group.id,
            name: targetUserInfo.name || found.group.name || 'Travel Companion',
            avatar_url: targetUserInfo.avatar_url || found.group.avatar_url,
            is_direct: true,
          };
        }
      }

      // 2. Create new direct chat group in Supabase
      const { data: newGroup, error: groupErr } = await supabase
        .from('chat_groups')
        .insert([{
          name: targetUserInfo.name || 'Traveler Chat',
          description: 'Direct traveler conversation',
          avatar_url: targetUserInfo.avatar_url || null,
          creator_id: userId,
          is_direct: true,
        }])
        .select()
        .single();

      if (!groupErr && newGroup) {
        await supabase
          .from('chat_group_members')
          .insert([
            { group_id: newGroup.id, user_id: userId, role: 'member' },
            { group_id: newGroup.id, user_id: targetUserId, role: 'member' },
          ]);

        return {
          id: newGroup.id,
          name: targetUserInfo.name || newGroup.name,
          avatar_url: targetUserInfo.avatar_url || newGroup.avatar_url,
          is_direct: true,
        };
      }
    } catch (err) {
      console.warn('Error in getOrCreateDirectChat with Supabase:', err);
    }
  }

  const groups = await getStoredGroups();
  const existing = groups.find((g) =>
    g.is_direct &&
    g.members.some((m) => m.user_id === userId) &&
    g.members.some((m) => m.user_id === targetUserId)
  );

  if (existing) return existing;

  const newGroup = {
    id: `direct-${Date.now()}`,
    name: targetUserInfo.name || 'Travel Companion',
    description: 'Direct traveler conversation',
    avatar_url: targetUserInfo.avatar_url || null,
    creator_id: userId,
    hangout_id: null,
    trip_id: null,
    is_direct: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    members: [
      { user_id: userId, role: 'member', name: 'You', online: true },
      { user_id: targetUserId, role: 'member', name: targetUserInfo.name || 'Companion', avatar_url: targetUserInfo.avatar_url, online: true },
    ],
  };

  groups.unshift(newGroup);
  await AsyncStorage.setItem(CHAT_GROUPS_KEY, JSON.stringify(groups));
  return newGroup;
}

/**
 * 3. Get or create a dedicated group chat for a Hangout
 */
export async function getOrCreateHangoutChat(hangoutId, creatorId = 'user-demo-priya', hangoutInfo = {}) {
  // If Supabase is configured
  if (isSupabaseConfigured) {
    if (!hangoutId || !isValidUUID(hangoutId)) {
      return { success: false, error: 'Invalid hangout identifier.', unavailable: true };
    }

    try {
      // 1. Check if chat_groups already has a record for this hangout
      const { data: existingGroup, error: findErr } = await supabase
        .from('chat_groups')
        .select('*')
        .eq('hangout_id', hangoutId)
        .maybeSingle();

      if (!findErr && existingGroup && isValidUUID(existingGroup.id)) {
        return { success: true, ...existingGroup };
      }

      // 2. Try RPC get_or_create_hangout_chat
      const { data: rpcGroupId, error: rpcErr } = await supabase.rpc('get_or_create_hangout_chat', {
        p_hangout_id: hangoutId,
      });

      if (!rpcErr && rpcGroupId && isValidUUID(rpcGroupId)) {
        const { data: groupData } = await supabase
          .from('chat_groups')
          .select('*')
          .eq('id', rpcGroupId)
          .maybeSingle();

        if (groupData) {
          return { success: true, ...groupData };
        }
        return {
          success: true,
          id: rpcGroupId,
          name: hangoutInfo.title || 'Hangout Group Chat',
          hangout_id: hangoutId,
        };
      }

      // 3. Fallback: resolve authenticated creator ID and create chat group directly
      let effectiveCreator = (creatorId && isValidUUID(creatorId)) ? creatorId : null;
      if (!effectiveCreator) {
        try {
          const authUserRes = await supabase.auth.getUser();
          if (authUserRes?.data?.user?.id && isValidUUID(authUserRes.data.user.id)) {
            effectiveCreator = authUserRes.data.user.id;
          }
        } catch {}
      }

      if (effectiveCreator && isValidUUID(effectiveCreator)) {
        const { data: createdGroup, error: createErr } = await supabase
          .from('chat_groups')
          .insert([
            {
              name: hangoutInfo.title || 'Hangout Group Chat',
              description: hangoutInfo.description || 'Spontaneous meetup coordination',
              creator_id: effectiveCreator,
              hangout_id: hangoutId,
              is_direct: false,
              destination: hangoutInfo.destination || 'Goa',
            },
          ])
          .select()
          .single();

        if (!createErr && createdGroup) {
          await supabase.from('chat_group_members').insert([
            {
              group_id: createdGroup.id,
              user_id: effectiveCreator,
              role: 'admin',
            },
          ]);
          return { success: true, ...createdGroup };
        }
      }

      return {
        success: false,
        error: 'Unable to resolve or create group chat for this hangout.',
        unavailable: true,
      };
    } catch (err) {
      console.warn('Error resolving hangout chat in Supabase:', err);
      return { success: false, error: err.message, unavailable: true };
    }
  }

  // Demo fallback — strictly when Supabase is NOT configured
  const groups = await getStoredGroups();
  const existing = groups.find((g) => g.hangout_id === hangoutId);
  if (existing) return { success: true, ...existing };

  const newGroup = {
    id: `group-hangout-${hangoutId}`,
    name: hangoutInfo.title || 'Hangout Group Chat',
    description: hangoutInfo.description || 'Spontaneous meetup coordination',
    avatar_url: hangoutInfo.avatar_url || 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=500',
    creator_id: creatorId,
    hangout_id: hangoutId,
    trip_id: null,
    is_direct: false,
    destination: hangoutInfo.destination || 'Goa',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    members: (hangoutInfo.members || []).map((m) => ({
      user_id: m.id || m.user_id,
      name: m.name || 'Member',
      avatar_url: m.avatar_url,
      role: m.role || 'member',
      online: true,
    })),
  };

  if (newGroup.members.length === 0) {
    newGroup.members.push({ user_id: creatorId, name: 'Organizer', role: 'admin', online: true });
  }

  groups.unshift(newGroup);
  await AsyncStorage.setItem(CHAT_GROUPS_KEY, JSON.stringify(groups));

  // Seed initial system message
  await sendChatMessage({
    groupId: newGroup.id,
    senderId: 'system',
    senderName: 'MaybeWe Concierge',
    content: `Hangout group chat created for "${newGroup.name}"`,
    messageType: 'system',
  });

  return { success: true, ...newGroup };
}

/**
 * Get or create dedicated group chat for a trip.
 * Guaranteed idempotency: links group to trip via trip_id in public.chat_groups.
 * Sets trip creator as admin and member.
 */
export async function getOrCreateTripChat(tripId, creatorId = 'user-demo-priya', tripInfo = {}) {
  if (!tripId) return { success: false, error: 'Invalid trip identifier.', unavailable: true };

  const groupName = tripInfo.title || `${tripInfo.destination || 'Travel'} Trip Circle`;
  const groupDesc = tripInfo.description || tripInfo.looking_for || `Travel circle for ${tripInfo.destination || 'our journey'}`;
  const avatarUrl = tripInfo.cover_url || tripInfo.cover_image || resolveDestinationImageUri(tripInfo.destination || 'Goa');

  // 1. Supabase Production Path (never silently fall back to local fake group)
  if (isSupabaseConfigured) {
    if (!isValidUUID(tripId)) {
      return { success: false, error: 'Invalid trip identifier.', unavailable: true };
    }

    try {
      // Check if group already exists for this trip (enforce 1 group chat per trip)
      const { data: existingGroup, error: findErr } = await supabase
        .from('chat_groups')
        .select('*')
        .eq('trip_id', tripId)
        .eq('is_direct', false)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (findErr) {
        return { success: false, error: findErr.message || 'Could not look up trip group chat.' };
      }

      // Resolve authenticated creator ID
      let effectiveCreator = (creatorId && isValidUUID(creatorId)) ? creatorId : null;
      if (!effectiveCreator) {
        const authUser = await supabase.auth.getUser();
        if (authUser?.data?.user?.id && isValidUUID(authUser.data.user.id)) {
          effectiveCreator = authUser.data.user.id;
        }
      }

      if (existingGroup && isValidUUID(existingGroup.id)) {
        // Ensure host/creator is a participant without duplicating
        const hostIdToEnsure = existingGroup.creator_id || effectiveCreator;
        if (hostIdToEnsure && isValidUUID(hostIdToEnsure)) {
          const { data: existingMem } = await supabase
            .from('chat_group_members')
            .select('id')
            .eq('group_id', existingGroup.id)
            .eq('user_id', hostIdToEnsure)
            .maybeSingle();

          if (!existingMem) {
            await supabase.from('chat_group_members').insert([
              {
                group_id: existingGroup.id,
                user_id: hostIdToEnsure,
                role: 'admin',
              },
            ]);
          }
        }
        return { success: true, ...existingGroup };
      }

      if (!effectiveCreator || !isValidUUID(effectiveCreator)) {
        return { success: false, error: 'Authenticated host user required to create trip group chat.' };
      }

      const { data: createdGroup, error: createErr } = await supabase
        .from('chat_groups')
        .insert([
          {
            name: groupName,
            description: groupDesc,
            creator_id: effectiveCreator,
            trip_id: tripId,
            is_direct: false,
            avatar_url: avatarUrl,
          },
        ])
        .select()
        .single();

      if (createErr || !createdGroup) {
        // Concurrent creation race: if unique index (23505) fired, fetch the winning group
        if (createErr?.code === '23505') {
          const { data: winner } = await supabase
            .from('chat_groups')
            .select('*')
            .eq('trip_id', tripId)
            .eq('is_direct', false)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
          if (winner && isValidUUID(winner.id)) {
            return { success: true, ...winner };
          }
        }
        return {
          success: false,
          error: createErr?.message || 'Could not create trip group chat.',
        };
      }

      // Add creator as admin
      const { error: memberErr } = await supabase.from('chat_group_members').insert([
        {
          group_id: createdGroup.id,
          user_id: effectiveCreator,
          role: 'admin',
        },
      ]);

      if (memberErr && memberErr.code !== '23505') {
        return {
          success: false,
          error: memberErr.message || 'Group chat created, but failed to add host as participant.',
        };
      }

      // Add system welcome message
      await supabase.from('chat_messages').insert([
        {
          group_id: createdGroup.id,
          sender_id: effectiveCreator,
          content: `🎒 Welcome to "${groupName}"! Let's plan our journey together.`,
          message_type: 'system',
        },
      ]);

      return { success: true, ...createdGroup };
    } catch (err) {
      console.warn('Error resolving trip chat in Supabase:', err);
      return { success: false, error: err?.message || 'Network error creating trip group chat.' };
    }
  }

  // 2. Local Dual-Mode Storage Fallback
  const groups = await getStoredGroups();
  const existing = groups.find((g) => g.trip_id === tripId);
  if (existing) {
    return { success: true, ...existing };
  }

  const newGroup = {
    id: `group-trip-${tripId}`,
    name: groupName,
    description: groupDesc,
    avatar_url: avatarUrl,
    creator_id: creatorId,
    hangout_id: null,
    trip_id: tripId,
    is_direct: false,
    destination: tripInfo.destination || 'Trip',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    members: [
      {
        user_id: creatorId,
        name: tripInfo.creator_name || tripInfo.host?.name || 'Host',
        role: 'admin',
        avatar_url: tripInfo.creator_avatar || tripInfo.host?.avatar || null,
        online: true,
      },
    ],
  };

  groups.unshift(newGroup);
  await AsyncStorage.setItem(CHAT_GROUPS_KEY, JSON.stringify(groups));

  // Seed system message locally
  const msgMap = await getStoredMessagesMap();
  msgMap[newGroup.id] = [
    {
      id: `msg-trip-init-${Date.now()}`,
      group_id: newGroup.id,
      sender_id: creatorId,
      sender_name: 'MaybeWe Concierge',
      content: `🎒 Welcome to "${groupName}"! Let's plan our journey together.`,
      message_type: 'system',
      created_at: new Date().toISOString(),
    },
  ];
  await AsyncStorage.setItem(CHAT_MESSAGES_KEY, JSON.stringify(msgMap));

  return { success: true, ...newGroup };
}

/**
 * Automatically add an accepted user to a trip group chat.
 */
export async function addUserToTripChat(tripId, userId, userInfo = {}) {
  if (!tripId || !userId) return { success: false, error: 'Trip identifier and user ID required.' };

  const memberName = userInfo.name || userInfo.full_name || 'A new traveler';

  // 1. Supabase Production Path
  if (isSupabaseConfigured) {
    if (!isValidUUID(tripId) || !isValidUUID(userId)) {
      return { success: false, error: 'Invalid trip or user identifier.' };
    }

    try {
      let { data: group, error: groupErr } = await supabase
        .from('chat_groups')
        .select('id, name')
        .eq('trip_id', tripId)
        .eq('is_direct', false)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (groupErr) {
        return { success: false, error: groupErr.message || 'Could not fetch trip group chat.' };
      }

      // If group chat was not created yet (e.g. legacy trip), create it now with host as creator
      if (!group && userInfo.host_id && isValidUUID(userInfo.host_id)) {
        const created = await getOrCreateTripChat(tripId, userInfo.host_id, {
          title: userInfo.trip_title,
          destination: userInfo.destination,
        });
        if (created?.success && created.id) {
          group = { id: created.id, name: created.name };
        }
      }

      if (!group) {
        return { success: false, error: 'Trip group chat not found.' };
      }

      // Check existing membership to avoid duplicate rows
      const { data: existingMember, error: checkErr } = await supabase
        .from('chat_group_members')
        .select('id')
        .eq('group_id', group.id)
        .eq('user_id', userId)
        .maybeSingle();

      if (checkErr) {
        return { success: false, error: checkErr.message || 'Could not verify group chat membership.' };
      }

      if (!existingMember) {
        const { error: insertMemErr } = await supabase
          .from('chat_group_members')
          .insert([
            {
              group_id: group.id,
              user_id: userId,
              role: 'member',
            },
          ]);

        if (insertMemErr && insertMemErr.code !== '23505') {
          return {
            success: false,
            error: insertMemErr.message || 'Could not add traveler to trip group chat.',
          };
        }

        // Post system notification message in chat
        await supabase.from('chat_messages').insert([
          {
            group_id: group.id,
            sender_id: userId,
            content: `👋 ${memberName} joined the trip group!`,
            message_type: 'system',
          },
        ]);
      }

      return { success: true, groupId: group.id };
    } catch (err) {
      console.warn('Error adding user to trip chat in Supabase:', err);
      return { success: false, error: err?.message || 'Network error adding traveler to group chat.' };
    }
  }

  // 2. Local Storage Fallback
  const groups = await getStoredGroups();
  const groupIndex = groups.findIndex((g) => g.trip_id === tripId);
  if (groupIndex >= 0) {
    const grp = groups[groupIndex];
    if (!grp.members) grp.members = [];
    const exists = grp.members.some((m) => m.user_id === userId);
    if (!exists) {
      grp.members.push({
        user_id: userId,
        name: memberName,
        role: 'member',
        avatar_url: userInfo.avatar_url || null,
        online: false,
      });
      grp.updated_at = new Date().toISOString();
      groups[groupIndex] = grp;
      await AsyncStorage.setItem(CHAT_GROUPS_KEY, JSON.stringify(groups));

      // Post system message locally
      const msgMap = await getStoredMessagesMap();
      if (!msgMap[grp.id]) msgMap[grp.id] = [];
      msgMap[grp.id].push({
        id: `msg-join-${Date.now()}`,
        group_id: grp.id,
        sender_id: userId,
        sender_name: 'MaybeWe Concierge',
        content: `👋 ${memberName} joined the trip group!`,
        message_type: 'system',
        created_at: new Date().toISOString(),
      });
      await AsyncStorage.setItem(CHAT_MESSAGES_KEY, JSON.stringify(msgMap));
    }
    return { success: true, groupId: grp.id };
  }

  return { success: false, error: 'Trip chat group not found.' };
}

/**
 * Retrieve the chat group linked to a trip.
 */
export async function getTripChatGroup(tripId) {
  if (!tripId) return null;

  if (isSupabaseConfigured && isValidUUID(tripId)) {
    try {
      const { data } = await supabase
        .from('chat_groups')
        .select('*')
        .eq('trip_id', tripId)
        .maybeSingle();
      if (data) return data;
    } catch {}
  }

  const groups = await getStoredGroups();
  return groups.find((g) => g.trip_id === tripId) || null;
}

/**
 * 4. Fetch messages for a conversation
 * Enriches with reactions, reply excerpts, and travel objects
 */
export async function fetchGroupMessages(groupId, { limit = 50, before = null } = {}) {
  // If Supabase is connected with real database UUID
  if (isSupabaseConfigured && groupId && isValidUUID(groupId)) {
    try {
      let query = supabase
        .from('chat_messages')
        .select(`
          id,
          group_id,
          sender_id,
          content,
          message_type,
          shared_place_id,
          shared_trip_id,
          shared_activity_id,
          shared_hangout_id,
          attachment_url,
          reply_to_id,
          metadata,
          created_at,
          sender:users!chat_messages_sender_id_fkey(id, name, avatar_url, verification_status)
        `)
        .eq('group_id', groupId)
        .order('created_at', { ascending: true })
        .limit(limit);

      if (before) {
        query = query.lt('created_at', before);
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        return data.map((m) => ({
          ...m,
          sender_name: m.sender?.name || 'Traveler',
          sender_avatar: m.sender?.avatar_url,
          attachment_url: m.attachment_url || m.media_url || null,
          media_url: m.media_url || m.attachment_url || null,
        }));
      }
      return [];
    } catch (err) {
      console.warn('Supabase fetchGroupMessages fallback to local:', err);
      return [];
    }
  }

  // Local / Demo mode fallback — strictly when Supabase is NOT configured
  const messagesMap = await getStoredMessagesMap();
  const reactions = await getStoredReactions();

  const groupMsgs = messagesMap[groupId] || [];

  // Enrich with reactions and reply excerpts
  const enriched = groupMsgs.map((msg) => {
    // Collect reactions for this message
    const msgReactions = reactions.filter((r) => r.message_id === msg.id);
    const reactionCounts = {};
    msgReactions.forEach((r) => {
      if (!reactionCounts[r.reaction]) {
        reactionCounts[r.reaction] = { reaction: r.reaction, count: 0, users: [] };
      }
      reactionCounts[r.reaction].count += 1;
      reactionCounts[r.reaction].users.push(r.user_id);
    });

    // Lookup reply preview if reply_to_id
    let replyPreview = null;
    if (msg.reply_to_id) {
      const parent = groupMsgs.find((m) => m.id === msg.reply_to_id);
      if (parent) {
        replyPreview = {
          id: parent.id,
          sender_name: parent.sender_name || 'Traveler',
          content: parent.content,
          message_type: parent.message_type,
        };
      }
    }

    return {
      ...msg,
      reactions: Object.values(reactionCounts),
      reply_to: replyPreview,
    };
  });

  return enriched;
}

/**
 * 5. Send a chat message (text, media, place, trip, activity, hangout, or reply)
 */
export async function sendChatMessage({
  groupId,
  senderId = 'user-demo-priya',
  senderName = 'Priya Sharma',
  senderAvatar = null,
  content = '',
  messageType = 'text',
  replyToId = null,
  sharedPlaceId = null,
  sharedTripId = null,
  sharedActivity = null,
  sharedHangoutId = null,
  attachmentUrl = null,
  metadata = {},
}) {
  if (!content.trim() && !sharedPlaceId && !sharedTripId && !sharedActivity && !sharedHangoutId && !attachmentUrl) {
    return null;
  }

  // Enrich travel metadata if applicable
  const resolvedMetadata = { ...metadata };

  if (sharedPlaceId) {
    resolvedMetadata.place_id = sharedPlaceId;
    const place = getPlaceById(sharedPlaceId) || (typeof getAllPlaces === 'function' ? getAllPlaces().find((p) => p.id.includes(sharedPlaceId) || p.slug?.includes(sharedPlaceId)) : null);
    if (place) {
      resolvedMetadata.place_name = resolvedMetadata.place_name || place.name;
      resolvedMetadata.destination = resolvedMetadata.destination || place.destination;
      resolvedMetadata.category = resolvedMetadata.category || place.category;
      resolvedMetadata.rating = resolvedMetadata.rating || place.rating;
      resolvedMetadata.image_url = resolvedMetadata.image_url || place.image_url;
      resolvedMetadata.tier = resolvedMetadata.tier || place.tier;
    } else {
      resolvedMetadata.place_name = resolvedMetadata.place_name || 'Curated Place';
      resolvedMetadata.destination = resolvedMetadata.destination || 'India';
      resolvedMetadata.category = resolvedMetadata.category || 'Spot';
      resolvedMetadata.rating = resolvedMetadata.rating || 4.8;
      resolvedMetadata.image_url = resolvedMetadata.image_url || 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=800';
    }
  }

  if (sharedTripId) {
    resolvedMetadata.trip_id = sharedTripId;
    const trip = await getTripById(sharedTripId);
    if (trip) {
      resolvedMetadata.trip_name = resolvedMetadata.trip_name || trip.title;
      resolvedMetadata.destination = resolvedMetadata.destination || trip.destination;
      resolvedMetadata.dates = resolvedMetadata.dates || `${trip.start_date || 'Upcoming'} — ${trip.end_date || 'Return'}`;
      resolvedMetadata.cover_image = resolvedMetadata.cover_image || trip.cover_image;
    } else {
      resolvedMetadata.trip_name = resolvedMetadata.trip_name || 'Curated Trip';
      resolvedMetadata.destination = resolvedMetadata.destination || 'India';
      resolvedMetadata.dates = resolvedMetadata.dates || 'Upcoming Journey';
      resolvedMetadata.cover_image = resolvedMetadata.cover_image || 'https://images.unsplash.com/photo-1477587458883-47145ed94245?w=800';
    }
  }

  if (sharedHangoutId) {
    resolvedMetadata.hangout_id = sharedHangoutId;
    resolvedMetadata.title = resolvedMetadata.title || 'Spontaneous Meetup';
    resolvedMetadata.destination = resolvedMetadata.destination || 'India';
    resolvedMetadata.status = resolvedMetadata.status || 'planning';
  }

  if (sharedActivity) {
    resolvedMetadata.activity = sharedActivity;
  }

  const newMsg = {
    id: `msg-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    group_id: groupId,
    sender_id: senderId,
    sender_name: senderName,
    sender_avatar: senderAvatar,
    content: content.trim(),
    message_type: messageType,
    reply_to_id: replyToId,
    shared_place_id: sharedPlaceId,
    shared_trip_id: sharedTripId,
    shared_activity_id: sharedActivity?.id || null,
    shared_hangout_id: sharedHangoutId,
    attachment_url: attachmentUrl,
    metadata: resolvedMetadata,
    created_at: new Date().toISOString(),
  };

  // Safety Barrier: Check if communication in direct chat is blocked
  try {
    if (isSupabaseConfigured && isValidUUID(groupId) && isValidUUID(senderId)) {
      const { data: grp } = await supabase
        .from('chat_groups')
        .select('is_direct')
        .eq('id', groupId)
        .maybeSingle();

      if (grp?.is_direct) {
        const { data: otherMem } = await supabase
          .from('chat_group_members')
          .select('user_id')
          .eq('group_id', groupId)
          .neq('user_id', senderId)
          .limit(1)
          .maybeSingle();

        if (otherMem?.user_id) {
          const blocked = await isUserBlocked(senderId, otherMem.user_id);
          if (blocked) {
            return {
              success: false,
              error: 'Cannot send message. Communication with this traveler is restricted.',
            };
          }
        }
      }
    } else {
      const groups = await getStoredGroups();
      const group = groups.find((g) => g.id === groupId);
      if (group?.is_direct && Array.isArray(group.members)) {
        const other = group.members.find((m) => m.user_id !== senderId);
        if (other?.user_id) {
          const blocked = await isUserBlocked(senderId, other.user_id);
          if (blocked) {
            return {
              success: false,
              error: 'Cannot send message. Communication with this traveler is restricted.',
            };
          }
        }
      }
    }
  } catch (blockErr) {
    console.warn('Error verifying block status in sendChatMessage:', blockErr);
  }

  // If Supabase is connected with real database UUIDs
  if (isSupabaseConfigured && senderId && senderId !== 'system' && isValidUUID(groupId) && isValidUUID(senderId)) {

    // 1. Upload local attachment to 'chat-media' bucket pre-flight to prevent broken image messages
    let uploadedStoragePath = null;
    if (attachmentUrl && isLocalMediaUri(attachmentUrl)) {
      const uploadRes = await uploadMedia({
        uri: attachmentUrl,
        bucket: CANONICAL_BUCKETS.CHAT_MEDIA,
        userId: senderId,
        channelId: groupId,
        prefix: 'chat',
      });
      if (!uploadRes.success) {
        return {
          success: false,
          error: `Failed to upload photo attachment: ${uploadRes.error}`,
        };
      }
      attachmentUrl = uploadRes.url;
      newMsg.attachment_url = uploadRes.url;
      uploadedStoragePath = uploadRes.path;
    }

    // Guard: Remote database must never store local file:// paths
    if (newMsg.attachment_url && isLocalMediaUri(newMsg.attachment_url)) {
      return {
        success: false,
        error: 'Local device file paths cannot be persisted to remote chat history.',
      };
    }

    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .insert([
          {
            group_id: groupId,
            sender_id: senderId,
            content: newMsg.content,
            message_type: newMsg.message_type,
            reply_to_id: isValidUUID(newMsg.reply_to_id) ? newMsg.reply_to_id : null,
            shared_place_id: isValidUUID(newMsg.shared_place_id) ? newMsg.shared_place_id : null,
            shared_trip_id: isValidUUID(newMsg.shared_trip_id) ? newMsg.shared_trip_id : null,
            shared_hangout_id: isValidUUID(newMsg.shared_hangout_id) ? newMsg.shared_hangout_id : null,
            attachment_url: newMsg.attachment_url,
            metadata: newMsg.metadata,
          },
        ])
        .select()
        .single();

      if (!error && data) {
        newMsg.id = data.id;

        // Cache to local message store for offline view
        try {
          const messagesMap = await getStoredMessagesMap();
          if (!messagesMap[groupId]) messagesMap[groupId] = [];
          messagesMap[groupId].push(newMsg);
          await AsyncStorage.setItem(CHAT_MESSAGES_KEY, JSON.stringify(messagesMap));

          // Update group updated_at
          const groups = await getStoredGroups();
          const groupIdx = groups.findIndex((g) => g.id === groupId);
          if (groupIdx !== -1) {
            groups[groupIdx].updated_at = newMsg.created_at;
            await AsyncStorage.setItem(CHAT_GROUPS_KEY, JSON.stringify(groups));
          }
        } catch {}

        // Dispatch notification for non-system messages to real group members
        try {
          if (isSupabaseConfigured && isValidUUID(groupId)) {
            const { data: memberRows } = await supabase
              .from('chat_group_members')
              .select('user_id')
              .eq('group_id', groupId)
              .neq('user_id', senderId);

            if (memberRows && memberRows.length > 0) {
              const groups = await getStoredGroups();
              const groupIdx = groups.findIndex((g) => g.id === groupId);
              const groupName = groupIdx !== -1 ? groups[groupIdx]?.name : 'Chat Circle';

              for (const member of memberRows) {
                if (member.user_id && isValidUUID(member.user_id)) {
                  await logNotificationEvent({
                    userId: member.user_id,
                    actorId: senderId,
                    type: replyToId ? 'chat_reply' : 'chat_message',
                    entityId: newMsg.id,
                    title: `New message in ${groupName}`,
                    message: newMsg.content?.slice(0, 100) || 'Sent a new message.',
                    data: {
                      group_id: groupId,
                      group_name: groupName,
                      sender_name: senderName,
                      message_type: messageType,
                    },
                  });
                }
              }
            }
          }
        } catch (notifErr) {
          console.warn('Group chat notification dispatch error:', notifErr);
        }

        return { success: true, data: newMsg, ...newMsg };
      }

      if (error) {
        console.warn('Supabase sendChatMessage error:', error);

        // Orphan cleanup: delete uploaded media if message insertion failed
        if (uploadedStoragePath) {
          try {
            await deleteMedia({
              bucket: CANONICAL_BUCKETS.CHAT_MEDIA,
              path: uploadedStoragePath,
              userId: senderId,
            });
          } catch (cleanupErr) {
            console.warn('[Storage] Orphan cleanup error in groupChat:', cleanupErr.message);
          }
        }

        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');
        return {
          success: false,
          error: isRls
            ? 'Identity verification is required to send messages.'
            : (error.message || 'Failed to send message.'),
          isVerificationRequired: isRls,
          code: error.code,
        };
      }
    } catch (err) {
      console.warn('Supabase sendChatMessage exception:', err);

      // Orphan cleanup on exception
      if (uploadedStoragePath) {
        try {
          await deleteMedia({
            bucket: CANONICAL_BUCKETS.CHAT_MEDIA,
            path: uploadedStoragePath,
            userId: senderId,
          });
        } catch {}
      }

      return {
        success: false,
        error: err.message || 'Network error sending chat message.',
      };
    }
  }

  // Demo fallback — strictly when Supabase is NOT configured OR system message
  const messagesMap = await getStoredMessagesMap();
  if (!messagesMap[groupId]) messagesMap[groupId] = [];
  messagesMap[groupId].push(newMsg);
  await AsyncStorage.setItem(CHAT_MESSAGES_KEY, JSON.stringify(messagesMap));

  // Update group updated_at
  const groups = await getStoredGroups();
  const groupIdx = groups.findIndex((g) => g.id === groupId);
  if (groupIdx !== -1) {
    groups[groupIdx].updated_at = newMsg.created_at;
    await AsyncStorage.setItem(CHAT_GROUPS_KEY, JSON.stringify(groups));
  }

  // Dispatch notification for non-system messages in demo mode
  if (senderId !== 'system') {
    try {
      await logNotificationEvent({
        userId: 'user-demo-priya',
        actorId: senderId,
        type: replyToId ? 'chat_reply' : 'chat_message',
        entityId: newMsg.id,
        data: {
          group_id: groupId,
          group_name: groups[groupIdx]?.name || 'Chat',
          message_type: messageType,
        },
      });
    } catch (err) {}
  }

  return { success: true, data: newMsg, isDemo: true, ...newMsg };
}

/**
 * 6. Delete a message
 * Enforces ownership authorization: only sender can delete own message
 */
export async function deleteChatMessage(messageId, userId = 'user-demo-priya') {
  let supabaseDeleted = false;
  if (isSupabaseConfigured && userId) {
    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .delete()
        .eq('id', messageId)
        .eq('sender_id', userId)
        .select();

      if (error) {
        console.warn('Supabase deleteChatMessage error:', error);
        throw new Error(error.message || 'Failed to delete message from server.');
      }
      supabaseDeleted = true;
    } catch (err) {
      if (err.message?.includes('Failed to delete')) throw err;
      console.warn('Supabase delete exception:', err);
    }
  }

  const messagesMap = await getStoredMessagesMap();
  let targetGroupId = null;
  let targetMsg = null;

  for (const [gid, msgs] of Object.entries(messagesMap)) {
    const found = msgs.find((m) => m.id === messageId);
    if (found) {
      targetGroupId = gid;
      targetMsg = found;
      break;
    }
  }

  if (targetMsg) {
    // Authorization check
    if (targetMsg.sender_id !== userId) {
      throw new Error('Unauthorized: You can only delete your own messages');
    }

    // Remove message or mask content
    messagesMap[targetGroupId] = messagesMap[targetGroupId].filter((m) => m.id !== messageId);
    await AsyncStorage.setItem(CHAT_MESSAGES_KEY, JSON.stringify(messagesMap));
  } else if (!supabaseDeleted && !isSupabaseConfigured) {
    throw new Error('Message not found');
  }

  return { success: true, deleted_id: messageId };
}

/**
 * 7. Toggle message reaction
 * Restrained set: ❤️, 👍, 😂, 🔥, ✈️, 📍
 * Duplicate prevention: toggles off if user already reacted with this emoji
 */
export async function toggleMessageReaction(messageId, userId, reaction) {
  if (!ALLOWED_REACTIONS.includes(reaction)) {
    throw new Error(`Invalid reaction. Allowed: ${ALLOWED_REACTIONS.join(', ')}`);
  }

  const reactions = await getStoredReactions();
  const existingIdx = reactions.findIndex(
    (r) => r.message_id === messageId && r.user_id === userId && r.reaction === reaction
  );

  let action = 'added';
  if (existingIdx !== -1) {
    // Remove own reaction
    reactions.splice(existingIdx, 1);
    action = 'removed';
  } else {
    // Add reaction
    reactions.push({
      id: `react-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      message_id: messageId,
      user_id: userId,
      reaction,
      created_at: new Date().toISOString(),
    });
    action = 'added';
  }

  await AsyncStorage.setItem(CHAT_REACTIONS_KEY, JSON.stringify(reactions));

  if (isSupabaseConfigured && userId) {
    try {
      if (action === 'added') {
        await supabase.from('chat_message_reactions').insert([
          { message_id: messageId, user_id: userId, reaction }
        ]);
      } else {
        await supabase.from('chat_message_reactions').delete()
          .eq('message_id', messageId)
          .eq('user_id', userId)
          .eq('reaction', reaction);
      }
    } catch (err) {
      console.warn('Supabase toggle reaction error:', err);
    }
  }

  // Return updated reactions for this message
  const msgReactions = reactions.filter((r) => r.message_id === messageId);
  return { action, reactions: msgReactions };
}

/**
 * 8. Mark a conversation as read
 * Resets unread counter by updating user watermark locally and remotely
 */
export async function markConversationRead(groupId, userId = 'user-demo-priya') {
  if (!groupId) return { success: false };
  const nowIso = new Date().toISOString();

  // 1. Instantly persist local read cursor for zero-lag UI update
  const reads = await getStoredReads();
  reads[`${groupId}_${userId}`] = nowIso;
  await saveStoredReads(reads);

  // 2. Persist to Supabase if configured and user is authenticated
  if (isSupabaseConfigured && userId) {
    try {
      // Primary: Direct row update to chat_group_members table
      const { error: updateErr } = await supabase
        .from('chat_group_members')
        .update({ last_read_at: nowIso })
        .eq('group_id', groupId)
        .eq('user_id', userId);

      if (updateErr) {
        console.warn('Direct chat_group_members last_read_at update note:', updateErr.message);
      }

      // Secondary: Call RPC if server function exists
      try {
        await supabase.rpc('mark_chat_group_read', { p_group_id: groupId });
      } catch (rpcErr) {}
    } catch (err) {
      console.warn('Error marking conversation read in Supabase:', err);
    }
  }

  return { success: true, read_at: nowIso };
}

/**
 * 9. Search conversations and messages
 * Supports message content, tagged destinations, and shared place names
 */
export async function searchConversations(userId, queryText = '') {
  if (!queryText || !queryText.trim()) {
    return fetchConversations(userId);
  }

  const query = queryText.toLowerCase().trim();
  const allConversations = await fetchConversations(userId);
  const messagesMap = await getStoredMessagesMap();

  return allConversations.filter((c) => {
    // Match conversation name or destination
    if (c.name.toLowerCase().includes(query)) return true;
    if (c.destination?.toLowerCase().includes(query)) return true;

    // Match messages inside conversation
    const msgs = messagesMap[c.id] || [];
    return msgs.some((m) => {
      if (m.content && m.content.toLowerCase().includes(query)) return true;
      if (m.metadata?.place_name && m.metadata.place_name.toLowerCase().includes(query)) return true;
      if (m.metadata?.trip_name && m.metadata.trip_name.toLowerCase().includes(query)) return true;
      return false;
    });
  });
}

// Global registry for active group subscriptions to prevent duplicate channels and callback-after-subscribe errors
const activeGroupSubscriptions = new Map();

/**
 * 10. Realtime Subscription Lifecycle
 * Safely manages Supabase Realtime channel subscription with unmount cleanup.
 * Guarantees all postgres_changes listeners are attached BEFORE calling .subscribe().
 */
export function subscribeToChatGroup(groupId, { onNewMessage, onReaction, onRead, onMemberChange } = {}) {
  if (!groupId) return () => {};

  if (isSupabaseConfigured && isValidUUID(groupId)) {
    const listenerCallbacks = { onNewMessage, onReaction, onRead, onMemberChange };

    // 1. If an active subscription already exists for this groupId, register listener and reuse channel
    let subEntry = activeGroupSubscriptions.get(groupId);
    if (subEntry) {
      subEntry.listeners.add(listenerCallbacks);
      return () => {
        subEntry.listeners.delete(listenerCallbacks);
        if (subEntry.listeners.size === 0) {
          activeGroupSubscriptions.delete(groupId);
          try {
            supabase.removeChannel(subEntry.channel);
          } catch (err) {}
        }
      };
    }

    // 2. Safely clean up any stale/lingering channels for this groupId in Supabase client cache
    try {
      const existingChannels = supabase.getChannels().filter(
        (c) => c.topic === `realtime:group_chat_${groupId}` || c.topic.startsWith(`realtime:group_chat_${groupId}_`)
      );
      for (const ch of existingChannels) {
        supabase.removeChannel(ch);
      }
    } catch (e) {}

    // 3. Create fresh subscription entry
    const listeners = new Set();
    listeners.add(listenerCallbacks);

    const channelName = `group_chat_${groupId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `group_id=eq.${groupId}`,
        },
        (payload) => {
          if (payload?.new) {
            listeners.forEach((l) => {
              try {
                l.onNewMessage?.(payload.new);
              } catch (err) {}
            });
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_message_reactions',
        },
        (payload) => {
          listeners.forEach((l) => {
            try {
              l.onReaction?.(payload);
            } catch (err) {}
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'chat_group_members',
          filter: `group_id=eq.${groupId}`,
        },
        (payload) => {
          if (payload?.new) {
            listeners.forEach((l) => {
              try {
                l.onMemberChange?.(payload.new);
              } catch (err) {}
            });
          }
        }
      )
      .subscribe((status, err) => {
        if (err) {
          console.warn(`Supabase Realtime subscription error for group ${groupId}:`, err);
        }
      });

    subEntry = { channel, listeners };
    activeGroupSubscriptions.set(groupId, subEntry);

    return () => {
      listeners.delete(listenerCallbacks);
      if (listeners.size === 0) {
        activeGroupSubscriptions.delete(groupId);
        try {
          supabase.removeChannel(channel);
        } catch (err) {}
      }
    };
  }

  // Safe no-op cleanup in offline/demo mode
  return () => {};
}

/**
 * 11. Post Hangout System Event
 * Dispatches informational system announcements to the group chat
 */
export async function sendHangoutSystemEvent(hangoutId, eventType, eventData = {}) {
  const groups = await getStoredGroups();
  const group = groups.find((g) => g.hangout_id === hangoutId);
  if (!group) return null;

  let messageText = 'Hangout updated.';
  switch (eventType) {
    case 'created':
      messageText = `${eventData.organizer_name || 'Organizer'} created the hangout "${eventData.title || group.name}"`;
      break;
    case 'member_joined':
      messageText = `${eventData.member_name || 'A traveler'} joined the hangout circle`;
      break;
    case 'suggestion_added':
      messageText = `New place suggested: ${eventData.place_name || 'A scenic spot'}`;
      break;
    case 'voting_opened':
      messageText = 'Voting is now open for suggested places';
      break;
    case 'plan_finalized':
      messageText = `Hangout confirmed! Destination: ${eventData.place_name || 'Selected Place'} at ${eventData.time || '17:30'}`;
      break;
    default:
      messageText = eventData.text || 'Hangout activity updated';
  }

  return sendChatMessage({
    groupId: group.id,
    senderId: 'system',
    senderName: 'MaybeWe Concierge',
    content: messageText,
    messageType: 'system',
    sharedHangoutId: hangoutId,
  });
}
