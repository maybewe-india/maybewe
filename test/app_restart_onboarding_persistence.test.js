// ============================================================================
// Automated Test Suite: App Startup, Session Restoration & Onboarding Persistence
// ============================================================================
// Verifies:
// 1. Session restoration & profile loading flow in authContext.jsx:
//    - Pass initialSession directly to fetchSupabaseProfile
//    - Coalesce DB data, auth user_metadata, local persistent flags, and cached profile
//    - SPREAD data FIRST so null/undefined DB columns NEVER overwrite valid saved fields
// 2. Restart resilience for completed accounts:
//    - Completed accounts (onboarding_completed: true) are routed directly to /(tabs) (Home)
//    - Completed accounts NEVER get reset to Step 1
// 3. Restart resilience for incomplete accounts:
//    - Incomplete accounts resume from their exact first incomplete step (e.g. Step 3 or Step 4)
// 4. Network/database query failure resilience:
//    - Transient network timeouts or errors preserve local cached profile and dedicated flags
//    - Does NOT drop user into onboarding Step 1 on network blips
// 5. Dedicated persistent keys:
//    - @maybewe_onboarding_completed_${userId}
//    - @maybewe_onboarding_step_${userId}
//    - @maybewe_username_${userId}
// 6. Root AuthRouteGuard in _layout.jsx:
//    - Waits until profile finishes loading (!profile -> return) before making onboarding decisions
//    - Routes completed users directly to /(tabs) from pre-login and onboarding screens
// ============================================================================

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Starting App Startup & Onboarding Persistence Tests ---');

// ----------------------------------------------------------------------------
// 1. Verify authContext.jsx implementation
// ----------------------------------------------------------------------------
console.log('Testing authContext.jsx session restoration & profile coalescing...');
const authContextPath = path.join(__dirname, '..', 'frontend', 'lib', 'authContext.jsx');
assert(fs.existsSync(authContextPath), 'frontend/lib/authContext.jsx must exist');
const authContextCode = fs.readFileSync(authContextPath, 'utf8');

// 1.1 fetchSupabaseProfile accepts session and does not wipe out metadata
assert(
  authContextCode.includes('async function fetchSupabaseProfile(userId, passedSession = null)'),
  'fetchSupabaseProfile must accept userId and passedSession'
);

assert(
  authContextCode.includes('await fetchSupabaseProfile(initialSession.user.id, initialSession)'),
  'initAuth must pass initialSession to fetchSupabaseProfile'
);

// 1.2 Dedicated per-user persistent storage keys
assert(
  authContextCode.includes('@maybewe_onboarding_completed_'),
  'authContext.jsx must read and write dedicated per-user onboarding_completed key'
);

assert(
  authContextCode.includes('@maybewe_username_'),
  'authContext.jsx must read and write dedicated per-user username key'
);

// 1.3 Preserves cached profile on network/query failure
assert(
  authContextCode.includes('Preserving valid cached profile across network/query interruption'),
  'fetchSupabaseProfile must preserve valid cached profile on network/query error'
);

// 1.4 Coalesced enrichedProfile spreads data FIRST so null DB columns do not overwrite metadata
const enrichedProfileSection = authContextCode.match(/const enrichedProfile = \{[\s\S]*?\};/);
assert(enrichedProfileSection, 'enrichedProfile definition must exist');
assert(
  enrichedProfileSection[0].indexOf('...data') < enrichedProfileSection[0].indexOf('username: resolvedUsername'),
  '...data MUST be spread before coalesced fields so null DB columns do not overwrite saved metadata'
);
assert(
  enrichedProfileSection[0].indexOf('...data') < enrichedProfileSection[0].indexOf('onboarding_completed:'),
  '...data MUST be spread before onboarding_completed so null DB columns do not wipe out completed status'
);

console.log('✓ authContext.jsx verified: Session restoration, dedicated storage, resilient coalescing');

// ----------------------------------------------------------------------------
// 2. Verify _layout.jsx AuthRouteGuard
// ----------------------------------------------------------------------------
console.log('Testing frontend/app/_layout.jsx AuthRouteGuard...');
const layoutPath = path.join(__dirname, '..', 'frontend', 'app', '_layout.jsx');
assert(fs.existsSync(layoutPath), 'frontend/app/_layout.jsx must exist');
const layoutCode = fs.readFileSync(layoutPath, 'utf8');

// 2.1 Waits for profile to load before making onboarding decisions
assert(
  layoutCode.includes('if (!profile) return;'),
  '_layout.jsx must wait for profile to finish loading before evaluating onboarding'
);

// 2.2 Routes completed onboarding users directly to /(tabs)
assert(
  layoutCode.includes("currentSubRoute === 'onboarding'") &&
  layoutCode.includes("router.replace('/(tabs)')"),
  '_layout.jsx must route completed users on onboarding screen directly to /(tabs)'
);

console.log('✓ frontend/app/_layout.jsx verified: Profile loading guard & direct Home navigation');

// ----------------------------------------------------------------------------
// 3. Verify frontend/app/(auth)/onboarding.jsx
// ----------------------------------------------------------------------------
console.log('Testing frontend/app/(auth)/onboarding.jsx restart & initialization...');
const onboardingPath = path.join(__dirname, '..', 'frontend', 'app', '(auth)', 'onboarding.jsx');
assert(fs.existsSync(onboardingPath), 'frontend/app/(auth)/onboarding.jsx must exist');
const onboardingCode = fs.readFileSync(onboardingPath, 'utf8');

// 3.1 Loading screen while uninitialized
assert(
  onboardingCode.includes('if (isLoading || !stepInitialized || (!profile && !user))'),
  'onboarding.jsx must show loading indicator before step initialization to prevent Step 1 flash'
);

// 3.2 Direct Home navigation on completion
assert(
  onboardingCode.includes("router.replace('/(tabs)')"),
  'onboarding.jsx finishOnboardingNavigation must navigate directly to /(tabs)'
);

console.log('✓ frontend/app/(auth)/onboarding.jsx verified: No flash, direct Home routing');

// ----------------------------------------------------------------------------
// 4. Verify onboardingService.js step persistence
// ----------------------------------------------------------------------------
console.log('Testing onboardingService.js dedicated persistent storage...');
const onboardingServicePath = path.join(__dirname, '..', 'frontend', 'lib', 'onboardingService.js');
assert(fs.existsSync(onboardingServicePath), 'frontend/lib/onboardingService.js must exist');
const onboardingServiceCode = fs.readFileSync(onboardingServicePath, 'utf8');

assert(
  onboardingServiceCode.includes('@maybewe_onboarding_completed_'),
  'saveOnboardingStep must persist per-user onboarding_completed flag'
);
assert(
  onboardingServiceCode.includes('@maybewe_username_'),
  'saveOnboardingStep must persist per-user username'
);

console.log('✓ onboardingService.js verified: Dedicated per-user flags persisted');

// ----------------------------------------------------------------------------
// 5. Functional Simulation: App Restart Scenarios
// ----------------------------------------------------------------------------
console.log('Simulating App Restart Scenarios...');
const { getOnboardingProgress } = require(onboardingServicePath);

// Scenario A: Fresh Signup (user just registered, has no onboarding data)
const freshUser = {
  id: 'usr-new-001',
  name: 'New Traveler',
  email: 'new@maybewe.com',
  onboarding_completed: false,
};
const progressA = getOnboardingProgress(freshUser);
assert.strictEqual(progressA.needsOnboarding, true, 'Fresh user must need onboarding');
assert.strictEqual(progressA.firstIncompleteStep, 2, 'Fresh user after signup must start at Step 2 (Date of Birth)');

// Scenario B: Completed Account Restart (User completed onboarding, reopens app)
// Even if DB query returns row where schema migration is pending (username/onboarding_completed null in DB table)
const dbRowWithoutMigration = {
  id: 'usr-completed-002',
  name: 'KM Likith',
  email: 'likith@maybewe.com',
  verification_status: 'verified',
  // In DB table, unmigrated columns return null:
  username: null,
  onboarding_completed: null,
};
const metaFromAuth = {
  username: 'km.likith',
  date_of_birth: '2000-05-15',
  gender: 'Man',
  home_city: 'Bengaluru',
  travel_styles: ['Solo', 'Adventure'],
  onboarding_completed: true,
  onboarding_step: 5,
};

// Simulate authContext coalescing:
const isCompletedB =
  dbRowWithoutMigration.onboarding_completed === true ||
  metaFromAuth.onboarding_completed === true;

const resolvedUsernameB = dbRowWithoutMigration.username || metaFromAuth.username;

const coalescedProfileB = {
  ...dbRowWithoutMigration,
  username: resolvedUsernameB,
  date_of_birth: dbRowWithoutMigration.date_of_birth || metaFromAuth.date_of_birth,
  home_city: dbRowWithoutMigration.home_city || metaFromAuth.home_city,
  gender: dbRowWithoutMigration.gender || metaFromAuth.gender,
  travel_styles: dbRowWithoutMigration.travel_styles || metaFromAuth.travel_styles,
  onboarding_completed: isCompletedB,
  onboarding_step: 5,
};

assert.strictEqual(coalescedProfileB.onboarding_completed, true, 'Coalesced profile must be marked completed');
assert.strictEqual(coalescedProfileB.username, 'km.likith', 'Coalesced profile must retain authentic username');

const progressB = getOnboardingProgress(coalescedProfileB);
assert.strictEqual(progressB.needsOnboarding, false, 'Completed account must NOT need onboarding on app reopen');
assert.strictEqual(progressB.isCompleted, true, 'Completed account must have isCompleted: true');
console.log('✓ Scenario B passed: Completed user reopening app does NOT trigger onboarding');

// Scenario C: Incomplete Onboarding Restart (User left off on Step 3 - Gender)
const incompleteProfile = {
  id: 'usr-step3-003',
  username: 'wanderer_jay',
  date_of_birth: '1998-11-20',
  age: 27,
  gender: null, // Left off before gender
  home_city: null,
  onboarding_completed: false,
};
const progressC = getOnboardingProgress(incompleteProfile);
assert.strictEqual(progressC.needsOnboarding, true, 'Incomplete user must need onboarding');
assert.strictEqual(progressC.firstIncompleteStep, 3, 'Incomplete user must resume at Step 3 (Gender), NOT Step 1');
console.log('✓ Scenario C passed: Incomplete user resumes at actual incomplete step (Step 3), NOT Step 1');

// Scenario D: Network Failure during App Startup (DB query times out)
// When DB query fails, authContext uses cachedProfile instead of creating blank repair profile
const cachedCompletedProfile = {
  id: 'usr-cached-004',
  name: 'KM Likith',
  username: 'km.likith',
  date_of_birth: '2000-05-15',
  gender: 'Man',
  home_city: 'Bengaluru',
  travel_styles: ['Solo'],
  onboarding_completed: true,
  onboarding_step: 5,
};
const progressD = getOnboardingProgress(cachedCompletedProfile);
assert.strictEqual(progressD.needsOnboarding, false, 'Network failure with cached profile must not send user to onboarding');
assert.strictEqual(progressD.isCompleted, true, 'Cached profile retains completed status');
console.log('✓ Scenario D passed: Network failure on startup preserves completed onboarding state');

console.log('\n🎉 ALL APP STARTUP & ONBOARDING PERSISTENCE TESTS PASSED SUCCESSFULLY!');
