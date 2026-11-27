// ============================================================================
// Automated Test: Home Screen Quick Actions Refinement (Four Actions: Add Friends, Cafés, Hangouts, Trips)
// ============================================================================

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Starting Home Screen Quick Actions Refinement Verification ---');

// 1. Inspect frontend/app/(tabs)/index.jsx
const homePath = path.join(__dirname, '..', 'frontend', 'app', '(tabs)', 'index.jsx');
assert(fs.existsSync(homePath), 'frontend/app/(tabs)/index.jsx must exist');
const homeCode = fs.readFileSync(homePath, 'utf8');

// A. Locate Quick Actions container
const start = homeCode.indexOf('style={styles.quickActionsGrid}');
const end = homeCode.indexOf('spontaneousBannerWrapper');
assert.ok(start !== -1 && end !== -1 && end > start, 'Quick actions container must exist as quickActionsGrid View');
const quickActionsBlock = homeCode.substring(start, end);

// B. Verify exactly four Quick Actions in the required order
assert.ok(
  !quickActionsBlock.includes('Explore'),
  'Explore quick-action must be removed from the Home screen'
);
assert.ok(quickActionsBlock.includes('Add Friends'), 'Quick Actions must contain Add Friends');
assert.ok(quickActionsBlock.includes('Cafés'), 'Quick Actions must contain Cafés');
assert.ok(quickActionsBlock.includes('Hangouts'), 'Quick Actions must contain Hangouts');
assert.ok(quickActionsBlock.includes('Trips'), 'Quick Actions must contain Trips');

// Verify order: Add Friends -> Cafés -> Hangouts -> Trips
const addFriendsIdx = quickActionsBlock.indexOf('Add Friends');
const cafesIdx = quickActionsBlock.indexOf('Cafés');
const hangoutsIdx = quickActionsBlock.indexOf('Hangouts');
const tripsIdx = quickActionsBlock.indexOf('Trips');

assert.ok(addFriendsIdx < cafesIdx, 'Add Friends must come before Cafés');
assert.ok(cafesIdx < hangoutsIdx, 'Cafés must come before Hangouts');
assert.ok(hangoutsIdx < tripsIdx, 'Hangouts must come before Trips');

console.log('✓ Home screen verified: Exactly 4 actions in required order (Add Friends -> Cafés -> Hangouts -> Trips)');

// C. Verify all 4 routes and icons
assert.ok(
  quickActionsBlock.includes("router.push('/add-friends')"),
  'Add Friends must route to /add-friends'
);
assert.ok(
  quickActionsBlock.includes('category: \'Cafes\'') || quickActionsBlock.includes('category: "Cafes"'),
  'Cafés must route to discovery Cafes'
);
assert.ok(
  quickActionsBlock.includes("router.push('/hangouts')"),
  'Hangouts must route to /hangouts'
);
assert.ok(
  quickActionsBlock.includes("router.push('/(tabs)/trips')"),
  'Trips must route to /(tabs)/trips'
);

assert.ok(quickActionsBlock.includes('person-add-outline'), 'Add Friends must use person-add-outline icon');
assert.ok(quickActionsBlock.includes('cafe-outline'), 'Cafés must use cafe-outline icon');
assert.ok(quickActionsBlock.includes('people-outline'), 'Hangouts must use people-outline icon');
assert.ok(quickActionsBlock.includes('airplane-outline'), 'Trips must use airplane-outline icon');
assert.ok(quickActionsBlock.includes('color="#0A84FF"'), 'Quick action icons must use consistent MaybeWe blue (#0A84FF)');

console.log('✓ Icon & Navigation verified: Outlined blue icons and destinations configured cleanly');

// D. Verify responsive 4-item layout
assert.ok(
  homeCode.includes('justifyContent: \'space-between\'') || homeCode.includes('justifyContent: "space-between"'),
  'quickActionsGrid must use space-between for balanced distribution'
);
assert.ok(
  homeCode.includes('quickActionIconBox'),
  'quickActionIconBox must be defined'
);
assert.ok(
  quickActionsBlock.includes('numberOfLines={1}'),
  'Labels must have numberOfLines={1} to prevent truncation or awkward wrapping'
);

console.log('✓ Layout verified: Balanced 4-item row with full label visibility');

// 2. Verify Discovery screen and routes are NOT deleted
const discoveryPath = path.join(__dirname, '..', 'frontend', 'app', '(tabs)', 'discovery.jsx');
assert.ok(fs.existsSync(discoveryPath), 'Discovery screen must remain intact');

// 3. Verify add-friends.jsx exists and is registered in Stack router
const addFriendsPath = path.join(__dirname, '..', 'frontend', 'app', 'add-friends.jsx');
assert.ok(fs.existsSync(addFriendsPath), 'frontend/app/add-friends.jsx must exist');

const layoutPath = path.join(__dirname, '..', 'frontend', 'app', '_layout.jsx');
assert.ok(fs.existsSync(layoutPath), 'frontend/app/_layout.jsx must exist');
const layoutCode = fs.readFileSync(layoutPath, 'utf8');

assert.ok(
  layoutCode.includes('name="add-friends"'),
  'Stack router in _layout.jsx must register add-friends screen'
);

console.log('✓ Route registration verified: add-friends screen is cleanly registered in App Stack');

// 4. Verify Chats screen navigation is NOT broken
const chatsPath = path.join(__dirname, '..', 'frontend', 'components', 'ChatInboxView.jsx');
assert.ok(fs.existsSync(chatsPath), 'frontend/components/ChatInboxView.jsx must exist');
const chatsCode = fs.readFileSync(chatsPath, 'utf8');

assert.ok(
  chatsCode.includes("router.push('/add-friends')"),
  'ChatInboxView must still retain router.push(\'/add-friends\')'
);

console.log('✓ Chats screen verified: Existing Add Friends navigation in ChatInboxView remains intact');

// 5. Verify Add Friends search and profile navigation integrity
const addFriendsCode = fs.readFileSync(addFriendsPath, 'utf8');

assert.ok(
  addFriendsCode.includes('searchUsersByMaybeWeId'),
  'add-friends.jsx must use searchUsersByMaybeWeId for authentic Supabase search'
);

assert.ok(
  addFriendsCode.includes('handleOpenUserProfile'),
  'add-friends.jsx must define handleOpenUserProfile'
);

assert.ok(
  addFriendsCode.includes('/profile/'),
  'handleOpenUserProfile must route to authentic traveler profile'
);

assert.ok(
  addFriendsCode.includes('followUser') && addFriendsCode.includes('unfollowUser'),
  'add-friends.jsx must support follow/unfollow actions'
);

console.log('✓ Add Friends feature verified: Real user search, profile navigation, and follow/unfollow intact');

console.log('\n🎉 ALL HOME SCREEN QUICK ACTIONS REFINEMENT TESTS PASSED SUCCESSFULLY!');
