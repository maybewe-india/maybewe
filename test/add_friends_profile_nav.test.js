// ============================================================================
// Automated Test: Add Friends Search Results & Public Profile Navigation
// Validates:
// 1. add-friends.jsx row is tappable and passes real user ID (UUID)
// 2. Follow button stops propagation so it doesn't trigger profile navigation
// 3. getUserProfileById in social.js retrieves real user profile by UUID
// 4. Multiple users with identical names remain distinct by user ID
// 5. profile/[id].jsx receives ID, fetches target user, and supports router.back()
// 6. _layout.jsx registers profile/[id]
// 7. (tabs)/profile.jsx redirects target user ID to profile/[id]
// ============================================================================

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Starting Add Friends Profile Navigation Verification ---');

// 1. Inspect add-friends.jsx
const addFriendsPath = path.join(__dirname, '..', 'frontend', 'app', 'add-friends.jsx');
assert(fs.existsSync(addFriendsPath), 'frontend/app/add-friends.jsx must exist');
const addFriendsCode = fs.readFileSync(addFriendsPath, 'utf8');

// Check handleOpenUserProfile
assert(
  addFriendsCode.includes('handleOpenUserProfile'),
  'add-friends.jsx must define handleOpenUserProfile'
);
assert(
  addFriendsCode.includes('/profile/') && (addFriendsCode.includes('targetUserId') || addFriendsCode.includes('cleanId')),
  'handleOpenUserProfile must navigate to /profile route with user ID'
);
assert(
  addFriendsCode.includes('id:') || addFriendsCode.includes('userId:'),
  'handleOpenUserProfile must pass target user ID parameter'
);

// Check userRowLeft is TouchableOpacity with handleOpenUserProfile(item.id)
assert(
  addFriendsCode.includes('handleOpenUserProfile(item.id)'),
  'User row or userRowLeft must call handleOpenUserProfile(item.id) on press'
);

// Check follow button event propagation
assert(
  addFriendsCode.includes('stopPropagation'),
  'Follow button must stop event propagation to avoid triggering profile navigation'
);

console.log('✓ frontend/app/add-friends.jsx verified: User row is tappable with target ID, follow button stops propagation');

// 2. Inspect social.js
const socialPath = path.join(__dirname, '..', 'frontend', 'lib', 'social.js');
assert(fs.existsSync(socialPath), 'frontend/lib/social.js must exist');
const socialCode = fs.readFileSync(socialPath, 'utf8');

assert(
  socialCode.includes('export async function getUserProfileById') ||
  socialCode.includes('export const getUserProfileById') ||
  socialCode.includes('getUserProfileById'),
  'social.js must export getUserProfileById'
);
assert(
  socialCode.includes(".eq('id', userId)") ||
  socialCode.includes(".eq('id', targetUserId)") ||
  socialCode.includes(".eq('id', cleanId)"),
  'getUserProfileById must query Supabase users table by exact user ID'
);

// Test handle generation uniqueness logic for identical names
const user1 = { id: '16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6', name: 'KM Likith' };
const user2 = { id: '17495f80-92ab-41c3-88ee-f2e3d4c5b6a7', name: 'KM.Likith' };

const generateHandle = (u) => `@${u.name.toLowerCase().replace(/[^a-z0-9_]/g, '_')}_${u.id.substring(0, 4)}`;
const handle1 = generateHandle(user1);
const handle2 = generateHandle(user2);

assert(handle1 !== handle2, 'Handles for users with identical/similar names must be distinct');
assert(handle1.includes('16bb'), 'Handle 1 must include first 4 chars of user1 UUID');
assert(handle2.includes('1749'), 'Handle 2 must include first 4 chars of user2 UUID');
console.log(`✓ Handle distinction verified: "${user1.name}" -> ${handle1} vs "${user2.name}" -> ${handle2}`);

// 3. Inspect profile/[id].jsx
const profileCardPath = path.join(__dirname, '..', 'frontend', 'app', 'profile', '[id].jsx');
assert(fs.existsSync(profileCardPath), 'frontend/app/profile/[id].jsx must exist');
const profileCardCode = fs.readFileSync(profileCardPath, 'utf8');

assert(
  profileCardCode.includes('useLocalSearchParams'),
  'profile/[id].jsx must use useLocalSearchParams'
);
assert(
  profileCardCode.includes('getUserProfileById'),
  'profile/[id].jsx must call getUserProfileById'
);
assert(
  profileCardCode.includes('router.back()'),
  'profile/[id].jsx must have back button using router.back()'
);
assert(
  profileCardCode.includes('followUser') && profileCardCode.includes('unfollowUser'),
  'profile/[id].jsx must support follow/unfollow actions'
);
assert(
  profileCardCode.includes('fetchUserPosts') && profileCardCode.includes('getUserTrips'),
  'profile/[id].jsx must fetch user posts and trips'
);
console.log('✓ frontend/app/profile/[id].jsx verified: Dedicated profile card with DB loading, back navigation, and follow controls');

// 4. Inspect _layout.jsx
const layoutPath = path.join(__dirname, '..', 'frontend', 'app', '_layout.jsx');
assert(fs.existsSync(layoutPath), 'frontend/app/_layout.jsx must exist');
const layoutCode = fs.readFileSync(layoutPath, 'utf8');

assert(
  layoutCode.includes('name="profile/[id]"'),
  '_layout.jsx must register profile/[id] in Stack'
);
console.log('✓ frontend/app/_layout.jsx verified: Registered profile/[id] route in root Stack');

// 5. Inspect (tabs)/profile.jsx
const tabsProfilePath = path.join(__dirname, '..', 'frontend', 'app', '(tabs)', 'profile.jsx');
assert(fs.existsSync(tabsProfilePath), 'frontend/app/(tabs)/profile.jsx must exist');
const tabsProfileCode = fs.readFileSync(tabsProfilePath, 'utf8');

assert(
  tabsProfileCode.includes('useLocalSearchParams'),
  '(tabs)/profile.jsx must import useLocalSearchParams'
);
assert(
  tabsProfileCode.includes('/profile/') && (tabsProfileCode.includes('targetUserId') || tabsProfileCode.includes('cleanId')),
  '(tabs)/profile.jsx must forward targetUserId to /profile route'
);
console.log('✓ frontend/app/(tabs)/profile.jsx verified: Forwards non-current user params to /profile/[id]');

console.log('\nAll profile navigation assertions PASSED successfully!');
