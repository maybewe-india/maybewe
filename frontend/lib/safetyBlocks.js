// ============================================================================
// MAYBEWE SAFETY BLOCKS & TRUST FOUNDATION SERVICE (lib/safetyBlocks.js)
// Zero TypeScript, Pure JavaScript/JSX
// Enforces user blocking, safety reporting, and authentic trust events
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured } from './supabaseClient.js';

const BLOCKS_STORAGE_KEY = '@maybewe_user_blocks_v1';
const TRUST_EVENTS_STORAGE_KEY = '@maybewe_trust_events_v1';
const REPORTS_STORAGE_KEY = '@maybewe_safety_reports_v1';

// Helper: load stored blocks
async function getStoredBlocks() {
  try {
    const raw = await AsyncStorage.getItem(BLOCKS_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) {}
  return [];
}

// Helper: save stored blocks
async function saveStoredBlocks(blocks) {
  try {
    await AsyncStorage.setItem(BLOCKS_STORAGE_KEY, JSON.stringify(blocks));
  } catch (err) {}
}

/**
 * 1. Block a user
 * Mutual safety barrier: stops live location and prevents future interactions
 */
export async function blockUser(blockerId, blockedId) {
  if (!blockerId || !blockedId) throw new Error('Both user IDs required for block');
  if (blockerId === blockedId) throw new Error('Cannot block yourself');

  // Supabase real database persistence
  if (isSupabaseConfigured && blockerId) {
    try {
      const { data: existingDb, error: findErr } = await supabase
        .from('user_blocks')
        .select('id')
        .eq('blocker_user_id', blockerId)
        .eq('blocked_user_id', blockedId)
        .maybeSingle();

      if (!findErr && existingDb) {
        return { success: true, alreadyBlocked: true };
      }

      const { error: insertErr } = await supabase.from('user_blocks').insert([
        { blocker_user_id: blockerId, blocked_user_id: blockedId }
      ]);

      if (insertErr && insertErr.code !== '23505') {
        throw new Error(insertErr.message || 'Failed to save block record');
      }
    } catch (err) {
      if (err.message && !err.message.includes('unique')) {
        throw err;
      }
    }
  }

  // Local storage synchronization
  const blocks = await getStoredBlocks();
  const existing = blocks.find(
    (b) => b.blocker_user_id === blockerId && b.blocked_user_id === blockedId
  );

  if (existing) {
    return { success: true, alreadyBlocked: true };
  }

  const newBlock = {
    id: `block-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    blocker_user_id: blockerId,
    blocked_user_id: blockedId,
    created_at: new Date().toISOString(),
  };

  blocks.push(newBlock);
  await saveStoredBlocks(blocks);

  return { success: true, alreadyBlocked: false, block: newBlock };
}

/**
 * 2. Unblock a user
 */
export async function unblockUser(blockerId, blockedId) {
  if (!blockerId || !blockedId) throw new Error('Both user IDs required for unblock');

  if (isSupabaseConfigured && blockerId) {
    const { error } = await supabase.from('user_blocks').delete()
      .eq('blocker_user_id', blockerId)
      .eq('blocked_user_id', blockedId);

    if (error) {
      throw new Error(error.message || 'Failed to remove block from database');
    }
  }

  const blocks = await getStoredBlocks();
  const filtered = blocks.filter(
    (b) => !(b.blocker_user_id === blockerId && b.blocked_user_id === blockedId)
  );
  await saveStoredBlocks(filtered);

  return { success: true };
}

/**
 * 3. Check if two users have an active block between them
 * Either user blocking the other creates a mutual safety barrier
 */
export async function isUserBlocked(userAId, userBId) {
  if (!userAId || !userBId) return false;

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('user_blocks')
        .select('id')
        .or(`and(blocker_user_id.eq.${userAId},blocked_user_id.eq.${userBId}),and(blocker_user_id.eq.${userBId},blocked_user_id.eq.${userAId})`)
        .limit(1);

      if (!error && Array.isArray(data) && data.length > 0) {
        return true;
      }
    } catch {}
  }

  const blocks = await getStoredBlocks();
  return blocks.some(
    (b) =>
      (b.blocker_user_id === userAId && b.blocked_user_id === userBId) ||
      (b.blocker_user_id === userBId && b.blocked_user_id === userAId)
  );
}

/**
 * 4. Get list of blocked user IDs for a user
 */
export async function getUserBlockedIds(userId) {
  if (!userId) return [];

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('user_blocks')
        .select('blocked_user_id')
        .eq('blocker_user_id', userId);

      if (!error && Array.isArray(data)) {
        return data.map((b) => b.blocked_user_id);
      }
    } catch {}
  }

  const blocks = await getStoredBlocks();
  return blocks
    .filter((b) => b.blocker_user_id === userId)
    .map((b) => b.blocked_user_id);
}

/**
 * Get full list of blocked user entries for a user with rich profile info
 */
export async function getBlockedUsers(userId) {
  if (!userId) return [];

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('user_blocks')
        .select('id, blocker_user_id, blocked_user_id, created_at')
        .eq('blocker_user_id', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        // Hydrate each blocked user with authoritative profile data
        const enriched = await Promise.all(
          data.map(async (row) => {
            try {
              const { data: u } = await supabase
                .from('users')
                .select('id, name, avatar_url, verification_status')
                .eq('id', row.blocked_user_id)
                .maybeSingle();

              return {
                ...row,
                user: u || {
                  id: row.blocked_user_id,
                  name: `Traveler ${row.blocked_user_id?.slice(0, 6)}`,
                  avatar_url: null,
                  verification_status: 'unverified',
                },
              };
            } catch {
              return {
                ...row,
                user: {
                  id: row.blocked_user_id,
                  name: `Traveler ${row.blocked_user_id?.slice(0, 6)}`,
                  avatar_url: null,
                  verification_status: 'unverified',
                },
              };
            }
          })
        );
        return enriched;
      }
    } catch {}
  }

  // Local storage fallback
  const blocks = await getStoredBlocks();
  const userBlocks = blocks.filter((b) => b.blocker_user_id === userId);

  return userBlocks.map((b) => ({
    ...b,
    user: {
      id: b.blocked_user_id,
      name: b.name || `Traveler ${b.blocked_user_id?.slice(0, 6)}`,
      avatar_url: b.avatar_url || null,
      verification_status: b.verification_status || 'unverified',
    },
  }));
}

/**
 * 5. Submit safety report
 * Supports user, message, or hangout reporting with complete reporter privacy
 */
export async function submitSafetyReport({
  reporterId,
  reportedId,
  reason,
  messageId = null,
  hangoutId = null,
  details = '',
}) {
  if (!reporterId || !reportedId) throw new Error('Reporter and reported IDs required');
  if (reporterId === reportedId) throw new Error('Cannot report yourself');
  if (!reason || !reason.trim()) throw new Error('Report reason is required');

  const report = {
    id: `rep-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    reporter_id: reporterId,
    reported_id: reportedId,
    reason: reason.trim(),
    message_id: messageId,
    hangout_id: hangoutId,
    details: (details || '').trim(),
    status: 'pending',
    created_at: new Date().toISOString(),
  };

  // Local storage
  try {
    const raw = await AsyncStorage.getItem(REPORTS_STORAGE_KEY);
    const reports = raw ? JSON.parse(raw) : [];
    reports.push(report);
    await AsyncStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(reports));
  } catch (err) {}

  if (isSupabaseConfigured && reporterId) {
    try {
      await supabase.from('reports').insert([
        {
          reporter_id: reporterId,
          reported_id: reportedId,
          reason: report.reason,
          message_id: report.message_id,
          hangout_id: report.hangout_id,
          details: report.details,
          status: 'pending',
        }
      ]);
    } catch (err) {
      console.warn('Supabase submitSafetyReport fallback:', err);
    }
  }

  return { success: true, report_id: report.id };
}

/**
 * 6. Record authentic trust event milestone
 * Verification completion, verified review received, safety resolution, etc.
 */
export async function recordTrustEvent({
  userId,
  actorId = null,
  eventType,
  entityId = null,
  metadata = {},
}) {
  const allowedEvents = [
    'verification_completed',
    'review_received',
    'report_resolved',
    'successful_hangout',
    'successful_connection',
  ];

  if (!allowedEvents.includes(eventType)) {
    throw new Error(`Invalid trust event type: ${eventType}`);
  }

  const event = {
    id: `trust-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    user_id: userId,
    actor_id: actorId,
    event_type: eventType,
    entity_id: entityId,
    metadata,
    created_at: new Date().toISOString(),
  };

  try {
    const raw = await AsyncStorage.getItem(TRUST_EVENTS_STORAGE_KEY);
    const events = raw ? JSON.parse(raw) : [];
    events.unshift(event);
    await AsyncStorage.setItem(TRUST_EVENTS_STORAGE_KEY, JSON.stringify(events));
  } catch (err) {}

  if (isSupabaseConfigured) {
    try {
      await supabase.from('user_trust_events').insert([
        {
          user_id: userId,
          actor_id: actorId,
          event_type: eventType,
          entity_id: entityId,
          metadata,
        }
      ]);
    } catch (err) {}
  }

  return event;
}

/**
 * 7. Fetch trust events for a user
 */
export async function getUserTrustEvents(userId) {
  try {
    const raw = await AsyncStorage.getItem(TRUST_EVENTS_STORAGE_KEY);
    const events = raw ? JSON.parse(raw) : [];
    return events.filter((e) => e.user_id === userId);
  } catch (err) {
    return [];
  }
}
