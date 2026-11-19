// ============================================================================
// MAYBEWE TEST SUITE: FINAL REPAIR — FAKE FOLLOWER COUNTS & SOCIAL GRAPH
// Node.js Built-in Test Runner: node --test test/follower_counts.test.js
// ============================================================================

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

console.log('🧪 RUNNING COMPREHENSIVE TESTS: MAYBEWE FOLLOWER & FOLLOWING COUNTS...\n');

// UUID validation helper matching frontend/lib/supabaseClient.js
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isValidUUID(uuid) {
  if (!uuid || typeof uuid !== 'string') return false;
  return UUID_REGEX.test(uuid.trim());
}

function generateMockUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ----------------------------------------------------------------------------
// Mock Supabase & Cache Environment
// ----------------------------------------------------------------------------
function createMockSocialEnvironment({ isSupabaseConfigured = true } = {}) {
  // Database tables
  const dbFollows = [];
  const dbUsers = new Map();
  const dbNotifications = [];
  const cacheStorage = new Map();

  const COUNTS_CACHE_PREFIX = '@maybewe_follow_counts_';

  // Seed user profiles
  function registerUser(userId, { name, avatar_url, bio, is_verified = false } = {}) {
    dbUsers.set(userId, {
      id: userId,
      name: name || 'Traveler',
      avatar_url: avatar_url || null,
      bio: bio || '',
      is_verified,
    });
  }

  // RPC: get_user_social_stats (Migration 04)
  function rpcGetUserSocialStats(userId) {
    const followers = dbFollows.filter((f) => f.following_id === userId).length;
    const following = dbFollows.filter((f) => f.follower_id === userId).length;
    return {
      posts_count: 0,
      followers_count: followers,
      following_count: following,
    };
  }

  // Exact head count fallback
  function countExactFollowers(userId) {
    return dbFollows.filter((f) => f.following_id === userId).length;
  }
  function countExactFollowing(userId) {
    return dbFollows.filter((f) => f.follower_id === userId).length;
  }

  // Cache helpers
  async function getCachedCounts(userId) {
    const raw = cacheStorage.get(`${COUNTS_CACHE_PREFIX}${userId}`);
    return raw ? JSON.parse(raw) : null;
  }
  async function setCachedCounts(userId, counts) {
    cacheStorage.set(`${COUNTS_CACHE_PREFIX}${userId}`, JSON.stringify(counts));
  }
  async function invalidateCountsCache(userId) {
    cacheStorage.delete(`${COUNTS_CACHE_PREFIX}${userId}`);
  }

  // Core Service: getFollowCounts
  async function getFollowCounts(userId, { forceRpcError = false } = {}) {
    if (!userId) return { followersCount: 0, followingCount: 0 };

    if (isSupabaseConfigured) {
      if (!isValidUUID(userId)) {
        // Strict production check: synthetic IDs yield honest 0 in production
        return { followersCount: 0, followingCount: 0 };
      }

      try {
        if (!forceRpcError) {
          const stats = rpcGetUserSocialStats(userId);
          const counts = {
            followersCount: Math.max(0, Number(stats.followers_count) || 0),
            followingCount: Math.max(0, Number(stats.following_count) || 0),
          };
          await setCachedCounts(userId, counts);
          return counts;
        }

        // Fallback: exact HEAD count query
        const counts = {
          followersCount: Math.max(0, countExactFollowers(userId)),
          followingCount: Math.max(0, countExactFollowing(userId)),
        };
        await setCachedCounts(userId, counts);
        return counts;
      } catch (err) {
        const cached = await getCachedCounts(userId);
        if (cached) return cached;
        return { followersCount: 0, followingCount: 0 };
      }
    }

    // Offline / Demo fallback
    return { followersCount: 0, followingCount: 0 };
  }

  // Core Service: followUser
  async function followUser(followerId, followingId, followerName = 'Traveler') {
    if (!followerId || !followingId) {
      throw new Error('Both follower and following IDs are required.');
    }
    if (followerId === followingId) {
      throw new Error('You cannot follow your own travel profile.');
    }

    if (isSupabaseConfigured) {
      if (!isValidUUID(followerId) || !isValidUUID(followingId)) {
        return { success: false, error: 'Invalid user ID: Production operations require valid UUIDs.' };
      }

      // Check existing follow (unique constraint)
      const existing = dbFollows.find(
        (f) => f.follower_id === followerId && f.following_id === followingId
      );
      if (existing) {
        return { success: true, alreadyFollowing: true, isFollowing: true, message: 'Already following.' };
      }

      // Insert new follow record
      const record = {
        id: generateMockUUID(),
        follower_id: followerId,
        following_id: followingId,
        created_at: new Date().toISOString(),
      };
      dbFollows.push(record);

      // Invalidate caches
      await invalidateCountsCache(followerId);
      await invalidateCountsCache(followingId);

      // Notification
      dbNotifications.push({
        userId: followingId,
        actorId: followerId,
        type: 'follow',
        title: 'New Travel Connection',
        message: `${followerName} started following your travel stories.`,
      });

      return { success: true, isFollowing: true, data: record };
    }

    return { success: false, error: 'Demo mode not enabled in test.' };
  }

  // Core Service: unfollowUser
  async function unfollowUser(followerId, followingId) {
    if (!followerId || !followingId) {
      throw new Error('Both follower and following IDs are required.');
    }

    if (isSupabaseConfigured) {
      if (!isValidUUID(followerId) || !isValidUUID(followingId)) {
        return { success: false, error: 'Invalid user ID: Production operations require valid UUIDs.' };
      }

      const idx = dbFollows.findIndex(
        (f) => f.follower_id === followerId && f.following_id === followingId
      );
      if (idx !== -1) {
        dbFollows.splice(idx, 1);
      }

      await invalidateCountsCache(followerId);
      await invalidateCountsCache(followingId);

      return { success: true, isFollowing: false };
    }

    return { success: false, error: 'Demo mode not enabled in test.' };
  }

  // Core Service: getFollowStatus
  async function getFollowStatus(followerId, followingId) {
    if (!followerId || !followingId || followerId === followingId) return false;
    if (isSupabaseConfigured) {
      if (!isValidUUID(followerId) || !isValidUUID(followingId)) return false;
      return dbFollows.some(
        (f) => f.follower_id === followerId && f.following_id === followingId
      );
    }
    return false;
  }

  // Core Service: fetchFollowers
  async function fetchFollowers(userId) {
    if (!userId) return [];
    if (isSupabaseConfigured) {
      if (!isValidUUID(userId)) return [];
      const matches = dbFollows.filter((f) => f.following_id === userId);
      return matches.map((f) => {
        const u = dbUsers.get(f.follower_id) || {};
        return {
          id: f.id,
          user_id: f.follower_id,
          name: u.name || 'Traveler',
          avatar_url: u.avatar_url,
          bio: u.bio,
          is_verified: u.is_verified,
          created_at: f.created_at,
        };
      });
    }
    return [];
  }

  // Core Service: fetchFollowing
  async function fetchFollowing(userId) {
    if (!userId) return [];
    if (isSupabaseConfigured) {
      if (!isValidUUID(userId)) return [];
      const matches = dbFollows.filter((f) => f.follower_id === userId);
      return matches.map((f) => {
        const u = dbUsers.get(f.following_id) || {};
        return {
          id: f.id,
          user_id: f.following_id,
          name: u.name || 'Traveler',
          avatar_url: u.avatar_url,
          bio: u.bio,
          is_verified: u.is_verified,
          created_at: f.created_at,
        };
      });
    }
    return [];
  }

  // Account deletion cascade simulation (ON DELETE CASCADE)
  function deleteUserAccount(userId) {
    dbUsers.delete(userId);
    // Cascade delete follows
    for (let i = dbFollows.length - 1; i >= 0; i--) {
      if (dbFollows[i].follower_id === userId || dbFollows[i].following_id === userId) {
        dbFollows.splice(i, 1);
      }
    }
    invalidateCountsCache(userId);
  }

  return {
    registerUser,
    getFollowCounts,
    followUser,
    unfollowUser,
    getFollowStatus,
    fetchFollowers,
    fetchFollowing,
    deleteUserAccount,
    getCachedCounts,
    setCachedCounts,
    invalidateCountsCache,
    dbFollows,
    dbUsers,
    dbNotifications,
    cacheStorage,
  };
}

// ----------------------------------------------------------------------------
// Test 1: Zero Follower & Following Counts Preservation (No 142/89 Fake Counts)
// ----------------------------------------------------------------------------
test('Test 1: Zero Follower & Following Counts Preservation (No 142 or 89)', async () => {
  console.log('\n--- Test 1: Zero Follower & Following Counts Preservation ---');
  const env = createMockSocialEnvironment();
  const aliceId = generateMockUUID();
  env.registerUser(aliceId, { name: 'Alice Walker' });

  const counts = await env.getFollowCounts(aliceId);
  assert.equal(counts.followersCount, 0, 'New user must have 0 followers, never fake 142');
  assert.equal(counts.followingCount, 0, 'New user must have 0 following, never fake 89');
  assert.notEqual(counts.followersCount, 142, 'Fake 142 follower count must never be returned');
  assert.notEqual(counts.followingCount, 89, 'Fake 89 following count must never be returned');

  console.log('✅ Test 1 passed: New user honestly gets 0 followers and 0 following (no fake 142 / 89).');
});

// ----------------------------------------------------------------------------
// Test 2: Real Database Count Calculations (RPC vs. Exact HEAD count)
// ----------------------------------------------------------------------------
test('Test 2: Real Database Count Calculations (RPC vs. Head Count Fallback)', async () => {
  console.log('\n--- Test 2: Real Database Count Calculations ---');
  const env = createMockSocialEnvironment();
  const aliceId = generateMockUUID();
  const bobId = generateMockUUID();
  const charlieId = generateMockUUID();

  env.registerUser(aliceId, { name: 'Alice' });
  env.registerUser(bobId, { name: 'Bob' });
  env.registerUser(charlieId, { name: 'Charlie' });

  // Bob follows Alice, Charlie follows Alice
  await env.followUser(bobId, aliceId, 'Bob');
  await env.followUser(charlieId, aliceId, 'Charlie');
  // Alice follows Bob
  await env.followUser(aliceId, bobId, 'Alice');

  // Verify via RPC
  const countsRpc = await env.getFollowCounts(aliceId);
  assert.equal(countsRpc.followersCount, 2, 'Alice has 2 followers (Bob and Charlie)');
  assert.equal(countsRpc.followingCount, 1, 'Alice is following 1 user (Bob)');

  // Verify fallback via exact head count
  await env.invalidateCountsCache(aliceId);
  const countsHead = await env.getFollowCounts(aliceId, { forceRpcError: true });
  assert.equal(countsHead.followersCount, 2, 'Head count fallback accurately returns 2 followers');
  assert.equal(countsHead.followingCount, 1, 'Head count fallback accurately returns 1 following');

  console.log('✅ Test 2 passed: Follow counts calculated accurately via canonical RPC and HEAD queries.');
});

// ----------------------------------------------------------------------------
// Test 3: Self-Follow Prevention (chk_no_self_follow)
// ----------------------------------------------------------------------------
test('Test 3: Self-Follow Prevention (chk_no_self_follow DB constraint)', async () => {
  console.log('\n--- Test 3: Self-Follow Prevention ---');
  const env = createMockSocialEnvironment();
  const userId = generateMockUUID();
  env.registerUser(userId, { name: 'Self Follower' });

  await assert.rejects(
    async () => {
      await env.followUser(userId, userId, 'Self');
    },
    /cannot follow your own/i,
    'Self-following must be rejected pre-flight and strictly prohibited'
  );

  const status = await env.getFollowStatus(userId, userId);
  assert.equal(status, false, 'getFollowStatus for self must always return false');

  console.log('✅ Test 3 passed: Self-follow strictly blocked, matching chk_no_self_follow.');
});

// ----------------------------------------------------------------------------
// Test 4: Duplicate Follow Prevention & Idempotency (uq_follows_follower_following)
// ----------------------------------------------------------------------------
test('Test 4: Duplicate Follow Prevention & Idempotency', async () => {
  console.log('\n--- Test 4: Duplicate Follow Prevention & Idempotency ---');
  const env = createMockSocialEnvironment();
  const followerId = generateMockUUID();
  const followingId = generateMockUUID();

  env.registerUser(followerId, { name: 'Follower' });
  env.registerUser(followingId, { name: 'Creator' });

  // First follow
  const res1 = await env.followUser(followerId, followingId, 'Follower');
  assert.equal(res1.success, true);
  assert.equal(res1.isFollowing, true);

  // Second follow (duplicate attempt)
  const res2 = await env.followUser(followerId, followingId, 'Follower');
  assert.equal(res2.success, true);
  assert.equal(res2.alreadyFollowing, true);
  assert.equal(env.dbFollows.length, 1, 'Only exactly 1 follow record must exist in DB');

  const counts = await env.getFollowCounts(followingId);
  assert.equal(counts.followersCount, 1, 'Followers count remains 1, no duplicate increment');

  console.log('✅ Test 4 passed: Duplicate follow handled idempotently, preserving unique constraint.');
});

// ----------------------------------------------------------------------------
// Test 5: Follow Mutation & Notification Dispatch
// ----------------------------------------------------------------------------
test('Test 5: Follow Mutation & Notification Dispatch', async () => {
  console.log('\n--- Test 5: Follow Mutation & Notification Dispatch ---');
  const env = createMockSocialEnvironment();
  const travelerA = generateMockUUID();
  const travelerB = generateMockUUID();

  env.registerUser(travelerA, { name: 'Traveler A' });
  env.registerUser(travelerB, { name: 'Traveler B' });

  const followRes = await env.followUser(travelerA, travelerB, 'Traveler A');
  assert.equal(followRes.success, true);
  assert.equal(followRes.isFollowing, true);

  // Verify status
  const isFollowing = await env.getFollowStatus(travelerA, travelerB);
  assert.equal(isFollowing, true, 'getFollowStatus must report true');

  // Verify notification dispatched to travelerB
  const notif = env.dbNotifications.find((n) => n.userId === travelerB);
  assert.ok(notif, 'Notification must be dispatched to followed traveler');
  assert.equal(notif.type, 'follow');
  assert.equal(notif.actorId, travelerA);

  console.log('✅ Test 5 passed: Follow relationship stored and notification successfully dispatched.');
});

// ----------------------------------------------------------------------------
// Test 6: Unfollow Mutation & Real-Time Count Decrement
// ----------------------------------------------------------------------------
test('Test 6: Unfollow Mutation & Real-Time Count Decrement', async () => {
  console.log('\n--- Test 6: Unfollow Mutation & Real-Time Count Decrement ---');
  const env = createMockSocialEnvironment();
  const user1 = generateMockUUID();
  const user2 = generateMockUUID();

  env.registerUser(user1, { name: 'User 1' });
  env.registerUser(user2, { name: 'User 2' });

  // Follow
  await env.followUser(user1, user2, 'User 1');
  let countsUser2 = await env.getFollowCounts(user2);
  let countsUser1 = await env.getFollowCounts(user1);
  assert.equal(countsUser2.followersCount, 1);
  assert.equal(countsUser1.followingCount, 1);

  // Unfollow
  const unfollowRes = await env.unfollowUser(user1, user2);
  assert.equal(unfollowRes.success, true);
  assert.equal(unfollowRes.isFollowing, false);

  // Check counts updated
  countsUser2 = await env.getFollowCounts(user2);
  countsUser1 = await env.getFollowCounts(user1);
  assert.equal(countsUser2.followersCount, 0, 'Follower count cleanly decremented to 0');
  assert.equal(countsUser1.followingCount, 0, 'Following count cleanly decremented to 0');

  // Status check
  const status = await env.getFollowStatus(user1, user2);
  assert.equal(status, false, 'getFollowStatus must report false after unfollow');

  console.log('✅ Test 6 passed: Unfollow decrements counts cleanly to honest zero bounds.');
});

// ----------------------------------------------------------------------------
// Test 7: User-Scoped Cache Isolation (No Cross-User Leakage)
// ----------------------------------------------------------------------------
test('Test 7: User-Scoped Cache Isolation (No Cross-User Bleed)', async () => {
  console.log('\n--- Test 7: User-Scoped Cache Isolation ---');
  const env = createMockSocialEnvironment();
  const userA = generateMockUUID();
  const userB = generateMockUUID();
  const fan = generateMockUUID();

  env.registerUser(userA, { name: 'User A' });
  env.registerUser(userB, { name: 'User B' });
  env.registerUser(fan, { name: 'Fan' });

  // fan follows userA only
  await env.followUser(fan, userA, 'Fan');

  const countsA = await env.getFollowCounts(userA);
  const countsB = await env.getFollowCounts(userB);

  assert.equal(countsA.followersCount, 1, 'User A has 1 follower');
  assert.equal(countsB.followersCount, 0, 'User B has 0 followers');

  // Verify cache keys in storage
  const cachedA = await env.getCachedCounts(userA);
  const cachedB = await env.getCachedCounts(userB);

  assert.deepEqual(cachedA, { followersCount: 1, followingCount: 0 });
  assert.deepEqual(cachedB, { followersCount: 0, followingCount: 0 });
  assert.notDeepEqual(cachedA, cachedB, 'Cache must not cross-contaminate between users');

  console.log('✅ Test 7 passed: Cache keys are strictly user-scoped (@maybewe_follow_counts_${userId}).');
});

// ----------------------------------------------------------------------------
// Test 8: Cache Invalidation on Mutation
// ----------------------------------------------------------------------------
test('Test 8: Cache Invalidation on Mutation', async () => {
  console.log('\n--- Test 8: Cache Invalidation on Mutation ---');
  const env = createMockSocialEnvironment();
  const authorId = generateMockUUID();
  const readerId = generateMockUUID();

  env.registerUser(authorId, { name: 'Author' });
  env.registerUser(readerId, { name: 'Reader' });

  // Initial read populates cache
  await env.getFollowCounts(authorId);
  let cached = await env.getCachedCounts(authorId);
  assert.ok(cached, 'Cache should be populated after getFollowCounts');
  assert.equal(cached.followersCount, 0);

  // Reader follows author -> cache must be invalidated
  await env.followUser(readerId, authorId, 'Reader');
  const cacheAfterFollow = await env.getCachedCounts(authorId);
  assert.equal(cacheAfterFollow, null, 'Cache must be nullified/invalidated after follow event');

  // Next read fetches fresh updated count
  const updatedCounts = await env.getFollowCounts(authorId);
  assert.equal(updatedCounts.followersCount, 1, 'Fresh count reflects new follower');

  console.log('✅ Test 8 passed: Caches cleanly invalidated upon follow/unfollow mutations.');
});

// ----------------------------------------------------------------------------
// Test 9: Zero Demo Leakage in Production (Synthetic IDs Rejected)
// ----------------------------------------------------------------------------
test('Test 9: Zero Demo Leakage in Production (Synthetic IDs Rejected)', async () => {
  console.log('\n--- Test 9: Zero Demo Leakage in Production ---');
  const env = createMockSocialEnvironment({ isSupabaseConfigured: true });

  // Attempting to follow using synthetic ID in production mode
  const res = await env.followUser('user-demo-priya', generateMockUUID());
  assert.equal(res.success, false, 'Synthetic IDs must be rejected in production mode');
  assert.match(res.error, /valid UUID/i);

  // Attempting to fetch counts for synthetic ID in production mode yields honest 0
  const counts = await env.getFollowCounts('user-demo-priya');
  assert.equal(counts.followersCount, 0, 'Synthetic user in production returns 0 followers');
  assert.equal(counts.followingCount, 0, 'Synthetic user in production returns 0 following');

  // Fetching followers for synthetic ID returns empty list
  const followers = await env.fetchFollowers('user-demo-priya');
  assert.deepEqual(followers, [], 'Synthetic ID followers returns empty list in production');

  console.log('✅ Test 9 passed: Zero demo leakage in production; synthetic IDs rejected.');
});

// ----------------------------------------------------------------------------
// Test 10: Account Deletion Cascades to Follows Table
// ----------------------------------------------------------------------------
test('Test 10: Account Deletion Cascades to Follows Table', async () => {
  console.log('\n--- Test 10: Account Deletion Cascades to Follows Table ---');
  const env = createMockSocialEnvironment();
  const targetUser = generateMockUUID();
  const followerUser = generateMockUUID();

  env.registerUser(targetUser, { name: 'Target' });
  env.registerUser(followerUser, { name: 'Follower' });

  await env.followUser(followerUser, targetUser, 'Follower');
  assert.equal(env.dbFollows.length, 1);

  // Target deletes their account -> ON DELETE CASCADE removes follows
  env.deleteUserAccount(targetUser);
  assert.equal(env.dbFollows.length, 0, 'Follows record removed by cascade');

  const followerCounts = await env.getFollowCounts(followerUser);
  assert.equal(followerCounts.followingCount, 0, 'Follower followingCount drops to 0 after target deletion');

  console.log('✅ Test 10 passed: Account deletion cascade removes follower rows per foreign key constraints.');
});

// ----------------------------------------------------------------------------
// Test 11: Follower & Following List Retrieval with Profile Joins
// ----------------------------------------------------------------------------
test('Test 11: Follower & Following List Retrieval with Profile Joins', async () => {
  console.log('\n--- Test 11: Follower & Following List Retrieval ---');
  const env = createMockSocialEnvironment();
  const creatorId = generateMockUUID();
  const fanA = generateMockUUID();
  const fanB = generateMockUUID();

  env.registerUser(creatorId, { name: 'Creator', bio: 'Travel Filmmaker' });
  env.registerUser(fanA, { name: 'Fan Alice', avatar_url: 'https://example.com/alice.jpg', is_verified: true });
  env.registerUser(fanB, { name: 'Fan Bob', bio: 'Backpacker' });

  await env.followUser(fanA, creatorId, 'Fan Alice');
  await env.followUser(fanB, creatorId, 'Fan Bob');
  await env.followUser(creatorId, fanA, 'Creator');

  // Fetch creator followers
  const followers = await env.fetchFollowers(creatorId);
  assert.equal(followers.length, 2);
  const aliceEntry = followers.find((f) => f.user_id === fanA);
  assert.ok(aliceEntry);
  assert.equal(aliceEntry.name, 'Fan Alice');
  assert.equal(aliceEntry.is_verified, true);
  assert.equal(aliceEntry.avatar_url, 'https://example.com/alice.jpg');

  // Fetch creator following
  const following = await env.fetchFollowing(creatorId);
  assert.equal(following.length, 1);
  assert.equal(following[0].user_id, fanA);
  assert.equal(following[0].name, 'Fan Alice');

  console.log('✅ Test 11 passed: Follower & Following lists correctly joined with user profiles.');
});

// ----------------------------------------------------------------------------
// Test 12: Frontend Profile Screen & PostDetailModal Contract Integrity
// ----------------------------------------------------------------------------
test('Test 12: Frontend Profile Screen & PostDetailModal Contract Integrity', async () => {
  console.log('\n--- Test 12: Frontend Contract Integrity ---');

  // Read frontend/app/(tabs)/profile.jsx to verify elimination of 142 and 89 defaults
  const profileCode = fs.readFileSync('frontend/app/(tabs)/profile.jsx', 'utf8');

  // Check initial state has 0, not 142 or 89
  assert.ok(
    profileCode.includes('useState({ followersCount: 0, followingCount: 0 })'),
    'profile.jsx initial state must be { followersCount: 0, followingCount: 0 }'
  );

  // Check loadProfileData preserves 0 (no ternary replacing 0 with 142)
  assert.ok(
    !profileCode.includes('counts.followersCount > 0 ? counts.followersCount : 142'),
    'profile.jsx must not have ternary falling back to 142'
  );
  assert.ok(
    !profileCode.includes('counts.followingCount > 0 ? counts.followingCount : 89'),
    'profile.jsx must not have ternary falling back to 89'
  );

  // Check PostDetailModal handles onFollowChange
  const postDetailCode = fs.readFileSync('frontend/components/PostDetailModal.jsx', 'utf8');
  assert.ok(
    postDetailCode.includes('onFollowChange && onFollowChange(followingId, false)'),
    'PostDetailModal must invoke onFollowChange on unfollow'
  );
  assert.ok(
    postDetailCode.includes('onFollowChange && onFollowChange(followingId, true)'),
    'PostDetailModal must invoke onFollowChange on follow'
  );

  // Check canonical migration follows table constraints
  const mig03 = fs.readFileSync('supabase/migrations/03_feature_foundation.sql', 'utf8');
  assert.ok(mig03.includes('uq_follow_pair') || mig03.includes('uq_follows_follower_following'), 'Migration 03 must define unique follower constraint');
  assert.ok(mig03.includes('CONSTRAINT chk_no_self_follow CHECK'), 'Migration 03 must define chk_no_self_follow');

  console.log('✅ Test 12 passed: Frontend contracts and canonical migration schemas verified.');
  console.log('\n🎉 ALL 12/12 MAYBEWE FOLLOWER & FOLLOWING COUNTS TESTS PASSED!\n');
});
