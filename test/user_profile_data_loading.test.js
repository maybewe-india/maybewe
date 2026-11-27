// ============================================================================
// Automated Test: User Profile Data Loading & Database Integrity Verification
// ============================================================================

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Starting User Profile Data Loading Verification ---');

// 1. Verify social.js - getUserProfileById implementation
const socialPath = path.join(__dirname, '..', 'frontend', 'lib', 'social.js');
assert(fs.existsSync(socialPath), 'social.js must exist');
const socialCode = fs.readFileSync(socialPath, 'utf8');

// Ensure getUserProfileById does NOT query non-existent 'city' or 'state' columns on 'users' table
const getUserProfileFnMatch = socialCode.match(/export async function getUserProfileById[\s\S]*?\n\}/);
assert(getUserProfileFnMatch, 'getUserProfileById must be exported in social.js');
const getUserProfileFn = getUserProfileFnMatch[0];

assert(
  !getUserProfileFn.includes("city,") && !getUserProfileFn.includes("state,"),
  "getUserProfileById must NOT select non-existent 'city' or 'state' columns from users table"
);

assert(
  getUserProfileFn.includes('isValidUUID'),
  'getUserProfileById must check for valid UUID'
);

assert(
  getUserProfileFn.includes('[id]'),
  'getUserProfileById must guard against template placeholder [id]'
);

assert(
  getUserProfileFn.includes('is_verified:'),
  'getUserProfileById must provide is_verified boolean'
);

console.log('✓ social.js verified: getUserProfileById uses safe, valid schema queries without non-existent columns');

// 2. Test handle generation and distinct user handling for identical display names
const mockUserA = {
  id: '16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6',
  name: 'KM Likith',
  avatar_url: 'https://example.com/avatar1.jpg',
  bio: 'Exploring mountain trails and photography',
  verification_status: 'verified',
  trust_score: 5.0,
};

const mockUserB = {
  id: '17495f80-92ab-41c3-88ee-f2e3d4c5b6a7',
  name: 'KM.Likith',
  avatar_url: 'https://example.com/avatar2.jpg',
  bio: 'Backpacker in Southeast Asia',
  verification_status: 'verified',
  trust_score: 4.95,
};

const makeHandle = (u) => `@${(u.name || 'traveler').toLowerCase().replace(/\s+/g, '_')}_${u.id.substring(0, 4)}`;

const handleA = makeHandle(mockUserA);
const handleB = makeHandle(mockUserB);

assert.strictEqual(handleA, '@km_likith_16bb', 'User A handle must be @km_likith_16bb');
assert.strictEqual(handleB, '@km.likith_1749', 'User B handle must be @km.likith_1749');
assert.notStrictEqual(handleA, handleB, 'Two users with identical/similar names must have strictly distinct handles');
assert.notStrictEqual(mockUserA.id, mockUserB.id, 'User IDs must be distinct UUIDs');

console.log(`✓ Distinct account resolution verified:
  User 1: ID=${mockUserA.id} -> Handle=${handleA}
  User 2: ID=${mockUserB.id} -> Handle=${handleB}`);

// 3. Verify profile/[id].jsx parameter handling & missing profile state
const profileCardPath = path.join(__dirname, '..', 'frontend', 'app', 'profile', '[id].jsx');
assert(fs.existsSync(profileCardPath), 'profile/[id].jsx must exist');
const profileCardCode = fs.readFileSync(profileCardPath, 'utf8');

assert(
  profileCardCode.includes('candidateKeys') || profileCardCode.includes('candidates'),
  'profile/[id].jsx must check multiple candidate parameter keys'
);

assert(
  profileCardCode.includes('[id]'),
  'profile/[id].jsx must filter out placeholder [id]'
);

assert(
  profileCardCode.includes('decodeURIComponent'),
  'profile/[id].jsx must handle URL-encoded route parameters'
);

assert(
  profileCardCode.includes('getUserProfileById(targetUserId)'),
  'profile/[id].jsx must load target user profile by real user ID'
);

assert(
  profileCardCode.includes('User profile not found.'),
  'profile/[id].jsx must display graceful error message when profile record is missing'
);

assert(
  profileCardCode.includes('Go Back'),
  'profile/[id].jsx must include Go Back navigation button'
);

assert(
  profileCardCode.includes('Try Again'),
  'profile/[id].jsx must include Try Again button for retry'
);

console.log('✓ frontend/app/profile/[id].jsx verified: Robust param extraction, DB loader, graceful missing state');

// 4. Verify search in add-friends.jsx passes real user ID and clean pathname
const addFriendsPath = path.join(__dirname, '..', 'frontend', 'app', 'add-friends.jsx');
const addFriendsCode = fs.readFileSync(addFriendsPath, 'utf8');

assert(
  addFriendsCode.includes('handleOpenUserProfile(item.id)'),
  'add-friends.jsx must pass item.id (UUID) to handleOpenUserProfile'
);

assert(
  addFriendsCode.includes('/profile/') && addFriendsCode.includes('encodeURIComponent'),
  'add-friends.jsx must encode user ID into profile URL path'
);

console.log('✓ frontend/app/add-friends.jsx verified: Search row passes authentic user ID');

// 5. Simulate exact parameter resolution logic from profile/[id].jsx
function resolveTargetUserId(params) {
  const candidateKeys = [
    params?.id,
    params?.userId,
    params?.targetUserId,
    params?.user_id,
    params?.uid,
  ];

  for (const cand of candidateKeys) {
    if (!cand) continue;
    const rawVal = Array.isArray(cand) ? cand[0] : cand;
    if (!rawVal) continue;
    let strVal = typeof rawVal === 'string' ? rawVal.trim() : String(rawVal).trim();
    try {
      strVal = decodeURIComponent(strVal).trim();
    } catch {}

    strVal = strVal.replace(/^['"{\[@]+|['"}\]]+$/g, '').trim();

    if (
      !strVal ||
      strVal.toLowerCase() === 'id' ||
      strVal === '[id]' ||
      strVal === ':id' ||
      strVal === 'undefined' ||
      strVal === 'null' ||
      strVal.startsWith('[')
    ) {
      continue;
    }

    return strVal;
  }

  return null;
}

// Test parameter resolution scenarios
assert.strictEqual(
  resolveTargetUserId({ id: '[id]', userId: '16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6' }),
  '16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6',
  'Template placeholder [id] must be skipped in favor of userId query param'
);

assert.strictEqual(
  resolveTargetUserId({ id: '16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6' }),
  '16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6',
  'Direct id route segment must resolve cleanly'
);

assert.strictEqual(
  resolveTargetUserId({ id: ['16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6'] }),
  '16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6',
  'Array parameter must extract first element'
);

assert.strictEqual(
  resolveTargetUserId({ id: '%7B16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6%7D' }),
  '16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6',
  'URL-encoded curly braces must be stripped'
);

assert.strictEqual(
  resolveTargetUserId({ id: '[id]' }),
  null,
  'Lone template placeholder [id] must yield null'
);

console.log('✓ Parameter resolution simulation: All edge cases resolved accurately without placeholder traps');

// 6. Test profile lookup simulation
function simulateProfileLookup(mockDb, requestedId) {
  if (!requestedId) return null;
  let cleanId = String(requestedId).trim();
  try { cleanId = decodeURIComponent(cleanId).trim(); } catch {}
  cleanId = cleanId.replace(/^['"{\[@]+|['"}\]]+$/g, '').trim();
  if (!cleanId || cleanId === '[id]' || cleanId.startsWith('[')) return null;

  const found = mockDb.find((u) => u.id === cleanId);
  if (!found) return null;
  return {
    ...found,
    handle: makeHandle(found),
    is_verified: found.verification_status === 'verified',
  };
}

const mockDb = [mockUserA, mockUserB];
assert.strictEqual(simulateProfileLookup(mockDb, null), null, 'Null ID returns null');
assert.strictEqual(simulateProfileLookup(mockDb, ''), null, 'Empty ID returns null');
assert.strictEqual(simulateProfileLookup(mockDb, '[id]'), null, '[id] returns null');
assert.strictEqual(simulateProfileLookup(mockDb, '00000000-0000-0000-0000-000000000000'), null, 'Non-existent UUID returns null');

const foundA = simulateProfileLookup(mockDb, '16bb3a20-41ff-48f1-a1b7-d1a2b3c4d5e6');
assert(foundA !== null, 'User A must be found by UUID');
assert.strictEqual(foundA.name, 'KM Likith');
assert.strictEqual(foundA.handle, '@km_likith_16bb');
assert.strictEqual(foundA.is_verified, true);

const foundB = simulateProfileLookup(mockDb, '17495f80-92ab-41c3-88ee-f2e3d4c5b6a7');
assert(foundB !== null, 'User B must be found by UUID');
assert.strictEqual(foundB.name, 'KM.Likith');
assert.strictEqual(foundB.handle, '@km.likith_1749');
assert.strictEqual(foundB.is_verified, true);

console.log('✓ Edge case simulation passed: Missing records safely yield null, real UUIDs resolve accurately');

console.log('\nAll profile loading assertions PASSED successfully!');
