// ============================================================================
// MaybeWe — Matches & Connections Service (frontend/lib/matches.js)
// Phase B: Connection Requests, Server RLS Enforcement, Self-Match Guard,
// Duplicate Prevention, Realtime Notifications, and Storage Isolation
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { DEMO_MATCHES } from './demoData.js';
import { notifyConnectionRequest, notifyConnectionAccepted } from './notifications.js';

export const USER_MATCHES_STORAGE_PREFIX = '@maybewe_user_matches_';

/**
 * Loads matches and connection requests for an authenticated user.
 * In production: reads from public.matches joined with user & trip data.
 * Zero demo match leakage for real users.
 */
export async function getMatches(userId) {
  if (isSupabaseConfigured) {
    if (!userId || !isValidUUID(userId)) {
      return [];
    }

    try {
      const fetchPromise = supabase
        .from('matches')
        .select(`
          id,
          status,
          created_at,
          user_a_id,
          user_b_id,
          trip:trips(id, destination, date_from, date_to),
          user_a:users!user_a_id(*),
          user_b:users!user_b_id(*)
        `)
        .or(`user_a_id.eq.${userId},user_b_id.eq.${userId}`)
        .order('created_at', { ascending: false });

      const timeoutPromise = new Promise((resolve) =>
        setTimeout(() => resolve({ error: new Error('Matches query timeout'), data: null }), 4000)
      );

      const { data, error } = await Promise.race([fetchPromise, timeoutPromise]);

      if (!error && Array.isArray(data)) {
        const formatted = data.map((m) => {
          const isSender = m.user_a_id === userId;
          const partner = isSender ? m.user_b : m.user_a;
          return {
            id: m.id,
            status: m.status,
            user_a_id: m.user_a_id,
            user_b_id: m.user_b_id,
            is_incoming: !isSender,
            is_outgoing: isSender,
            user: partner,
            trip: m.trip,
            trip_id: m.trip?.id || null,
            created_at: m.created_at,
            lastMessage: m.status === 'accepted' ? 'Connected on MaybeWe' : (isSender ? 'Request Sent' : 'Connection Request'),
            lastMessageTime: new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            unreadCount: 0,
          };
        });

        const storageKey = USER_MATCHES_STORAGE_PREFIX + userId;
        await AsyncStorage.setItem(storageKey, JSON.stringify(formatted)).catch(() => {});
        return formatted;
      }
    } catch (err) {
      console.warn('Error fetching Supabase matches:', err);
    }

    // In production mode, if fetch fails or is offline, only return previously cached real UUID records for this user
    try {
      const storageKey = USER_MATCHES_STORAGE_PREFIX + userId;
      const stored = await AsyncStorage.getItem(storageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter((m) => isValidUUID(m.id));
        }
      }
    } catch {}

    // In production mode, never seed DEMO_MATCHES
    return [];
  }

  // Local storage demo fallback — strictly when Supabase is NOT configured
  const storageKey = USER_MATCHES_STORAGE_PREFIX + (userId || 'guest');
  try {
    const stored = await AsyncStorage.getItem(storageKey);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch {}

  // Only return demo matches if demo user and Supabase is not configured
  if (!isSupabaseConfigured && (!userId || String(userId).startsWith('user-demo'))) {
    await AsyncStorage.setItem(storageKey, JSON.stringify(DEMO_MATCHES)).catch(() => {});
    return DEMO_MATCHES;
  }

  return [];
}

/**
 * Sends a connection request to a traveler.
 * Validates self-matching, target user, duplicate requests, trip references,
 * and enforces identity verification requirements per Migration 28.
 */
export async function sendConnectionRequest({ currentUserId, targetUser, tripId, note = '', senderName = '' }) {
  if (!targetUser || !targetUser.id) {
    return { success: false, error: 'Target traveler information is required.' };
  }

  // Self-matching check
  if (currentUserId && targetUser.id && currentUserId === targetUser.id) {
    return { success: false, error: 'You cannot connect with yourself.' };
  }

  if (isSupabaseConfigured) {
    if (!currentUserId || !isValidUUID(currentUserId) || !isValidUUID(targetUser.id)) {
      return {
        success: false,
        error: 'Cannot connect with demo travelers in production mode.',
      };
    }

    try {
      // Check if match already exists in Supabase in either direction
      const { data: existingMatches, error: searchError } = await supabase
        .from('matches')
        .select('id, status, user_a_id, user_b_id')
        .or(
          `and(user_a_id.eq.${currentUserId},user_b_id.eq.${targetUser.id}),and(user_a_id.eq.${targetUser.id},user_b_id.eq.${currentUserId})`
        );

      if (!searchError && existingMatches && existingMatches.length > 0) {
        const existing = existingMatches[0];
        if (existing.status === 'accepted') {
          return {
            success: false,
            error: 'You are already connected with this traveler.',
            match: existing,
            isConnected: true,
          };
        }
        if (existing.status === 'pending') {
          if (existing.user_a_id === currentUserId) {
            return {
              success: false,
              error: 'A connection request is already pending with this traveler.',
              match: existing,
              isDuplicate: true,
            };
          } else {
            return {
              success: false,
              error: 'This traveler has already sent you a connection request! Go to your Requests tab to accept.',
              match: existing,
              isIncomingPending: true,
            };
          }
        }
      }

      const validTripId = isValidUUID(tripId) ? tripId : null;

      const { data, error } = await supabase
        .from('matches')
        .insert([
          {
            user_a_id: currentUserId,
            user_b_id: targetUser.id,
            trip_id: validTripId,
            status: 'pending',
          },
        ])
        .select()
        .single();

      if (error) {
        console.warn('Supabase match insert error:', error);
        if (error.code === '23505') {
          return {
            success: false,
            error: 'A connection request is already active with this traveler.',
            isDuplicate: true,
          };
        }
        if (error.code === '23514') {
          return {
            success: false,
            error: 'You cannot connect with yourself.',
          };
        }
        if (error.code === '23503') {
          return {
            success: false,
            error: 'The requested traveler or trip could not be found.',
          };
        }

        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');
        return {
          success: false,
          error: isRls
            ? 'Identity verification is required to connect with travelers.'
            : (error.message || 'Failed to send connection request.'),
          isVerificationRequired: isRls,
          code: error.code,
        };
      }

      if (data) {
        // Trigger notification to recipient
        notifyConnectionRequest({
          recipientId: targetUser.id,
          senderId: currentUserId,
          senderName: senderName || 'A fellow traveler',
        }).catch((err) => console.warn('Failed to log connection request notification:', err));

        // Update local storage cache
        try {
          const storageKey = USER_MATCHES_STORAGE_PREFIX + currentUserId;
          const cached = await getMatches(currentUserId);
          const newEntry = {
            id: data.id,
            status: 'pending',
            user_a_id: currentUserId,
            user_b_id: targetUser.id,
            is_incoming: false,
            is_outgoing: true,
            user: targetUser,
            trip: data.trip_id ? { id: data.trip_id, destination: targetUser.destination } : null,
            created_at: data.created_at,
            lastMessage: 'Request Sent',
            lastMessageTime: 'Just now',
            unreadCount: 0,
          };
          await AsyncStorage.setItem(storageKey, JSON.stringify([newEntry, ...cached]));
        } catch {}

        return { success: true, match: data };
      }
    } catch (err) {
      console.warn('Error sending Supabase match request:', err);
      return {
        success: false,
        error: err.message || 'Network error sending connection request.',
      };
    }
  }

  // Demo fallback — strictly when Supabase is NOT configured
  try {
    const storageKey = USER_MATCHES_STORAGE_PREFIX + (currentUserId || 'guest');
    const current = await getMatches(currentUserId);
    const isDuplicate = current.some(
      (m) => m.user?.id === targetUser.id || (m.user?.name && m.user?.name === targetUser.name)
    );

    if (isDuplicate) {
      return {
        success: false,
        error: `You already have an active connection or pending request with ${targetUser.name}.`,
        isDuplicate: true,
      };
    }

    const newMatch = {
      id: `match-demo-${Date.now()}`,
      status: 'pending',
      user_a_id: currentUserId,
      user_b_id: targetUser.id,
      is_incoming: false,
      is_outgoing: true,
      user: targetUser,
      trip: {
        destination: targetUser.destination || 'Upcoming Trip',
        dates: `${targetUser.trip_date_from || 'Dates'} – ${targetUser.trip_date_to || 'TBD'}`,
      },
      initialNote: note || `Hi ${targetUser.name}! I noticed our travel plans overlap. Would love to connect!`,
      lastMessageTime: 'Just now',
      unreadCount: 0,
    };

    const updated = [newMatch, ...current];
    await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
    return { success: true, match: newMatch, isDemo: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Updates match status to 'accepted' or 'declined'.
 * Verifies caller authorization, enforces identity verification on acceptance per Migration 28,
 * disallows sender self-acceptance, and dispatches real notifications.
 */
export async function updateMatchStatus(matchId, newStatus, currentUserId, senderName = '') {
  if (!matchId) {
    return { success: false, error: 'Match identifier is required.' };
  }

  if (!['accepted', 'declined'].includes(newStatus)) {
    return { success: false, error: 'Invalid match status transition. Must be accepted or declined.' };
  }

  if (isSupabaseConfigured) {
    if (!isValidUUID(matchId)) {
      return {
        success: false,
        error: 'Cannot update demo match in production mode.',
      };
    }
    if (!currentUserId || !isValidUUID(currentUserId)) {
      return {
        success: false,
        error: 'User authentication required to update match.',
      };
    }

    try {
      // 1. Fetch match to verify caller is a participant and enforce recipient-only acceptance
      const { data: matchRecord, error: fetchErr } = await supabase
        .from('matches')
        .select('id, status, user_a_id, user_b_id')
        .eq('id', matchId)
        .maybeSingle();

      if (fetchErr) {
        console.warn('Error fetching match before update:', fetchErr);
        return { success: false, error: fetchErr.message || 'Could not retrieve match details.' };
      }

      if (!matchRecord) {
        return { success: false, error: 'Match record not found.' };
      }

      const isUserA = matchRecord.user_a_id === currentUserId;
      const isUserB = matchRecord.user_b_id === currentUserId;

      if (!isUserA && !isUserB) {
        return { success: false, error: 'Unauthorized: You are not a participant in this match.' };
      }

      // Sender (user_a_id) cannot accept their own request! Only recipient (user_b_id) can accept.
      if (newStatus === 'accepted' && isUserA && !isUserB) {
        return { success: false, error: 'You cannot accept your own connection request.' };
      }

      // 2. Perform status update in Supabase via secure RPC (with pre-migration fallback)
      let data = null;
      let error = null;

      if (typeof supabase.rpc === 'function') {
        const rpcRes = await supabase.rpc('respond_to_direct_match', {
          p_match_id: matchId,
          p_status: newStatus,
        });
        if (!rpcRes.error) {
          data = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
        } else {
          const msg = String(rpcRes.error.message || '').toLowerCase();
          const isMissingRpc =
            rpcRes.error.code === '42883' ||
            rpcRes.error.code === 'PGRST202' ||
            msg.includes('could not find the function') ||
            msg.includes('does not exist');
          if (!isMissingRpc) {
            error = rpcRes.error;
          }
        }
      }

      if (!data && !error) {
        const directRes = await supabase
          .from('matches')
          .update({ status: newStatus })
          .eq('id', matchId)
          .select()
          .single();
        data = directRes.data;
        error = directRes.error;
      }

      if (error) {
        console.warn('Supabase match update error:', error);
        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');
        return {
          success: false,
          error: isRls
            ? (newStatus === 'accepted'
                ? 'Identity verification is required to accept connections.'
                : 'Unauthorized: Unable to update match.')
            : (error.message || 'Failed to update match status.'),
          isVerificationRequired: isRls && newStatus === 'accepted',
          code: error.code,
        };
      }

      if (data) {
        // Send notification to partner if accepted
        if (newStatus === 'accepted') {
          const partnerId = data.user_a_id === currentUserId ? data.user_b_id : data.user_a_id;
          notifyConnectionAccepted({
            recipientId: partnerId,
            partnerId: currentUserId,
            partnerName: senderName || 'Your travel partner',
          }).catch((err) => console.warn('Failed to notify connection acceptance:', err));
        }

        // Update local storage cache
        try {
          const storageKey = USER_MATCHES_STORAGE_PREFIX + currentUserId;
          const current = await getMatches(currentUserId);
          const updated = current.map((m) => (m.id === matchId ? { ...m, status: newStatus } : m));
          await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
        } catch {}

        return { success: true, match: data };
      }
    } catch (err) {
      console.warn('Error updating Supabase match status:', err);
      return {
        success: false,
        error: err.message || 'Network error updating match status.',
      };
    }
  }

  // Demo fallback — strictly when Supabase is NOT configured
  try {
    const storageKey = USER_MATCHES_STORAGE_PREFIX + (currentUserId || 'guest');
    const current = await getMatches(currentUserId);
    const updated = current.map((m) => {
      if (m.id === matchId) {
        return { ...m, status: newStatus };
      }
      return m;
    });
    await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
    return { success: true, isDemo: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export default {
  getMatches,
  sendConnectionRequest,
  updateMatchStatus,
};
