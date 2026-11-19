// ============================================================================
// MAYBEWE SOCIAL GRAPH & FOLLOW SERVICE (frontend/lib/social.js)
// Zero TypeScript, Pure JavaScript/JSX
// Full Supabase Database + RLS + PostgREST Head Count + Safe Cache
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { logNotificationEvent } from './notifications.js';

const DEMO_FOLLOWS_KEY = '@maybewe_social_follows_demo_v2';
const COUNTS_CACHE_PREFIX = '@maybewe_follow_counts_';

// Seed demo social relationships for offline / demo mode
const INITIAL_DEMO_FOLLOWS = [
  { follower_id: 'user-demo-arjun', following_id: 'user-demo-priya', created_at: '2026-08-10T10:00:00Z' },
  { follower_id: 'user-demo-rohan', following_id: 'user-demo-priya', created_at: '2026-08-15T14:30:00Z' },
  { follower_id: 'user-demo-meera', following_id: 'user-demo-priya', created_at: '2026-09-01T09:15:00Z' },
  { follower_id: 'user-demo-priya', following_id: 'user-demo-arjun', created_at: '2026-08-11T12:00:00Z' },
  { follower_id: 'user-demo-priya', following_id: 'user-demo-meera', created_at: '2026-09-02T16:45:00Z' },
];

/**
 * Loads demo follows strictly for offline / development mode
 */
async function getDemoFollows() {
  try {
    const raw = await AsyncStorage.getItem(DEMO_FOLLOWS_KEY);
    if (raw) return JSON.parse(raw);
    await AsyncStorage.setItem(DEMO_FOLLOWS_KEY, JSON.stringify(INITIAL_DEMO_FOLLOWS));
    return [...INITIAL_DEMO_FOLLOWS];
  } catch {
    return [...INITIAL_DEMO_FOLLOWS];
  }
}

/**
 * Updates demo follows strictly for offline / development mode
 */
async function saveDemoFollows(follows) {
  try {
    await AsyncStorage.setItem(DEMO_FOLLOWS_KEY, JSON.stringify(follows));
  } catch (err) {
    console.warn('[Social] Error saving demo follows:', err);
  }
}

/**
 * 1. Follow a traveler
 * Rules:
 * - Cannot follow yourself (follower_id !== following_id).
 * - Cannot follow twice (unique constraint violation handled cleanly).
 * - In production: persists to public.follows and logs an app notification.
 */
export async function followUser(followerId, followingId, followerName = 'Traveler') {
  if (!followerId || !followingId) {
    throw new Error('Both follower and following IDs are required.');
  }

  if (followerId === followingId) {
    throw new Error('You cannot follow your own travel profile.');
  }

  // Production Supabase path
  if (isSupabaseConfigured) {
    if (!isValidUUID(followerId) || !isValidUUID(followingId)) {
      return { success: false, error: 'Invalid user ID: Production operations require valid UUIDs.' };
    }

    try {
      // 1. Check if already following to prevent unnecessary mutations
      const { data: existing, error: checkErr } = await supabase
        .from('follows')
        .select('id')
        .eq('follower_id', followerId)
        .eq('following_id', followingId)
        .maybeSingle();

      if (!checkErr && existing) {
        return { success: true, alreadyFollowing: true, isFollowing: true, message: 'Already following.' };
      }

      // 2. Insert into public.follows
      const { data, error } = await supabase
        .from('follows')
        .insert([
          {
            follower_id: followerId,
            following_id: followingId,
          },
        ])
        .select()
        .maybeSingle();

      if (error) {
        // Unique constraint violation (Postgres code 23505)
        if (error.code === '23505' || error.message?.includes('duplicate key')) {
          return { success: true, alreadyFollowing: true, isFollowing: true, message: 'Already following.' };
        }
        console.warn('[Social] Follow insertion error:', error);
        return { success: false, error: error.message || 'Failed to follow user.' };
      }

      // 3. Invalidate / update cached follow counts
      await invalidateCountsCache(followerId);
      await invalidateCountsCache(followingId);

      // 4. Log app notification for the traveler being followed
      try {
        await logNotificationEvent({
          userId: followingId,
          actorId: followerId,
          type: 'follow',
          title: 'New Travel Connection',
          message: `${followerName} started following your travel stories.`,
          data: { follower_id: followerId, follower_name: followerName, route: '/(tabs)/profile' },
        });
      } catch (notifErr) {
        console.warn('[Social] Follow notification dispatch error:', notifErr);
      }

      return { success: true, isFollowing: true, data };
    } catch (err) {
      console.warn('[Social] Follow exception:', err);
      return { success: false, error: err.message || 'Network error while following traveler.' };
    }
  }

  // Demo fallback — strictly when Supabase is NOT configured or demo IDs used
  const allFollows = await getDemoFollows();
  const exists = allFollows.some(
    (f) => f.follower_id === followerId && f.following_id === followingId
  );

  if (exists) {
    return { success: true, alreadyFollowing: true, isFollowing: true, message: 'Already following.' };
  }

  const newFollow = {
    follower_id: followerId,
    following_id: followingId,
    created_at: new Date().toISOString(),
  };

  allFollows.push(newFollow);
  await saveDemoFollows(allFollows);

  try {
    await logNotificationEvent({
      userId: followingId,
      actorId: followerId,
      type: 'follow',
      title: 'New Travel Connection',
      message: `${followerName} started following your travel stories.`,
    });
  } catch {}

  return { success: true, isFollowing: true };
}

/**
 * 2. Unfollow a traveler
 */
export async function unfollowUser(followerId, followingId) {
  if (!followerId || !followingId) {
    throw new Error('Both follower and following IDs are required.');
  }

  // Production Supabase path
  if (isSupabaseConfigured) {
    if (!isValidUUID(followerId) || !isValidUUID(followingId)) {
      return { success: false, error: 'Invalid user ID: Production operations require valid UUIDs.' };
    }

    try {
      const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', followerId)
        .eq('following_id', followingId);

      if (error) {
        console.warn('[Social] Unfollow deletion error:', error);
        return { success: false, error: error.message || 'Failed to unfollow user.' };
      }

      // Invalidate / update cached follow counts
      await invalidateCountsCache(followerId);
      await invalidateCountsCache(followingId);

      return { success: true, isFollowing: false };
    } catch (err) {
      console.warn('[Social] Unfollow exception:', err);
      return { success: false, error: err.message || 'Network error while unfollowing traveler.' };
    }
  }

  // Demo fallback — strictly when Supabase is NOT configured or demo IDs used
  const allFollows = await getDemoFollows();
  const updated = allFollows.filter(
    (f) => !(f.follower_id === followerId && f.following_id === followingId)
  );

  await saveDemoFollows(updated);
  return { success: true, isFollowing: false };
}

/**
 * 3. Check if followerId is following followingId
 */
export async function getFollowStatus(followerId, followingId) {
  if (!followerId || !followingId || followerId === followingId) return false;

  // Production Supabase query
  if (isSupabaseConfigured) {
    if (!isValidUUID(followerId) || !isValidUUID(followingId)) return false;

    try {
      const { data, error } = await supabase
        .from('follows')
        .select('id')
        .eq('follower_id', followerId)
        .eq('following_id', followingId)
        .maybeSingle();

      if (!error && data) {
        return true;
      }
      return false;
    } catch (err) {
      console.warn('[Social] getFollowStatus error:', err);
      return false;
    }
  }

  // Demo fallback
  const allFollows = await getDemoFollows();
  return allFollows.some(
    (f) => f.follower_id === followerId && f.following_id === followingId
  );
}

/**
 * 4. Get follower and following counts for a user
 * - Production: Queries Supabase RPC `get_user_social_stats` (Migration 04)
 *   or falls back to exact HEAD count queries on `public.follows`.
 * - Never returns fabricated, seeded 142/89 counts in production.
 * - Honestly returns { followersCount: 0, followingCount: 0 } when a user has no followers.
 */
export async function getFollowCounts(userId) {
  if (!userId) return { followersCount: 0, followingCount: 0 };

  // Production Supabase path
  if (isSupabaseConfigured) {
    if (!isValidUUID(userId)) {
      return { followersCount: 0, followingCount: 0 };
    }

    try {
      // 1. Try canonical get_user_social_stats RPC from Migration 04
      const { data: rpcData, error: rpcErr } = await supabase.rpc('get_user_social_stats', {
        p_user_id: userId,
      });

      if (!rpcErr && rpcData) {
        const counts = {
          followersCount: Math.max(0, Number(rpcData.followers_count) || 0),
          followingCount: Math.max(0, Number(rpcData.following_count) || 0),
        };
        await setCachedCounts(userId, counts);
        return counts;
      }

      // 2. Fallback: Fast count queries using exact HEAD index scans on public.follows
      const [followersRes, followingRes] = await Promise.all([
        supabase
          .from('follows')
          .select('*', { count: 'exact', head: true })
          .eq('following_id', userId),
        supabase
          .from('follows')
          .select('*', { count: 'exact', head: true })
          .eq('follower_id', userId),
      ]);

      const counts = {
        followersCount: Math.max(0, followersRes.count ?? 0),
        followingCount: Math.max(0, followingRes.count ?? 0),
      };

      await setCachedCounts(userId, counts);
      return counts;
    } catch (err) {
      console.warn('[Social] Error fetching follow counts from Supabase:', err.message);

      // Return cached counts if available during network interruption
      const cached = await getCachedCounts(userId);
      if (cached) return cached;

      return { followersCount: 0, followingCount: 0 };
    }
  }

  // Demo fallback — strictly when Supabase is NOT configured or demo IDs used
  const allFollows = await getDemoFollows();
  const followersCount = allFollows.filter((f) => f.following_id === userId).length;
  const followingCount = allFollows.filter((f) => f.follower_id === userId).length;

  return { followersCount, followingCount };
}

/**
 * 5. Get list of followers for a user
 */
export async function fetchFollowers(userId) {
  if (!userId) return [];

  // Production Supabase query
  if (isSupabaseConfigured) {
    if (!isValidUUID(userId)) return [];

    try {
      const { data, error } = await supabase
        .from('follows')
        .select(`
          id,
          follower_id,
          created_at,
          follower:users!follows_follower_id_fkey(id, name, avatar_url, bio, is_verified, verification_status)
        `)
        .eq('following_id', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return data.map((row) => ({
          id: row.id,
          user_id: row.follower_id,
          name: row.follower?.name || 'Traveler',
          avatar_url: row.follower?.avatar_url,
          bio: row.follower?.bio,
          is_verified: row.follower?.is_verified,
          created_at: row.created_at,
        }));
      }
    } catch (err) {
      console.warn('[Social] fetchFollowers error:', err);
    }
    return [];
  }

  // Demo fallback
  const allFollows = await getDemoFollows();
  return allFollows
    .filter((f) => f.following_id === userId)
    .map((f) => ({
      id: `demo-${f.follower_id}`,
      user_id: f.follower_id,
      name: f.follower_id.replace('user-demo-', '').toUpperCase(),
      avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500',
      created_at: f.created_at,
    }));
}

/**
 * 6. Get list of users that a user is following
 */
export async function fetchFollowing(userId) {
  if (!userId) return [];

  // Production Supabase query
  if (isSupabaseConfigured) {
    if (!isValidUUID(userId)) return [];

    try {
      const { data, error } = await supabase
        .from('follows')
        .select(`
          id,
          following_id,
          created_at,
          following:users!follows_following_id_fkey(id, name, avatar_url, bio, is_verified, verification_status)
        `)
        .eq('follower_id', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return data.map((row) => ({
          id: row.id,
          user_id: row.following_id,
          name: row.following?.name || 'Traveler',
          avatar_url: row.following?.avatar_url,
          bio: row.following?.bio,
          is_verified: row.following?.is_verified,
          created_at: row.created_at,
        }));
      }
    } catch (err) {
      console.warn('[Social] fetchFollowing error:', err);
    }
    return [];
  }

  // Demo fallback
  const allFollows = await getDemoFollows();
  return allFollows
    .filter((f) => f.follower_id === userId)
    .map((f) => ({
      id: `demo-${f.following_id}`,
      user_id: f.following_id,
      name: f.following_id.replace('user-demo-', '').toUpperCase(),
      avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500',
      created_at: f.created_at,
    }));
}

// ----------------------------------------------------------------------------
// User-Scoped Cache Helpers
// ----------------------------------------------------------------------------

async function getCachedCounts(userId) {
  try {
    const raw = await AsyncStorage.getItem(`${COUNTS_CACHE_PREFIX}${userId}`);
    if (raw) return JSON.parse(raw);
  } catch {}
  return null;
}

async function setCachedCounts(userId, counts) {
  try {
    await AsyncStorage.setItem(`${COUNTS_CACHE_PREFIX}${userId}`, JSON.stringify(counts));
  } catch {}
}

export async function invalidateCountsCache(userId) {
  try {
    await AsyncStorage.removeItem(`${COUNTS_CACHE_PREFIX}${userId}`);
  } catch {}
}

export default {
  followUser,
  unfollowUser,
  getFollowStatus,
  getFollowCounts,
  fetchFollowers,
  fetchFollowing,
  invalidateCountsCache,
};
