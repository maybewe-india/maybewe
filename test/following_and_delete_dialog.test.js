import assert from 'node:assert';
import {
  fetchFollowing,
  fetchFollowers,
  getFollowCounts,
  followUser,
  unfollowUser,
  getFollowStatus,
} from '../frontend/lib/social.js';
import AsyncStorage from '../frontend/lib/safeStorage.js';

console.log('🧪 RUNNING TARGETED VERIFICATION: FOLLOWING LIST & THEMED DELETE CONFIRMATION...');

// Test 1: Verification of fetchFollowing data structure
console.log('\n--- 1. Verification of fetchFollowing & fetchFollowers structure ---');
const TEST_FOLLOWER_ID = 'test-user-alice-' + Date.now();
const TEST_FOLLOWING_ID = 'test-user-bob-' + Date.now();

// In demo mode or Supabase, let's test followUser
const followRes = await followUser(TEST_FOLLOWER_ID, TEST_FOLLOWING_ID, 'Alice');
assert.strictEqual(followRes.success, true, 'followUser must succeed');

// Test follow counts
const counts = await getFollowCounts(TEST_FOLLOWER_ID);
assert.strictEqual(counts.followingCount >= 1, true, 'Following count must be >= 1 after following');

// Test fetchFollowing
const followingList = await fetchFollowing(TEST_FOLLOWER_ID);
assert.strictEqual(Array.isArray(followingList), true, 'fetchFollowing must return an array');
assert.strictEqual(followingList.length >= 1, true, 'fetchFollowing must not be empty when count >= 1');

const followedAccount = followingList.find((u) => u.id === TEST_FOLLOWING_ID || u.user_id === TEST_FOLLOWING_ID);
assert.ok(followedAccount, 'Followed account must be present in the returned list');
assert.strictEqual(followedAccount.id, TEST_FOLLOWING_ID, 'Account ID must match the followed user UUID (not follow record ID)');
assert.strictEqual(typeof followedAccount.name, 'string', 'Account must have a name string');
assert.strictEqual(typeof followedAccount.is_verified, 'boolean', 'is_verified must be boolean');
console.log('✅ Test 1 passed: fetchFollowing returns accounts correctly with target user ID mapping.');

// Test 2: Unfollow operation using the returned account ID
console.log('\n--- 2. Unfollow using target user ID ---');
const unfollowRes = await unfollowUser(TEST_FOLLOWER_ID, followedAccount.id);
assert.strictEqual(unfollowRes.success, true, 'unfollowUser must succeed using account.id');

const countsAfterUnfollow = await getFollowCounts(TEST_FOLLOWER_ID);
assert.strictEqual(countsAfterUnfollow.followingCount, counts.followingCount - 1, 'Following count must decrement by 1');

const listAfterUnfollow = await fetchFollowing(TEST_FOLLOWER_ID);
const stillThere = listAfterUnfollow.some((u) => u.id === TEST_FOLLOWING_ID);
assert.strictEqual(stillThere, false, 'Account must no longer appear in following list after unfollow');
console.log('✅ Test 2 passed: Unfollow successfully decrements count and removes from list.');

// Test 3: Consistency between Following count and fetchFollowing list length
console.log('\n--- 3. Count and List Length Consistency ---');
assert.strictEqual(
  countsAfterUnfollow.followingCount,
  listAfterUnfollow.length,
  'Following count and list length must reflect the exact same relationships'
);
console.log('✅ Test 3 passed: Count and list length are strictly synchronized.');

// Test 4: Inspection of PostViewerModal.jsx for themed confirmation dialog
console.log('\n--- 4. Verify Custom Themed Confirmation in PostViewerModal.jsx ---');
import fs from 'fs';
const postViewerContent = fs.readFileSync('frontend/components/PostViewerModal.jsx', 'utf8');

// Must NOT use Alert.alert for 'Delete Post' or 'Delete Comment'
assert.strictEqual(
  postViewerContent.includes("Alert.alert(\n      'Delete Post'"),
  false,
  'Native Alert.alert must not be used for Delete Post'
);
assert.strictEqual(
  postViewerContent.includes("Alert.alert('Delete Comment'"),
  false,
  'Native Alert.alert must not be used for Delete Comment'
);

// Must have custom themed confirmation dialog structure
assert.ok(postViewerContent.includes('deleteConfirmState'), 'Must have deleteConfirmState');
assert.ok(postViewerContent.includes('handlePromptDeletePost'), 'Must have handlePromptDeletePost handler');
assert.ok(postViewerContent.includes('handlePromptDeleteComment'), 'Must have handlePromptDeleteComment handler');
assert.ok(postViewerContent.includes('handleExecuteDelete'), 'Must have handleExecuteDelete handler');
assert.ok(postViewerContent.includes('handleCancelDelete'), 'Must have handleCancelDelete handler');
assert.ok(postViewerContent.includes('styles.dialogCard'), 'Must define styles.dialogCard');
assert.ok(postViewerContent.includes('styles.dialogCancelButton'), 'Must define styles.dialogCancelButton');
assert.ok(postViewerContent.includes('styles.dialogDeleteButton'), 'Must define styles.dialogDeleteButton');
assert.ok(postViewerContent.includes('#FEE2E2'), 'Must use subtle red style (#FEE2E2) for destructive action');
assert.ok(postViewerContent.includes('deleteInProgress'), 'Must handle loading and prevent duplicate delete requests');

console.log('✅ Test 4 passed: PostViewerModal contains the complete custom themed confirmation UI.');

console.log('\n🎉 ALL 4 TARGETED TESTS PASSED SUCCESSFULLY!');
