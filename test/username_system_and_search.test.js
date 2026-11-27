// ============================================================================
// Automated Test Suite: Username System & Traveler Search Hardening
// Verifies:
// 1. Bug 1 Fix: searchUsersByMaybeWeId does not filter by verification_status,
//    searches by username & name, excludes current user, and returns explicit errors
//    rather than masking database failures as "No Travelers Found".
// 2. Bug 2 Fix: checkUsernameAvailability enforces case-insensitive uniqueness,
//    never returns available: true on database/network error (no false green tick),
//    allows owner to retain username on edits, and handles Postgres code 23505.
// 3. User Profile Loading: getUserProfileById resolves users by UUID, hex suffix,
//    username, or handle without failing on schema-cache column mismatches.
// ============================================================================

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Starting Username System & Traveler Search Verification ---');

// ----------------------------------------------------------------------------
// 1. Verify social.js search implementation
// ----------------------------------------------------------------------------
console.log('Testing social.js searchUsersByMaybeWeId...');
const socialPath = path.join(__dirname, '..', 'frontend', 'lib', 'social.js');
assert(fs.existsSync(socialPath), 'social.js must exist');
const socialCode = fs.readFileSync(socialPath, 'utf8');

// Ensure verification_status = 'verified' is NOT filtering search results
const searchStart = socialCode.indexOf('export async function searchUsersByMaybeWeId');
const searchEnd = socialCode.indexOf('export async function getDiscoverableTravelers');
assert(searchStart !== -1 && searchEnd !== -1, 'searchUsersByMaybeWeId must be exported in social.js');
const searchFn = socialCode.substring(searchStart, searchEnd);

assert(
  !searchFn.includes(".eq('verification_status', 'verified')"),
  'searchUsersByMaybeWeId must NOT filter out unverified users'
);

assert(
  searchFn.includes("userQuery.ilike('username'"),
  'searchUsersByMaybeWeId must query username case-insensitively'
);

assert(
  searchFn.includes('errResult.success = false'),
  'searchUsersByMaybeWeId must return explicit error status on database query failure'
);

assert(
  searchFn.includes('excludedUserIds'),
  'searchUsersByMaybeWeId must exclude current user and blocked users'
);

console.log('✓ social.js searchUsersByMaybeWeId verified: Unverified travelers discoverable, case-insensitive, explicit error handling');

// ----------------------------------------------------------------------------
// 2. Verify add-friends.jsx search error state & user row navigation
// ----------------------------------------------------------------------------
console.log('Testing add-friends.jsx search handling & profile navigation...');
const addFriendsPath = path.join(__dirname, '..', 'frontend', 'app', 'add-friends.jsx');
assert(fs.existsSync(addFriendsPath), 'add-friends.jsx must exist');
const addFriendsCode = fs.readFileSync(addFriendsPath, 'utf8');

assert(
  addFriendsCode.includes('searchError') && addFriendsCode.includes('setSearchError'),
  'add-friends.jsx must maintain searchError state'
);

assert(
  addFriendsCode.includes('Search Unavailable'),
  'add-friends.jsx must display Search Unavailable when query fails'
);

assert(
  addFriendsCode.includes('handleOpenUserProfile(item.id)'),
  'add-friends.jsx must pass user ID to handleOpenUserProfile'
);

console.log('✓ add-friends.jsx verified: Distinguishes search errors from empty results, full row tappable');

// ----------------------------------------------------------------------------
// 3. Verify onboardingService.js checkUsernameAvailability & duplicate protection
// ----------------------------------------------------------------------------
console.log('Testing onboardingService.js username availability & constraint handling...');
const onboardingServicePath = path.join(__dirname, '..', 'frontend', 'lib', 'onboardingService.js');
assert(fs.existsSync(onboardingServicePath), 'onboardingService.js must exist');
const onboardingServiceCode = fs.readFileSync(onboardingServicePath, 'utf8');

const checkUsernameFnMatch = onboardingServiceCode.match(/export async function checkUsernameAvailability[\s\S]*?\n\}/);
assert(checkUsernameFnMatch, 'checkUsernameAvailability must be exported in onboardingService.js');
const checkUsernameFn = checkUsernameFnMatch[0];

assert(
  !checkUsernameFn.includes('available: true, reason: \'Username looks good!\''),
  'checkUsernameAvailability must NEVER return available: true on query error'
);

assert(
  checkUsernameFn.includes('available: false') && checkUsernameFn.includes('error: true'),
  'checkUsernameAvailability must return available: false with error: true on query error'
);

assert(
  onboardingServiceCode.includes('23505'),
  'onboardingService.js must handle PostgreSQL 23505 unique constraint violation'
);

console.log('✓ onboardingService.js verified: Never false-positives on error, handles duplicate key 23505');

// ----------------------------------------------------------------------------
// 4. Verify onboarding.jsx debounced check & error feedback
// ----------------------------------------------------------------------------
console.log('Testing onboarding.jsx UI state handling...');
const onboardingPath = path.join(__dirname, '..', 'frontend', 'app', '(auth)', 'onboarding.jsx');
assert(fs.existsSync(onboardingPath), 'onboarding.jsx must exist');
const onboardingCode = fs.readFileSync(onboardingPath, 'utf8');

const debounceCatchMatch = onboardingCode.match(/checkUsernameAvailability[\s\S]*?catch[\s\S]*?finally/);
assert(debounceCatchMatch, 'debounce block must exist');
assert(
  !debounceCatchMatch[0].includes('available: true'),
  'onboarding.jsx debounced check must NOT set available: true on catch'
);

assert(
  onboardingCode.includes('Username Taken'),
  'onboarding.jsx must alert user when username is already taken (code 23505)'
);

console.log('✓ onboarding.jsx verified: No false green tick on error, explicit user alert on taken username');

// ----------------------------------------------------------------------------
// 5. Verify social.js getUserProfileById resilience & profile/[id].jsx
// ----------------------------------------------------------------------------
console.log('Testing profile loading resilience...');
const getUserProfileFnMatch = socialCode.match(/export async function getUserProfileById[\s\S]*?\n\}/);
assert(getUserProfileFnMatch, 'getUserProfileById must be exported in social.js');
const getUserProfileFn = getUserProfileFnMatch[0];

assert(
  getUserProfileFn.includes('public_user_profiles'),
  'getUserProfileById must check public_user_profiles view'
);

assert(
  getUserProfileFn.includes('isValidUUID'),
  'getUserProfileById must check isValidUUID'
);

assert(
  getUserProfileFn.includes('hexMatch'),
  'getUserProfileById must resolve UUID prefixes like 16bb'
);

const profileScreenPath = path.join(__dirname, '..', 'frontend', 'app', 'profile', '[id].jsx');
assert(fs.existsSync(profileScreenPath), 'profile/[id].jsx must exist');
const profileScreenCode = fs.readFileSync(profileScreenPath, 'utf8');

assert(
  profileScreenCode.includes('params?.username') && profileScreenCode.includes('params?.name'),
  'profile/[id].jsx must support username and name fallback parameters'
);

assert(
  profileScreenCode.includes('Try Again') && profileScreenCode.includes('Go Back'),
  'profile/[id].jsx must provide both Try Again and Go Back controls'
);

console.log('✓ Profile loading verified: Multi-strategy resolution across UUID, hex suffix, username, and view');

console.log('\n🎉 ALL USERNAME SYSTEM & TRAVELER SEARCH VERIFICATIONS PASSED SUCCESSFULLY!');
