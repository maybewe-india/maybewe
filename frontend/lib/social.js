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
      // 1. Fetch genuine follow records from public.follows
      const { data: followRows, error: followErr } = await supabase
        .from('follows')
        .select('id, follower_id, created_at')
        .eq('following_id', userId)
        .order('created_at', { ascending: false });

      if (followErr) {
        console.warn('[Social] fetchFollowers follows query error:', followErr);
        return [];
      }

      if (!Array.isArray(followRows) || followRows.length === 0) {
        return [];
      }

      // 2. Fetch corresponding user profiles
      const followerIds = followRows.map((r) => r.follower_id).filter(Boolean);
      const profilesMap = {};

      if (followerIds.length > 0) {
        try {
          const { data: userProfiles, error: userErr } = await supabase
            .from('users')
            .select('id, name, avatar_url, bio, verification_status')
            .in('id', followerIds);

          if (!userErr && Array.isArray(userProfiles)) {
            userProfiles.forEach((p) => {
              profilesMap[p.id] = p;
            });
          }
        } catch (profileErr) {
          console.warn('[Social] fetchFollowers profiles query error:', profileErr);
        }
      }

      // 3. Assemble follower accounts with accurate user IDs
      return followRows.map((row) => {
        const u = profilesMap[row.follower_id] || {};
        return {
          id: row.follower_id,
          user_id: row.follower_id,
          follow_id: row.id,
          name: u.name || 'Traveler',
          avatar_url: u.avatar_url || null,
          bio: u.bio || null,
          is_verified: u.verification_status === 'verified',
          verification_status: u.verification_status || null,
          created_at: row.created_at,
        };
      });
    } catch (err) {
      console.warn('[Social] fetchFollowers error:', err);
      return [];
    }
  }

  // Demo fallback
  const allFollows = await getDemoFollows();
  return allFollows
    .filter((f) => f.following_id === userId)
    .map((f) => ({
      id: f.follower_id,
      user_id: f.follower_id,
      name: f.follower_id.replace('user-demo-', '').toUpperCase(),
      avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500',
      bio: null,
      is_verified: false,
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
      // 1. Fetch genuine follow records from public.follows
      const { data: followRows, error: followErr } = await supabase
        .from('follows')
        .select('id, following_id, created_at')
        .eq('follower_id', userId)
        .order('created_at', { ascending: false });

      if (followErr) {
        console.warn('[Social] fetchFollowing follows query error:', followErr);
        return [];
      }

      if (!Array.isArray(followRows) || followRows.length === 0) {
        return [];
      }

      // 2. Fetch corresponding user profiles
      const followingIds = followRows.map((r) => r.following_id).filter(Boolean);
      const profilesMap = {};

      if (followingIds.length > 0) {
        try {
          const { data: userProfiles, error: userErr } = await supabase
            .from('users')
            .select('id, name, avatar_url, bio, verification_status')
            .in('id', followingIds);

          if (!userErr && Array.isArray(userProfiles)) {
            userProfiles.forEach((p) => {
              profilesMap[p.id] = p;
            });
          }
        } catch (profileErr) {
          console.warn('[Social] fetchFollowing profiles query error:', profileErr);
        }
      }

      // 3. Assemble followed accounts with accurate user IDs
      return followRows.map((row) => {
        const u = profilesMap[row.following_id] || {};
        return {
          id: row.following_id,
          user_id: row.following_id,
          follow_id: row.id,
          name: u.name || 'Traveler',
          avatar_url: u.avatar_url || null,
          bio: u.bio || null,
          is_verified: u.verification_status === 'verified',
          verification_status: u.verification_status || null,
          created_at: row.created_at,
        };
      });
    } catch (err) {
      console.warn('[Social] fetchFollowing error:', err);
      return [];
    }
  }

  // Demo fallback
  const allFollows = await getDemoFollows();
  return allFollows
    .filter((f) => f.follower_id === userId)
    .map((f) => ({
      id: f.following_id,
      user_id: f.following_id,
      name: f.following_id.replace('user-demo-', '').toUpperCase(),
      avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500',
      bio: null,
      is_verified: false,
      created_at: f.created_at,
    }));
}

// ----------------------------------------------------------------------------
// Discovery & Search Helpers (Privacy & Real Data Compliant)
// ----------------------------------------------------------------------------

/**
 * Searches users by name, email prefix, or unique MaybeWe ID (UUID / custom identifier).
 * Strict Privacy & Security:
 * - Checks user_privacy_settings for discovery_visibility = true.
 * - Filters out current user.
 * - Filters out mutually blocked users.
 * - Returns only public profile fields: id, name, handle, avatar_url, bio, verification_status.
 * - Zero fake users. Returns [] if no matching users exist.
 */
export async function searchUsersByMaybeWeId(query, currentUserId) {
  if (!query || typeof query !== 'string' || !query.trim()) {
    return [];
  }
  const cleanQuery = query.trim().replace(/^@/, '');

  if (isSupabaseConfigured) {
    try {
      // 1. Check blocked users list for current user
      const { data: blockedRows } = await supabase
        .from('blocked_users')
        .select('blocked_id, blocker_id')
        .or(`blocker_id.eq.${currentUserId},blocked_id.eq.${currentUserId}`);

      const excludedUserIds = new Set([currentUserId]);
      if (Array.isArray(blockedRows)) {
        blockedRows.forEach((r) => {
          if (r.blocker_id === currentUserId) excludedUserIds.add(r.blocked_id);
          if (r.blocked_id === currentUserId) excludedUserIds.add(r.blocker_id);
        });
      }

      // 2. Query registered users strictly prioritizing unique usernames
      // Does not filter by verification status so newly onboarded travelers are discoverable
      let userQuery = supabase
        .from('users')
        .select(`
          id,
          name,
          username,
          avatar_url,
          bio,
          verification_status,
          trust_score
        `);

      if (isValidUUID(cleanQuery)) {
        userQuery = userQuery.eq('id', cleanQuery);
      } else {
        // Prioritize unique usernames strictly.
        // Match exact or partial unique username without pulling unrelated display names.
        userQuery = userQuery.ilike('username', `%${cleanQuery}%`);
      }

      let { data, error } = await userQuery.limit(20);

      // Resilient fallback: If username column is pending in database schema cache, match by display name
      if (error && (error.message?.includes('username') || error.message?.includes('schema cache'))) {
        const fallbackRes = await supabase
          .from('users')
          .select('id, name, avatar_url, bio, verification_status, trust_score')
          .ilike('name', `%${cleanQuery}%`)
          .limit(20);
        if (!fallbackRes.error && Array.isArray(fallbackRes.data)) {
          data = fallbackRes.data;
          error = null;
        }
      }

      // If database returned an explicit error (network, permission, or unrecoverable error)
      if (error) {
        console.warn('[Social] searchUsersByMaybeWeId database error:', error.message || error);
        const errResult = [];
        errResult.success = false;
        errResult.error = error.message || 'Database connection error';
        return errResult;
      }

      if (!Array.isArray(data)) {
        const emptyResult = [];
        emptyResult.success = true;
        return emptyResult;
      }

      // 3. Filter by privacy settings & blocked users
      const candidateIds = data.map((u) => u.id).filter((id) => !excludedUserIds.has(id));
      if (candidateIds.length === 0) {
        const emptyResult = [];
        emptyResult.success = true;
        return emptyResult;
      }

      const { data: privacyRows } = await supabase
        .from('user_privacy_settings')
        .select('user_id, discovery_visibility, profile_visibility')
        .in('user_id', candidateIds);

      const privacyMap = new Map();
      if (Array.isArray(privacyRows)) {
        privacyRows.forEach((p) => privacyMap.set(p.user_id, p));
      }

      const validUsers = [];
      const seenUserIds = new Set();
      for (const user of data) {
        if (!user.id || excludedUserIds.has(user.id) || seenUserIds.has(user.id)) continue;
        seenUserIds.add(user.id);
        const privacy = privacyMap.get(user.id);
        // If user explicitly turned off discovery_visibility, respect their privacy
        if (privacy && privacy.discovery_visibility === false) continue;

        // Use real username if set, else fallback to unique name + id handle
        const handle = user.username
          ? `@${user.username}`
          : `@${(user.name || 'traveler').toLowerCase().replace(/\s+/g, '_')}_${user.id.substring(0, 4)}`;

        validUsers.push({
          id: user.id,
          name: user.name || 'Traveler',
          username: user.username || null,
          handle,
          avatar_url: user.avatar_url,
          bio: user.bio,
          verification_status: user.verification_status,
          trust_score: user.trust_score || 5.0,
        });
      }

      // Sort exact username match first, then exact name match, prefix match, then partial matches
      validUsers.sort((a, b) => {
        const lowerQ = cleanQuery.toLowerCase();
        const aUser = (a.username || '').toLowerCase();
        const bUser = (b.username || '').toLowerCase();
        const aName = (a.name || '').toLowerCase();
        const bName = (b.name || '').toLowerCase();

        if (aUser === lowerQ && bUser !== lowerQ) return -1;
        if (bUser === lowerQ && aUser !== lowerQ) return 1;
        if (aName === lowerQ && bName !== lowerQ) return -1;
        if (bName === lowerQ && aName !== lowerQ) return 1;

        if (aUser.startsWith(lowerQ) && !bUser.startsWith(lowerQ)) return -1;
        if (bUser.startsWith(lowerQ) && !aUser.startsWith(lowerQ)) return 1;
        if (aName.startsWith(lowerQ) && !bName.startsWith(lowerQ)) return -1;
        if (bName.startsWith(lowerQ) && !aName.startsWith(lowerQ)) return 1;
        return 0;
      });

      validUsers.success = true;
      return validUsers;
    } catch (err) {
      console.warn('[Social] searchUsersByMaybeWeId exception:', err);
      const exResult = [];
      exResult.success = false;
      exResult.error = err.message || 'Network exception during search';
      return exResult;
    }
  }

  // Demo fallback — search strictly on username and handle, maintaining display names visible
  try {
    const { DEMO_TRAVELERS } = require('./demoData.js');
    if (!Array.isArray(DEMO_TRAVELERS)) return [];

    const lowerQuery = cleanQuery.toLowerCase();
    const demoFiltered = DEMO_TRAVELERS
      .filter((t) => t.id !== currentUserId)
      .filter((t) => {
        const usernameMatch = t.username?.toLowerCase().includes(lowerQuery);
        const handleMatch = (t.handle || '').toLowerCase().replace(/^@/, '').includes(lowerQuery);
        const idMatch = t.id?.toLowerCase().includes(lowerQuery);
        return usernameMatch || handleMatch || idMatch;
      })
      .map((t) => ({
        id: t.id,
        name: t.name,
        username: t.username || t.handle?.replace(/^@/, '') || null,
        handle: t.handle ? (t.handle.startsWith('@') ? t.handle : `@${t.handle}`) : `@${t.name.toLowerCase().replace(/\s+/g, '_')}`,
        avatar_url: t.avatar_url,
        bio: t.bio,
        verification_status: t.verification_status,
        trust_score: t.trust_score || 5.0,
      }));

    demoFiltered.sort((a, b) => {
      const aUser = (a.username || a.handle || '').toLowerCase().replace(/^@/, '');
      const bUser = (b.username || b.handle || '').toLowerCase().replace(/^@/, '');
      if (aUser === lowerQuery && bUser !== lowerQuery) return -1;
      if (bUser === lowerQuery && aUser !== lowerQuery) return 1;
      return 0;
    });

    return demoFiltered;
  } catch {
    return [];
  }
}

/**
 * Loads real discoverable travelers for Suggested / People You Might Know & Trending Explorers.
 * Strict Privacy, Eligibility & Security:
 * - Only verified real registered user accounts (verification_status = 'verified')
 *   which excludes test/diagnostic fixtures according to platform policy.
 * - Honors user_privacy_settings.discovery_visibility.
 * - Honors safety blocks.
 * - Mutual followers calculated from genuine follows table (no fabricated counts).
 * - Trending explorers sorted by genuine follower count (no fake numbers, capped at 3-4).
 * - Does not invent fake users.
 */
export async function getDiscoverableTravelers(currentUserId) {
  if (isSupabaseConfigured && currentUserId && isValidUUID(currentUserId)) {
    try {
      // 1. Mutually blocked IDs
      const { data: blockedRows } = await supabase
        .from('blocked_users')
        .select('blocked_id, blocker_id')
        .or(`blocker_id.eq.${currentUserId},blocked_id.eq.${currentUserId}`);

      const excludedUserIds = new Set([currentUserId]);
      if (Array.isArray(blockedRows)) {
        blockedRows.forEach((r) => {
          if (r.blocker_id === currentUserId) excludedUserIds.add(r.blocked_id);
          if (r.blocked_id === currentUserId) excludedUserIds.add(r.blocker_id);
        });
      }

      // 2. Fetch authenticated user's existing followings to exclude from suggestions
      const { data: myFollows } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', currentUserId);

      const alreadyFollowingIds = new Set();
      if (Array.isArray(myFollows)) {
        myFollows.forEach((f) => alreadyFollowingIds.add(f.following_id));
      }

      // 3. Fetch verified real users (strictly excludes unverified/test fixtures)
      const { data: users, error } = await supabase
        .from('users')
        .select('id, name, avatar_url, bio, verification_status, trust_score, travel_styles')
        .eq('verification_status', 'verified')
        .neq('id', currentUserId)
        .limit(40);

      if (error || !Array.isArray(users)) {
        return { suggested: [], trending: [] };
      }

      const candidateIds = users.map((u) => u.id).filter((id) => !excludedUserIds.has(id));
      if (candidateIds.length === 0) return { suggested: [], trending: [] };

      // 4. Privacy filter
      const { data: privacyRows } = await supabase
        .from('user_privacy_settings')
        .select('user_id, discovery_visibility')
        .in('user_id', candidateIds);

      const privacyMap = new Map();
      if (Array.isArray(privacyRows)) {
        privacyRows.forEach((p) => privacyMap.set(p.user_id, p));
      }

      const eligibleUsers = users.filter((u) => {
        if (excludedUserIds.has(u.id)) return false;
        const p = privacyMap.get(u.id);
        return !p || p.discovery_visibility !== false;
      });

      if (eligibleUsers.length === 0) {
        return { suggested: [], trending: [] };
      }

      // 5. Query genuine follow relationships for mutual follow calculation and follower counts
      const { data: followsData } = await supabase
        .from('follows')
        .select('follower_id, following_id');

      // Map of user -> Set of followers
      const followersMap = new Map();
      // Map of user -> Set of followings
      const followingMap = new Map();

      if (Array.isArray(followsData)) {
        followsData.forEach(({ follower_id, following_id }) => {
          if (!followersMap.has(following_id)) followersMap.set(following_id, new Set());
          followersMap.get(following_id).add(follower_id);

          if (!followingMap.has(follower_id)) followingMap.set(follower_id, new Set());
          followingMap.get(follower_id).add(following_id);
        });
      }

      // My followings set
      const myFollowingSet = followingMap.get(currentUserId) || new Set();

      // Calculate genuine mutual connections for "People You Might Know"
      const mutualUsers = [];
      const nonMutualUsers = [];

      eligibleUsers.forEach((u) => {
        // Exclude if already followed
        if (alreadyFollowingIds.has(u.id)) return;

        const theirFollowers = followersMap.get(u.id) || new Set();
        // Intersection of (my followings) and (their followers)
        let mutualCount = 0;
        theirFollowers.forEach((fId) => {
          if (myFollowingSet.has(fId)) {
            mutualCount++;
          }
        });

        const followerCount = theirFollowers.size;
        const formattedUser = {
          id: u.id,
          name: u.name || 'Traveler',
          handle: `@${(u.name || 'traveler').toLowerCase().replace(/\s+/g, '_')}`,
          avatar_url: u.avatar_url,
          bio: u.bio,
          verification_status: u.verification_status,
          trust_score: u.trust_score || 5.0,
          mutualCount,
          followerCount,
        };

        if (mutualCount > 0) {
          mutualUsers.push(formattedUser);
        } else {
          nonMutualUsers.push(formattedUser);
        }
      });

      // Sort mutual users by highest mutual count descending, capped at 3-4
      mutualUsers.sort((a, b) => b.mutualCount - a.mutualCount);
      const suggested = mutualUsers.slice(0, 4);

      // IDs already in suggested
      const suggestedIds = new Set(suggested.map((u) => u.id));

      // 6. "Trending Explorers": Ranked by genuine follower count from follows table
      // Exclude users already suggested and current user and already followed
      const trendingCandidates = eligibleUsers
        .filter((u) => !suggestedIds.has(u.id) && !alreadyFollowingIds.has(u.id))
        .map((u) => {
          const followerCount = (followersMap.get(u.id) || new Set()).size;
          return {
            id: u.id,
            name: u.name || 'Traveler',
            handle: `@${(u.name || 'traveler').toLowerCase().replace(/\s+/g, '_')}`,
            avatar_url: u.avatar_url,
            bio: u.bio,
            verification_status: u.verification_status,
            trust_score: u.trust_score || 5.0,
            followerCount,
          };
        });

      // Sort by genuine follower count descending
      trendingCandidates.sort((a, b) => b.followerCount - a.followerCount);
      const trending = trendingCandidates.slice(0, 4);

      return {
        suggested, // Empty array if 0 genuine mutual relationships exist
        trending,  // Real verified users ranked by true follower count, max 3-4
      };
    } catch (err) {
      console.warn('[Social] getDiscoverableTravelers error:', err);
      return { suggested: [], trending: [] };
    }
  }

  // Demo fallback
  try {
    const { DEMO_TRAVELERS } = require('./demoData.js');
    if (!Array.isArray(DEMO_TRAVELERS)) return { suggested: [], trending: [] };

    const filtered = DEMO_TRAVELERS.filter((t) => t.id !== currentUserId).map((t) => ({
      id: t.id,
      name: t.name,
      handle: `@${t.name.toLowerCase().replace(/\s+/g, '_')}`,
      avatar_url: t.avatar_url,
      bio: t.bio,
      verification_status: t.verification_status,
      trust_score: t.trust_score || 5.0,
      mutualCount: 0,
      followerCount: 0,
    }));

    return {
      suggested: [],
      trending: filtered.slice(0, 4),
    };
  } catch {
    return { suggested: [], trending: [] };
  }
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

/**
 * Fetch a genuine traveler's public profile from Supabase by user ID
 * Returns their real name, avatar, bio, handle, verification status, trust score, etc.
 * Uses authoritative public.users table with safe schema column querying.
 */
export async function getUserProfileById(userId) {
  if (!userId) return null;

  // 1. Sanitize and extract user identifier
  const rawId = typeof userId === 'object' && userId !== null
    ? (userId.id || userId.user_id || userId.userId || userId.uid)
    : userId;

  let cleanId = String(rawId || '').trim();
  try {
    cleanId = decodeURIComponent(cleanId).trim();
  } catch {}

  // Strip leading/trailing quotes, brackets, braces, and @
  cleanId = cleanId.replace(/^['"{\[@]+|['"}\]]+$/g, '').trim();

  // Reject placeholder values or empty IDs
  if (
    !cleanId ||
    cleanId.toLowerCase() === 'id' ||
    cleanId === '[id]' ||
    cleanId === ':id' ||
    cleanId === 'undefined' ||
    cleanId === 'null' ||
    cleanId.startsWith('[')
  ) {
    return null;
  }

  if (isSupabaseConfigured) {
    try {
      let data = null;
      let error = null;

      if (isValidUUID(cleanId)) {
        // Direct indexed UUID lookup
        // 1. Try public_user_profiles view (from Migration 29)
        try {
          const viewRes = await supabase
            .from('public_user_profiles')
            .select('*')
            .eq('id', cleanId)
            .maybeSingle();
          if (!viewRes.error && viewRes.data) {
            data = viewRes.data;
          }
        } catch {}

        // 2. Query public.users directly
        if (!data) {
          const res = await supabase
            .from('users')
            .select('*')
            .eq('id', cleanId)
            .maybeSingle();

          if (!res.error && res.data) {
            data = res.data;
          } else {
            // Fallback: query core guaranteed columns if select('*') encountered schema-cache issues
            const coreRes = await supabase
              .from('users')
              .select('id, name, avatar_url, bio, verification_status, trust_score')
              .eq('id', cleanId)
              .maybeSingle();
            if (!coreRes.error && coreRes.data) {
              data = coreRes.data;
            } else {
              error = res?.error || coreRes?.error;
            }
          }
        }
      } else {
        // Identifier is not a full UUID (could be @username, username, name, or UUID prefix like 16bb)
        const cleanLookup = cleanId.replace(/^@/, '').trim();

        // 1. Check if identifier is or ends with a hex UUID suffix / prefix (e.g. "16bb" or "_16bb")
        const hexMatch = cleanLookup.match(/([0-9a-f]{4,8})$/i);
        if (hexMatch) {
          const hexPrefix = hexMatch[1].toLowerCase();
          try {
            const prefixRes = await supabase
              .from('users')
              .select('*')
              .ilike('id', `${hexPrefix}%`)
              .limit(5);
            if (Array.isArray(prefixRes.data) && prefixRes.data.length > 0) {
              data = prefixRes.data[0];
            }
          } catch {}
        }

        // 2. Try looking up by username (public_user_profiles, then users table)
        if (!data) {
          try {
            const uViewRes = await supabase
              .from('public_user_profiles')
              .select('*')
              .ilike('username', cleanLookup)
              .maybeSingle();
            if (!uViewRes.error && uViewRes.data) {
              data = uViewRes.data;
            }
          } catch {}
        }

        if (!data) {
          try {
            const uTableRes = await supabase
              .from('users')
              .select('*')
              .ilike('username', cleanLookup)
              .maybeSingle();
            if (!uTableRes.error && uTableRes.data) {
              data = uTableRes.data;
            }
          } catch {}
        }

        // 3. Try matching by full or partial name
        if (!data) {
          const nameQuery = cleanLookup.replace(/_/g, ' ');
          try {
            const nameRes = await supabase
              .from('users')
              .select('*')
              .ilike('name', `%${nameQuery}%`)
              .limit(5);
            if (Array.isArray(nameRes.data) && nameRes.data.length > 0) {
              data = nameRes.data[0];
            }
          } catch {}
        }
      }

      if (error) {
        console.warn('[Social] getUserProfileById DB query notice:', error.message || error);
      }

      if (data && data.id) {
        let privacy = null;
        try {
          const { data: pData } = await supabase
            .from('user_privacy_settings')
            .select('profile_visibility, discovery_visibility, live_location_default_mode')
            .eq('user_id', data.id)
            .maybeSingle();
          if (pData) privacy = pData;
        } catch {}

        const handle = data.username
          ? `@${data.username}`
          : `@${(data.name || 'traveler').toLowerCase().replace(/\s+/g, '_')}_${data.id.substring(0, 4)}`;

        // STRICT SECURITY REQUIREMENT: Protect sensitive date_of_birth and gender_custom from public exposure
        const { date_of_birth, gender_custom, ...safeData } = data;

        return {
          ...safeData,
          username: data.username || null,
          city: data.home_city || data.city || null,
          state: data.home_state || data.state || null,
          handle,
          is_verified: data.verification_status === 'verified',
          privacy,
        };
      }
    } catch (err) {
      console.warn('[Social] getUserProfileById exception:', err);
    }
  }

  // Offline / Demo fallback
  try {
    const { DEMO_TRAVELERS } = require('./demoData.js');
    if (Array.isArray(DEMO_TRAVELERS)) {
      const found = DEMO_TRAVELERS.find(
        (t) => t.id === cleanId || t.handle === cleanId || `@${t.handle}` === cleanId
      );
      if (found) {
        return {
          ...found,
          handle: found.handle ? (found.handle.startsWith('@') ? found.handle : `@${found.handle}`) : `@${(found.name || 'traveler').toLowerCase().replace(/\s+/g, '_')}`,
          is_verified: found.verification_status === 'verified',
        };
      }
    }
  } catch {}

  return null;
}

export default {
  followUser,
  unfollowUser,
  getFollowStatus,
  getFollowCounts,
  fetchFollowers,
  fetchFollowing,
  searchUsersByMaybeWeId,
  getDiscoverableTravelers,
  getUserProfileById,
  invalidateCountsCache,
};
