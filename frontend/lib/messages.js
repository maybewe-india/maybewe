import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { DEMO_CHAT_MESSAGES } from './demoData.js';
import { uploadMedia, isLocalMediaUri, deleteMedia, CANONICAL_BUCKETS } from './storage.js';

const CHAT_STORAGE_PREFIX = '@solo_traveler_chat_';

/**
 * Loads messages for a given match ID
 */
export async function getMessages(matchId) {
  if (isSupabaseConfigured) {
    if (!matchId || !isValidUUID(matchId)) {
      return [];
    }

    try {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('match_id', matchId)
        .order('created_at', { ascending: true });

      if (!error && Array.isArray(data)) {
        return data.map((m) => ({
          ...m,
          attachment_url: m.attachment_url || m.media_url || null,
          media_url: m.media_url || m.attachment_url || null,
        }));
      }
    } catch (err) {
      console.warn('Error fetching Supabase messages:', err);
    }

    // In production mode, if fetch fails, only read cached real messages
    try {
      const key = `${CHAT_STORAGE_PREFIX}${matchId}`;
      const stored = await AsyncStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.map((m) => ({
            ...m,
            attachment_url: m.attachment_url || m.media_url || null,
            media_url: m.media_url || m.attachment_url || null,
          }));
        }
      }
    } catch {}

    return [];
  }

  // Demo fallback — strictly when Supabase is NOT configured
  try {
    const key = `${CHAT_STORAGE_PREFIX}${matchId}`;
    const stored = await AsyncStorage.getItem(key);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        return parsed.map((m) => ({
          ...m,
          attachment_url: m.attachment_url || m.media_url || null,
          media_url: m.media_url || m.attachment_url || null,
        }));
      }
    }
  } catch {}

  // Fallback to demo messages
  const initial = DEMO_CHAT_MESSAGES[matchId] || [];
  return initial.map((m) => ({
    ...m,
    attachment_url: m.attachment_url || m.media_url || null,
    media_url: m.media_url || m.attachment_url || null,
  }));
}

/**
 * Sends a message in a match conversation with photo sharing support
 */
export async function sendMessage({
  matchId,
  senderId,
  content = '',
  mediaUrl = null,
  attachmentUrl = null,
  metadata = {},
}) {
  const targetPhoto = attachmentUrl || mediaUrl;
  const trimmed = typeof content === 'string' ? content.trim() : '';

  if (!trimmed && !targetPhoto) return null;

  let finalMediaUrl = targetPhoto;
  let uploadedStoragePath = null;

  if (isSupabaseConfigured) {
    if (!matchId || !isValidUUID(matchId) || !senderId || !isValidUUID(senderId)) {
      return {
        success: false,
        error: 'Cannot send message with invalid match or sender in production.',
      };
    }

    // 1. Upload local photo attachment to 'chat-media' bucket pre-flight
    if (targetPhoto && isLocalMediaUri(targetPhoto)) {
      const uploadRes = await uploadMedia({
        uri: targetPhoto,
        bucket: CANONICAL_BUCKETS.CHAT_MEDIA,
        userId: senderId,
        channelId: matchId,
        prefix: 'match_chat',
      });

      if (!uploadRes.success) {
        return {
          success: false,
          error: `Failed to upload photo attachment: ${uploadRes.error}`,
        };
      }

      finalMediaUrl = uploadRes.url;
      uploadedStoragePath = uploadRes.path;
    }

    // Guard: Remote database must never store local file:// paths
    if (finalMediaUrl && isLocalMediaUri(finalMediaUrl)) {
      return {
        success: false,
        error: 'Local device file paths cannot be persisted to remote chat history.',
      };
    }

    try {
      const insertPayload = {
        match_id: matchId,
        sender_id: senderId,
        content: trimmed || (finalMediaUrl ? 'Shared a travel photograph' : ''),
        media_url: finalMediaUrl || null,
        metadata: metadata || {},
      };

      const { data, error } = await supabase
        .from('messages')
        .insert([insertPayload])
        .select()
        .single();

      if (!error && data) {
        const enriched = {
          ...data,
          attachment_url: data.media_url || null,
          media_url: data.media_url || null,
        };

        // Cache message locally for offline view
        try {
          const key = `${CHAT_STORAGE_PREFIX}${matchId}`;
          const current = await getMessages(matchId);
          const updated = [...current, enriched];
          await AsyncStorage.setItem(key, JSON.stringify(updated));
        } catch {}

        return { success: true, data: enriched };
      }

      if (error) {
        console.warn('Supabase sendMessage error:', error);

        // Orphan cleanup: if media was uploaded to storage but message failed, delete uploaded file
        if (uploadedStoragePath) {
          try {
            await deleteMedia({
              bucket: CANONICAL_BUCKETS.CHAT_MEDIA,
              path: uploadedStoragePath,
              userId: senderId,
            });
          } catch (cleanupErr) {
            console.warn('[Storage] Orphan cleanup error:', cleanupErr.message);
          }
        }

        const isRls =
          error.code === '42501' ||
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
      console.warn('Error sending Supabase message:', err);

      // Orphan cleanup on network exception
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
        error: err.message || 'Network error sending message.',
      };
    }
  }

  // Demo fallback — strictly when Supabase is NOT configured
  const newMsg = {
    id: `msg-${Date.now()}`,
    match_id: matchId,
    sender_id: senderId,
    content: trimmed || (finalMediaUrl ? 'Shared a travel photograph' : ''),
    media_url: finalMediaUrl || null,
    attachment_url: finalMediaUrl || null,
    metadata: metadata || {},
    created_at: new Date().toISOString(),
  };

  try {
    const key = `${CHAT_STORAGE_PREFIX}${matchId}`;
    const current = await getMessages(matchId);
    const updated = [...current, newMsg];
    await AsyncStorage.setItem(key, JSON.stringify(updated));
  } catch (err) {
    console.warn('Error saving demo message:', err);
  }

  return { success: true, data: newMsg, isDemo: true };
}

// Global registry for active match subscriptions to prevent duplicate channels and callback-after-subscribe errors
const activeMatchSubscriptions = new Map();

/**
 * Subscribes to realtime messages for a match.
 * Fixes Supabase Realtime channel lifecycle:
 * 1. Guarantees all postgres_changes listeners are attached BEFORE calling .subscribe().
 * 2. Reuses active subscription channels across React effect re-renders without duplicate listeners.
 * 3. Uses uniquely identifiable session channels to prevent collisions with lingering/unsubscribing channels.
 * 4. Cleans up and unsubscribes channels properly when all listeners unmount.
 */
export function subscribeToMessages(matchId, onNewMessage) {
  if (!matchId) return () => {};

  if (isSupabaseConfigured && isValidUUID(matchId)) {
    // 1. If an active subscription already exists for this matchId, register listener and reuse channel
    let subEntry = activeMatchSubscriptions.get(matchId);

    if (subEntry) {
      if (onNewMessage) {
        subEntry.listeners.add(onNewMessage);
      }
      return () => {
        if (onNewMessage) {
          subEntry.listeners.delete(onNewMessage);
        }
        if (subEntry.listeners.size === 0) {
          activeMatchSubscriptions.delete(matchId);
          try {
            supabase.removeChannel(subEntry.channel);
          } catch (err) {
            console.warn('Error removing realtime channel:', err);
          }
        }
      };
    }

    // 2. Safely clean up any stale/lingering channels for this matchId in Supabase client cache
    try {
      const existingChannels = supabase.getChannels().filter(
        (c) => c.topic === `realtime:chat_${matchId}` || c.topic.startsWith(`realtime:chat_${matchId}_`)
      );
      for (const ch of existingChannels) {
        supabase.removeChannel(ch);
      }
    } catch (e) {}

    // 3. Create fresh subscription entry
    const listeners = new Set();
    if (onNewMessage) {
      listeners.add(onNewMessage);
    }

    // Unique channel session identifier guarantees RealtimeClient creates a fresh, unjoined channel instance
    const channelName = `chat_${matchId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    // Attach all postgres_changes listeners BEFORE calling .subscribe()
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `match_id=eq.${matchId}`,
        },
        (payload) => {
          if (payload?.new) {
            const enriched = {
              ...payload.new,
              attachment_url: payload.new.attachment_url || payload.new.media_url || null,
              media_url: payload.new.media_url || payload.new.attachment_url || null,
            };
            listeners.forEach((callback) => {
              try {
                callback(enriched);
              } catch (cbErr) {
                console.warn('Error in realtime message callback:', cbErr);
              }
            });
          }
        }
      )
      .subscribe((status, err) => {
        if (err) {
          console.warn(`Supabase Realtime subscription error for match ${matchId}:`, err);
        }
      });

    subEntry = { channel, listeners };
    activeMatchSubscriptions.set(matchId, subEntry);

    return () => {
      if (onNewMessage) {
        listeners.delete(onNewMessage);
      }
      if (listeners.size === 0) {
        activeMatchSubscriptions.delete(matchId);
        try {
          supabase.removeChannel(channel);
        } catch (err) {
          console.warn('Error removing realtime channel on unmount:', err);
        }
      }
    };
  }

  // In demo mode, no persistent socket needed
  return () => {};
}

export default {
  getMessages,
  sendMessage,
  subscribeToMessages,
};
