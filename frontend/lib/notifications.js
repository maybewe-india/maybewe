// ============================================================================
// MAYBEWE NOTIFICATIONS SERVICE (lib/notifications.js)
// In-app notifications lifecycle, Supabase persistence, Realtime updates,
// per-user storage isolation, and concurrency protection.
// Note: Push notifications (APNs/FCM) are NOT implemented in this release;
// all notifications are in-app database-driven and Realtime-backed.
// Zero TypeScript, Pure JavaScript
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { getUserNotificationPreferences } from './privacySettings.js';

// User-scoped storage key generator
const getStorageKey = (userId) => `@maybewe_app_notifications_${userId || 'guest'}`;

// In-memory concurrency locks per storage key to eliminate read-modify-write race conditions
const storageLocks = new Map();

async function withStorageLock(userId, fn) {
  const key = getStorageKey(userId);
  const prevLock = storageLocks.get(key) || Promise.resolve();

  const newLock = prevLock
    .then(async () => {
      try {
        return await fn();
      } catch (e) {
        console.warn('Storage lock operation error:', e);
        throw e;
      }
    })
    .catch((err) => {
      console.warn('Previous storage lock failed, continuing chain:', err);
      return fn();
    });

  storageLocks.set(key, newLock.catch(() => {}));
  return newLock;
}

export const NOTIFICATION_CATEGORIES = {
  CHAT_MESSAGE: 'chat_message',
  NEW_MESSAGE: 'new_message',
  CHAT_REPLY: 'chat_reply',
  CHAT_MENTION: 'chat_mention',
  CHAT_INVITE: 'chat_invite',
  MATCH_REQUEST: 'match_request',
  CONNECTION_ACCEPTED: 'connection_accepted',
  HANGOUT_INVITATION: 'hangout_invitation',
  HANGOUT_INVITE: 'hangout_invite',
  HANGOUT_JOIN: 'hangout_join',
  HANGOUT_VOTE: 'hangout_vote',
  HANGOUT_FINALIZED: 'hangout_finalized',
  HANGOUT_SCHEDULE_UPDATE: 'hangout_schedule_update',
  PLACE_SUGGESTION: 'place_suggestion',
  TRIP_COLLABORATION: 'trip_collaboration',
  TRIP_SHARE: 'trip_share',
  POST_INTERACTION: 'post_interaction',
  LIKE: 'like',
  COMMENT: 'comment',
  FOLLOW: 'follow',
  REVIEW_TRUST: 'review_trust',
  LIVE_LOCATION: 'live_location',
};

/**
 * Log a notification event
 * - Enforces valid UUIDs in production
 * - Prevents duplicate notifications (60s suppression window)
 * - Respects notification preferences for delivery while preserving event records
 * - Protects local storage with concurrency locks
 * - Persists to Supabase app_notifications table
 */
export async function logNotificationEvent({
  userId,
  user_id,
  recipient_id,
  actorId = null,
  actor_id = null,
  type,
  entityId = null,
  entity_id = null,
  title = null,
  message = '',
  data = {},
}) {
  const targetUserId = userId || user_id || recipient_id;
  const rawActorId = actorId || actor_id;
  const targetEntityId = entityId || entity_id;

  if (!targetUserId || !type) {
    return { success: false, error: 'Missing targetUserId or type' };
  }

  // Never send an actor-triggered notification to the actor themselves
  const SELF_BLOCKED_TYPES = [
    'trip_join_request',
    'trip_join_accepted',
    'hangout_invitation',
    'match_request',
    'follow',
  ];
  if (rawActorId && targetUserId === rawActorId && SELF_BLOCKED_TYPES.includes(type)) {
    return { success: false, error: 'Cannot send this notification to yourself' };
  }

  // 1. Check user notification preferences for delivery filter
  let isDeliveryMuted = false;
  try {
    const prefs = await getUserNotificationPreferences(targetUserId);
    if (['chat_message', 'new_message', 'chat_reply', 'chat_mention'].includes(type) && !prefs.messages_enabled) {
      isDeliveryMuted = true;
    } else if (['match_request', 'connection_accepted'].includes(type) && !prefs.connections_enabled) {
      isDeliveryMuted = true;
    } else if (['hangout_invitation', 'hangout_invite', 'hangout_join', 'hangout_vote', 'hangout_finalized', 'hangout_schedule_update'].includes(type) && !prefs.hangouts_enabled) {
      isDeliveryMuted = true;
    } else if (['trip_collaboration', 'trip_share', 'trip_join_request', 'trip_join_accepted', 'trip_cancelled', 'place_suggestion'].includes(type) && !prefs.trips_enabled) {
      isDeliveryMuted = true;
    } else if (['post_interaction', 'like', 'comment', 'follow'].includes(type) && !prefs.social_enabled) {
      isDeliveryMuted = true;
    } else if (['review_trust'].includes(type) && !prefs.trust_enabled) {
      isDeliveryMuted = true;
    }
  } catch (prefErr) {
    console.warn('Preference check warning:', prefErr);
  }

  const defaultTitle = title || `${type ? type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, ' ') : 'Travel'} Update`;

  const notification = {
    id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    user_id: targetUserId,
    recipient_id: targetUserId,
    actor_id: rawActorId,
    type,
    entity_id: targetEntityId,
    title: defaultTitle,
    message: message || `New ${type.replace(/_/g, ' ')} update received.`,
    data: {
      ...(data || {}),
      delivery_muted: isDeliveryMuted,
    },
    is_read: false,
    created_at: new Date().toISOString(),
  };

  // 2. Production Persistence Path
  if (isSupabaseConfigured) {
    if (!isValidUUID(targetUserId)) {
      return { success: false, error: 'Cannot log notification for invalid user UUID in production.' };
    }

    // Resolve actor ID: must be valid UUID or null
    let effectiveActorId = null;
    if (rawActorId && isValidUUID(rawActorId)) {
      effectiveActorId = rawActorId;
    }

    const validEntityId = targetEntityId && isValidUUID(targetEntityId) ? targetEntityId : null;

    try {
      // 2a. Duplicate Prevention Check
      // For trip_join_request, prevent duplicate unread notifications for the same (recipient, actor, trip)
      // even across retries or type fallback ('trip_collaboration').
      const isTripJoinReq = type === 'trip_join_request';
      const sixtySecsAgo = new Date(Date.now() - 60000).toISOString();
      let dupQuery = supabase
        .from('app_notifications')
        .select('id, created_at, title, message, type, data')
        .eq('user_id', targetUserId)
        .eq('is_read', false);

      if (isTripJoinReq) {
        dupQuery = dupQuery.in('type', ['trip_join_request', 'trip_collaboration']);
      } else {
        dupQuery = dupQuery.eq('type', type).gt('created_at', sixtySecsAgo);
      }

      if (validEntityId) {
        dupQuery = dupQuery.eq('entity_id', validEntityId);
      }
      if (effectiveActorId) {
        dupQuery = dupQuery.eq('actor_id', effectiveActorId);
      }

      const { data: existingNotifs, error: dupErr } = await dupQuery.limit(1);
      if (!dupErr && existingNotifs && existingNotifs.length > 0) {
        return {
          success: true,
          isDuplicate: true,
          notification: existingNotifs[0],
          deliveryMuted: isDeliveryMuted,
        };
      }

      // 2b. Database Insert (with graceful fallback if migration 31 constraint is not yet applied)
      // IMPORTANT: Cross-user notifications (targetUserId !== effectiveActorId) must NOT chain .select().single(),
      // because app_notifications SELECT RLS only allows reading own rows (auth.uid() = user_id OR recipient_id),
      // so RETURNING * would fail with 42501 RLS violation even when INSERT WITH CHECK passes.
      const isSelfNotification = Boolean(effectiveActorId && targetUserId === effectiveActorId);
      const insertRow = {
        user_id: targetUserId,
        recipient_id: targetUserId,
        actor_id: effectiveActorId,
        type,
        entity_id: validEntityId,
        title: defaultTitle,
        message: notification.message,
        data: {
          ...notification.data,
          sub_type: notification.data?.sub_type || type,
        },
        is_read: false,
      };

      const insertQuery = supabase.from('app_notifications').insert([insertRow]);
      let { data: inserted, error: insertErr } = isSelfNotification
        ? await insertQuery.select().single()
        : await insertQuery;

      // If remote DB has older app_notifications_type_check without trip_join_request / trip_join_accepted / trip_cancelled,
      // fallback to 'trip_collaboration' while preserving data.sub_type so host still receives the real persistent notification.
      if (
        insertErr &&
        insertErr.code === '23514' &&
        ['trip_join_request', 'trip_join_accepted', 'trip_cancelled'].includes(type)
      ) {
        const fallbackQuery = supabase
          .from('app_notifications')
          .insert([{ ...insertRow, type: 'trip_collaboration' }]);
        const fallbackRes = isSelfNotification
          ? await fallbackQuery.select().single()
          : await fallbackQuery;
        inserted = fallbackRes.data;
        insertErr = fallbackRes.error;
        if (!insertErr) {
          notification.type = 'trip_collaboration';
          notification.data = insertRow.data;
        }
      }

      if (insertErr) {
        console.warn('Supabase notification insert error:', insertErr);
        return { success: false, error: insertErr.message, code: insertErr.code };
      }

      if (inserted) {
        notification.id = inserted.id;
        notification.created_at = inserted.created_at;
      }
    } catch (e) {
      console.warn('Failed logging notification in Supabase:', e);
      return { success: false, error: e.message || 'Database error logging notification.' };
    }
  }

  // 3. Local Storage Cache Update under Concurrency Lock
  await withStorageLock(targetUserId, async () => {
    try {
      const storageKey = getStorageKey(targetUserId);
      const raw = await AsyncStorage.getItem(storageKey);
      const list = raw ? JSON.parse(raw) : [];

      // Check local duplicate
      const isLocalDup = list.some(
        (n) =>
          n.user_id === targetUserId &&
          n.type === type &&
          !n.is_read &&
          (n.entity_id === targetEntityId || (!n.entity_id && !targetEntityId)) &&
          (new Date() - new Date(n.created_at) < 60000)
      );

      if (!isLocalDup) {
        const updated = [notification, ...list.slice(0, 99)];
        await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
      }
    } catch (err) {
      console.warn('Failed saving notification locally:', err);
    }
  });

  return { success: true, notification, deliveryMuted: isDeliveryMuted };
}

/**
 * Fetch all notifications for a user
 * In production: strictly queries Supabase; returns empty array if 0 notifications.
 * Never injects phantom concierge starter notifications in production.
 * In demo mode: falls back to getConciergeStarterNotifications if storage is empty.
 */
export async function fetchUserNotifications(userId, limit = 50) {
  if (!userId) return [];

  // Production Path
  if (isSupabaseConfigured) {
    if (!isValidUUID(userId)) return [];

    try {
      const { data, error } = await supabase
        .from('app_notifications')
        .select('*')
        .or(`user_id.eq.${userId},recipient_id.eq.${userId}`)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!error && Array.isArray(data)) {
        // Cache to user-scoped storage under lock
        await withStorageLock(userId, async () => {
          await AsyncStorage.setItem(getStorageKey(userId), JSON.stringify(data));
        });
        return data;
      }

      if (error) {
        console.warn('Supabase fetchUserNotifications error:', error);
      }
    } catch (e) {
      console.warn('Supabase fetchUserNotifications network error:', e);
    }

    // In production, fallback to user-scoped local cache (e.g. offline)
    try {
      const raw = await AsyncStorage.getItem(getStorageKey(userId));
      if (raw) {
        const list = JSON.parse(raw);
        // Clean out any legacy demo seeds from production cache
        const filtered = list.filter((n) => n.user_id === userId && !String(n.id).startsWith('seed-'));
        return filtered;
      }
    } catch (e) {
      console.warn('Local storage fetchUserNotifications error:', e);
    }

    return [];
  }

  // Offline Demo Mode Path
  try {
    const raw = await AsyncStorage.getItem(getStorageKey(userId));
    if (raw) {
      const list = JSON.parse(raw);
      const filtered = list.filter((n) => n.user_id === userId);
      if (filtered.length > 0) return filtered;
    }
  } catch (e) {
    console.warn('Local demo storage fetch error:', e);
  }

  // Generate demo starter notifications strictly for demo mode preview
  const demoSeed = getConciergeStarterNotifications(userId);
  await withStorageLock(userId, async () => {
    await AsyncStorage.setItem(getStorageKey(userId), JSON.stringify(demoSeed));
  });
  return demoSeed;
}

/**
 * Fetch unread notifications count
 * In production: queries exact count from Supabase with local fallback.
 */
export async function getUnreadNotificationsCount(userId) {
  if (!userId) return 0;

  if (isSupabaseConfigured && isValidUUID(userId)) {
    try {
      const { count, error } = await supabase
        .from('app_notifications')
        .select('id', { count: 'exact', head: true })
        .or(`user_id.eq.${userId},recipient_id.eq.${userId}`)
        .eq('is_read', false);

      if (!error && typeof count === 'number') {
        return count;
      }
    } catch {}
  }

  // Local storage fallback
  try {
    const raw = await AsyncStorage.getItem(getStorageKey(userId));
    if (!raw) return 0;
    const list = JSON.parse(raw);
    return list.filter((n) => (n.user_id === userId || n.recipient_id === userId) && !n.is_read).length;
  } catch {
    return 0;
  }
}

/**
 * Mark a single notification as read
 * Strictly enforces that only the recipient (user_id === userId) can update.
 */
export async function markNotificationRead(notificationId, userId) {
  if (!notificationId || !userId) return { success: false, error: 'Missing ID' };

  // Update local storage under concurrency lock
  await withStorageLock(userId, async () => {
    try {
      const storageKey = getStorageKey(userId);
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) {
        const list = JSON.parse(raw);
        const updated = list.map((n) =>
          n.id === notificationId && (n.user_id === userId || n.recipient_id === userId)
            ? { ...n, is_read: true }
            : n
        );
        await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
      }
    } catch (e) {
      console.warn('Error marking notification read locally:', e);
    }
  });

  // Update Supabase in production
  if (isSupabaseConfigured && isValidUUID(userId)) {
    try {
      const { error } = await supabase
        .from('app_notifications')
        .update({ is_read: true })
        .eq('id', notificationId)
        .or(`user_id.eq.${userId},recipient_id.eq.${userId}`);

      if (error) {
        console.warn('Supabase markNotificationRead error:', error);
        return { success: false, error: error.message };
      }
    } catch (e) {
      console.warn('Supabase markNotificationRead network error:', e);
      return { success: false, error: e.message };
    }
  }

  return { success: true };
}

/**
 * Mark all notifications for a user as read
 * Strictly scoped to user_id = userId.
 */
export async function markAllNotificationsRead(userId) {
  if (!userId) return { success: false, error: 'User ID required' };

  // Update local storage under lock
  await withStorageLock(userId, async () => {
    try {
      const storageKey = getStorageKey(userId);
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) {
        const list = JSON.parse(raw);
        const updated = list.map((n) =>
          n.user_id === userId || n.recipient_id === userId ? { ...n, is_read: true } : n
        );
        await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
      }
    } catch (e) {
      console.warn('Error marking all notifications read locally:', e);
    }
  });

  // Update Supabase in production
  if (isSupabaseConfigured && isValidUUID(userId)) {
    try {
      const { error } = await supabase
        .from('app_notifications')
        .update({ is_read: true })
        .or(`user_id.eq.${userId},recipient_id.eq.${userId}`)
        .eq('is_read', false);

      if (error) {
        console.warn('Supabase markAllNotificationsRead error:', error);
        return { success: false, error: error.message };
      }
    } catch (e) {
      console.warn('Supabase markAllNotificationsRead network error:', e);
      return { success: false, error: e.message };
    }
  }

  return { success: true };
}

/**
 * Delete / dismiss an individual notification
 * Strictly verifies ownership (user_id === userId).
 */
export async function deleteNotification(notificationId, userId) {
  if (!notificationId || !userId) return { success: false, error: 'Notification ID and User ID required' };

  // Remove from local storage under lock
  await withStorageLock(userId, async () => {
    try {
      const storageKey = getStorageKey(userId);
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) {
        const list = JSON.parse(raw);
        const filtered = list.filter((n) => !(n.id === notificationId && (n.user_id === userId || n.recipient_id === userId)));
        await AsyncStorage.setItem(storageKey, JSON.stringify(filtered));
      }
    } catch (e) {
      console.warn('Error deleting notification locally:', e);
    }
  });

  // Delete from Supabase in production
  if (isSupabaseConfigured && isValidUUID(userId)) {
    try {
      const { error } = await supabase
        .from('app_notifications')
        .delete()
        .eq('id', notificationId)
        .or(`user_id.eq.${userId},recipient_id.eq.${userId}`);

      if (error) {
        console.warn('Supabase deleteNotification error:', error);
        return { success: false, error: error.message };
      }
    } catch (e) {
      console.warn('Supabase deleteNotification network error:', e);
      return { success: false, error: e.message };
    }
  }

  return { success: true };
}

/**
 * Clear notifications locally for a user
 */
export async function clearNotifications(userId) {
  if (!userId) return { success: false };

  return withStorageLock(userId, async () => {
    try {
      await AsyncStorage.removeItem(getStorageKey(userId));
      return { success: true };
    } catch {
      return { success: false };
    }
  });
}

/**
 * Scoped Realtime subscription for user notifications
 * Must strictly scope to: user_id = auth.uid()
 */
export function subscribeToUserNotifications(userId, onNotificationReceived) {
  if (!userId || !isSupabaseConfigured || !isValidUUID(userId)) {
    return () => {};
  }

  const channelName = `user_notifications:${userId}`;
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'app_notifications',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (payload?.new && onNotificationReceived) {
          onNotificationReceived(payload.new);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'app_notifications',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (payload?.new && onNotificationReceived) {
          onNotificationReceived(payload.new);
        }
      }
    )
    .subscribe();

  return () => {
    try {
      supabase.removeChannel(channel);
    } catch {}
  };
}

// ----------------------------------------------------------------------------
// SPECIFIC ACTION NOTIFICATION GENERATORS
// ----------------------------------------------------------------------------

export async function notifyNewMessage({ recipientId, senderId, senderName, conversationId, messageSnippet }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId: senderId,
    type: 'new_message',
    entityId: conversationId,
    title: `Message from ${senderName}`,
    message: messageSnippet || 'Sent you a new journey message.',
    data: { conversation_id: conversationId, sender_name: senderName, route: `/chat/${conversationId}` },
  });
}

export async function notifyChatReply({ recipientId, senderId, senderName, conversationId, replyText }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId: senderId,
    type: 'chat_reply',
    entityId: conversationId,
    title: `${senderName} replied to your message`,
    message: replyText || 'Replied to you in chat.',
    data: { conversation_id: conversationId, sender_name: senderName, route: `/chat/${conversationId}` },
  });
}

export async function notifyConnectionRequest({ recipientId, senderId, senderName }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId: senderId,
    type: 'match_request',
    title: 'Connection Request',
    message: `${senderName} requested to connect for upcoming travels.`,
    data: { sender_id: senderId, sender_name: senderName, route: '/(tabs)/matches' },
  });
}

export async function notifyConnectionAccepted({ recipientId, partnerId, partnerName }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId: partnerId,
    type: 'connection_accepted',
    title: 'Connection Confirmed',
    message: `${partnerName} accepted your travel connection! Start planning.`,
    data: { partner_id: partnerId, partner_name: partnerName, route: '/(tabs)/matches' },
  });
}

export async function notifyHangoutInvite({ recipientId, organizerId, organizerName, hangoutId, hangoutTitle, destination }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId: organizerId,
    type: 'hangout_invitation',
    entityId: hangoutId,
    title: 'Hangout Invitation',
    message: `${organizerName} invited you to "${hangoutTitle}" in ${destination}.`,
    data: { hangout_id: hangoutId, hangout_title: hangoutTitle, destination },
  });
}

export async function notifyHangoutVote({ recipientId, voterId, voterName, hangoutId, hangoutTitle, placeName }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId: voterId,
    type: 'hangout_vote',
    entityId: hangoutId,
    title: 'New Hangout Vote',
    message: `${voterName} voted for "${placeName}" in ${hangoutTitle}.`,
    data: { hangout_id: hangoutId, hangout_title: hangoutTitle, place_name: placeName },
  });
}

export async function notifyHangoutFinalized({ recipientId, organizerId, organizerName, hangoutId, hangoutTitle, placeName, meetingTime }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId: organizerId,
    type: 'hangout_finalized',
    entityId: hangoutId,
    title: 'Hangout Itinerary Finalized!',
    message: `${organizerName} confirmed plan: ${placeName} at ${meetingTime}.`,
    data: { hangout_id: hangoutId, hangout_title: hangoutTitle },
  });
}

export async function notifyNewFollower({ recipientId, followerId, followerName }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId: followerId,
    type: 'follow',
    title: 'New Follower',
    message: `${followerName} started following your travel stories.`,
    data: { follower_id: followerId, follower_name: followerName, route: '/(tabs)/profile' },
  });
}

export async function notifyPostInteraction({ recipientId, actorId, actorName, postId, interactionType = 'like' }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId,
    type: 'post_interaction',
    entityId: postId,
    title: interactionType === 'like' ? `${actorName} liked your story` : `${actorName} commented on your story`,
    message: interactionType === 'like' ? 'Loved your photographic journey update.' : 'Added thoughts to your journey.',
    data: { post_id: postId, route: '/(tabs)/profile' },
  });
}

export async function notifyTripCollaboration({ recipientId, actorId, actorName, tripId, tripDestination }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId,
    type: 'trip_collaboration',
    entityId: tripId,
    title: 'Trip Collaboration',
    message: `${actorName} shared an itinerary update for ${tripDestination}.`,
    data: { trip_id: tripId, destination: tripDestination, route: '/(tabs)/trips' },
  });
}

export async function notifyTripJoinRequest({
  recipientId,
  requesterId,
  requesterName,
  tripId,
  tripTitle,
  destination = '',
  matchId = null,
}) {
  const destSuffix = destination && !String(tripTitle || '').toLowerCase().includes(String(destination).toLowerCase())
    ? ` (${destination})`
    : '';
  return logNotificationEvent({
    userId: recipientId,
    actorId: requesterId,
    type: 'trip_join_request',
    entityId: tripId,
    title: 'New Trip Join Request 🎒',
    message: `${requesterName} requested to join "${tripTitle}"${destSuffix}.`,
    data: {
      sub_type: 'trip_join_request',
      trip_id: tripId,
      trip_title: tripTitle,
      destination,
      match_id: matchId,
      requester_id: requesterId,
      requester_name: requesterName,
      route: `/trips/${tripId}`,
    },
  });
}

export async function notifyTripJoinAccepted({
  recipientId,
  hostId,
  hostName,
  tripId,
  tripTitle,
  destination = '',
}) {
  return logNotificationEvent({
    userId: recipientId,
    actorId: hostId,
    type: 'trip_join_accepted',
    entityId: tripId,
    title: 'Trip Request Accepted! 🎉',
    message: `${hostName} accepted your request to join "${tripTitle}". Welcome to the travel group!`,
    data: {
      sub_type: 'trip_join_accepted',
      trip_id: tripId,
      trip_title: tripTitle,
      destination,
      host_id: hostId,
      route: `/trips/${tripId}`,
    },
  });
}

export async function notifyTripCancelled({ recipientId, hostId, hostName, tripId, tripTitle, reason }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId: hostId,
    type: 'trip_cancelled',
    entityId: tripId,
    title: 'Trip Cancelled ⚠️',
    message: `The trip "${tripTitle}" has been cancelled by ${hostName}. Reason: ${reason || 'No reason provided'}`,
    data: { trip_id: tripId, trip_title: tripTitle, host_id: hostId, reason, route: '/(tabs)/trips' },
  });
}

export async function notifyPlaceSuggestion({ recipientId, actorId, actorName, placeId, placeName, destination }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId,
    type: 'place_suggestion',
    entityId: placeId,
    title: 'Curated Landmark Shared',
    message: `${actorName} recommended ${placeName} in ${destination}.`,
    data: { place_id: placeId, place_name: placeName, destination, route: '/(tabs)/discovery' },
  });
}

export async function notifyTrustMilestone({ recipientId, actorId = null, title, message, eventType }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId,
    type: 'review_trust',
    title: title || 'Trust Foundation Update',
    message: message || 'Your community traveler trust score was updated.',
    data: { event_type: eventType, route: '/(tabs)/profile' },
  });
}

export async function notifyLiveLocationEvent({ recipientId, actorId, actorName, sessionId, message }) {
  return logNotificationEvent({
    userId: recipientId,
    actorId,
    type: 'live_location',
    entityId: sessionId,
    title: 'Live Travel Presence',
    message: message || `${actorName} started sharing real-time location.`,
    data: { session_id: sessionId, route: `/chat/${sessionId}` },
  });
}

/**
 * Curated concierge seed notifications strictly for offline demo preview.
 * NEVER invoked in production when Supabase is configured.
 */
function getConciergeStarterNotifications(userId) {
  const now = Date.now();
  return [
    {
      id: 'seed-1',
      user_id: userId,
      recipient_id: userId,
      actor_id: 'user-demo-arjun',
      type: 'hangout_invitation',
      entity_id: 'hangout-1',
      title: 'Sunset Meetup Invitation',
      message: 'Arjun Mehta invited you to "Anjuna Golden Hour & Seafood" in Goa.',
      data: {
        hangout_id: 'hangout-1',
        hangout_title: 'Anjuna Golden Hour & Seafood',
        destination: 'Goa',
        actor_name: 'Arjun Mehta',
        avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80',
      },
      is_read: false,
      created_at: new Date(now - 1000 * 60 * 18).toISOString(),
    },
    {
      id: 'seed-2',
      user_id: userId,
      recipient_id: userId,
      actor_id: 'user-demo-maya',
      type: 'place_suggestion',
      entity_id: 'goa-1',
      title: 'Hidden Landmark Recommendation',
      message: 'Maya Patel recommended Chapora Fort Sunset Spot in Goa.',
      data: {
        place_id: 'goa-1',
        place_name: 'Chapora Fort',
        destination: 'Goa',
        actor_name: 'Maya Patel',
        avatar_url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=500&auto=format&fit=crop&q=80',
      },
      is_read: false,
      created_at: new Date(now - 1000 * 60 * 60 * 3).toISOString(),
    },
    {
      id: 'seed-3',
      user_id: userId,
      recipient_id: userId,
      actor_id: 'user-demo-rohan',
      type: 'match_request',
      title: 'New Connection Request',
      message: 'Rohan Verma wants to coordinate for Rajasthan Desert Heritage.',
      data: {
        sender_id: 'user-demo-rohan',
        actor_name: 'Rohan Verma',
        destination: 'Rajasthan',
        avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500&auto=format&fit=crop&q=80',
      },
      is_read: false,
      created_at: new Date(now - 1000 * 60 * 60 * 22).toISOString(),
    },
    {
      id: 'seed-4',
      user_id: userId,
      recipient_id: userId,
      type: 'review_trust',
      title: 'Trust Milestone Achieved',
      message: 'Completed your first verified circle journey in Goa. Trust Score updated to 4.95.',
      data: {
        event_type: 'successful_hangout',
        destination: 'Goa',
      },
      is_read: true,
      created_at: new Date(now - 1000 * 60 * 60 * 48).toISOString(),
    },
  ];
}

export default {
  logNotificationEvent,
  fetchUserNotifications,
  getUnreadNotificationsCount,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  clearNotifications,
  subscribeToUserNotifications,
  NOTIFICATION_CATEGORIES,
};
