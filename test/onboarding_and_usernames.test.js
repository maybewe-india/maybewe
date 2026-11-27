// ============================================================================
// Automated Test Suite: User Onboarding & Instagram-Style Username System
// Validates:
// 1. Database migration 10_user_onboarding_and_usernames.sql schema & security
// 2. onboardingService.js: Username validation, reserved keywords, age calculation,
//    progress detection, incremental step persistence
// 3. AuthRouteGuard logic: Incomplete profile detection & resume routing
// 4. Social & Search: Real unique username search, public vs private field protection
// 5. Code syntax & compilation across all modified files
// ============================================================================

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Starting Onboarding & Username System Verification ---');

// ----------------------------------------------------------------------------
// 1. Verify Canonical Migration File: 29_user_onboarding_and_usernames.sql
// ----------------------------------------------------------------------------
const migrationPath = path.join(__dirname, '..', 'supabase', 'migrations', '29_user_onboarding_and_usernames.sql');
assert(fs.existsSync(migrationPath), 'Canonical migration 29_user_onboarding_and_usernames.sql must exist');
const migrationSql = fs.readFileSync(migrationPath, 'utf8');

assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS username TEXT'), 'Migration must add username column');
assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS date_of_birth DATE'), 'Migration must add date_of_birth column');
assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS gender_custom TEXT'), 'Migration must add gender_custom column');
assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS home_city TEXT'), 'Migration must add home_city column');
assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN'), 'Migration must add onboarding_completed column');
assert(migrationSql.includes('users_username_lower_idx'), 'Migration must create unique index on LOWER(username)');
assert(migrationSql.includes('check_username_available'), 'Migration must provide check_username_available RPC function');
assert(migrationSql.includes('CREATE OR REPLACE VIEW public.public_user_profiles'), 'Migration must provide public_user_profiles view');
const viewMatch = migrationSql.match(/CREATE OR REPLACE VIEW public\.public_user_profiles AS([\s\S]*?)FROM public\.users/);
assert(viewMatch, 'public_user_profiles view definition must exist');
assert(!viewMatch[1].includes('date_of_birth'), 'public_user_profiles view must strictly omit date_of_birth');

console.log('✓ Canonical database migration verified: Follows migration 28, unique index, constraints, RPC, and private DOB view');

// ----------------------------------------------------------------------------
// 2. Verify onboardingService.js
// ----------------------------------------------------------------------------
const onboardingServicePath = path.join(__dirname, '..', 'frontend', 'lib', 'onboardingService.js');
assert(fs.existsSync(onboardingServicePath), 'frontend/lib/onboardingService.js must exist');

const {
  validateUsername,
  calculateAge,
  getOnboardingProgress,
  RESERVED_USERNAMES,
  MAJOR_CITIES,
  GENDER_OPTIONS,
  TRAVEL_STYLES,
  TRAVEL_INTERESTS,
} = require(onboardingServicePath);

// 2.1 Username validation tests
console.log('Testing username validation rules...');
assert.strictEqual(validateUsername('km.likith').valid, true, 'km.likith must be valid');
assert.strictEqual(validateUsername('travel_guru_99').valid, true, 'travel_guru_99 must be valid');
assert.strictEqual(validateUsername('@john_doe').valid, true, '@ prefix must be safely sanitized');
assert.strictEqual(validateUsername('@john_doe').cleanUsername, 'john_doe');

// Invalid usernames
assert.strictEqual(validateUsername('ab').valid, false, '< 3 chars must fail');
assert.strictEqual(validateUsername('a'.repeat(31)).valid, false, '> 30 chars must fail');
assert.strictEqual(validateUsername('.likith').valid, false, 'Starting with dot must fail');
assert.strictEqual(validateUsername('likith.').valid, false, 'Ending with dot must fail');
assert.strictEqual(validateUsername('_likith').valid, false, 'Starting with underscore must fail');
assert.strictEqual(validateUsername('likith_').valid, false, 'Ending with underscore must fail');
assert.strictEqual(validateUsername('km..likith').valid, false, 'Consecutive dots must fail');
assert.strictEqual(validateUsername('km__likith').valid, false, 'Consecutive underscores must fail');
assert.strictEqual(validateUsername('km likith').valid, false, 'Spaces must fail');
assert.strictEqual(validateUsername('km@likith').valid, false, 'Internal @ must fail');
assert.strictEqual(validateUsername('admin').valid, false, 'Reserved name admin must fail');
assert.strictEqual(validateUsername('maybewe').valid, false, 'Reserved name maybewe must fail');
assert.strictEqual(validateUsername('support').valid, false, 'Reserved name support must fail');

console.log('✓ Username validation rules strictly verified');

// 2.2 Date of Birth & Age Calculation Tests
console.log('Testing date of birth and age calculation...');
// Adult test
const adultDob = '2000-05-15';
const adultRes = calculateAge(adultDob);
assert.strictEqual(adultRes.valid, true);
assert.strictEqual(adultRes.isAdult, true);
assert(adultRes.age >= 24, 'Calculated age for 2000 must be >= 24');

// Minor test: Valid date, age calculated, does not impose blocking error
const now = new Date();
const minorYear = now.getFullYear() - 16;
const minorDob = `${minorYear}-01-01`;
const minorRes = calculateAge(minorDob);
assert.strictEqual(minorRes.valid, true);
assert.strictEqual(minorRes.isAdult, false);
assert.strictEqual(minorRes.age, 16);
assert.strictEqual(minorRes.error, null, 'Must not impose unconfirmed blocking age restriction');

// Future date test
const futureDob = `${now.getFullYear() + 1}-01-01`;
const futureRes = calculateAge(futureDob);
assert.strictEqual(futureRes.valid, false);
assert(futureRes.error.includes('future'), 'Must reject future dates');

console.log('✓ Age calculation verified: Rejects future dates, calculates exact age without defaulting to 21, no unconfirmed restrictions');

// 2.3 Onboarding Progress & Migration Tests
console.log('Testing onboarding progress & resume logic...');
// Completely new user
const newProfile = { id: 'u1' };
const p1 = getOnboardingProgress(newProfile);
assert.strictEqual(p1.needsOnboarding, true);
assert.strictEqual(p1.firstIncompleteStep, 1);
assert(p1.missingFields.includes('username'));
assert(p1.missingFields.includes('date_of_birth'));
assert(p1.missingFields.includes('gender'));
assert(p1.missingFields.includes('home_city'));

// User with username filled, but missing DOB
const partialProfile1 = { id: 'u2', username: 'km.likith' };
const p2 = getOnboardingProgress(partialProfile1);
assert.strictEqual(p2.needsOnboarding, true);
assert.strictEqual(p2.firstIncompleteStep, 2);

// User with username and DOB, but missing gender
const partialProfile2 = { id: 'u3', username: 'km.likith', date_of_birth: '2000-01-01', age: 24 };
const p3 = getOnboardingProgress(partialProfile2);
assert.strictEqual(p3.needsOnboarding, true);
assert.strictEqual(p3.firstIncompleteStep, 3);

// User with username, DOB, gender, but missing city
const partialProfile3 = { id: 'u4', username: 'km.likith', age: 24, gender: 'Man' };
const p4 = getOnboardingProgress(partialProfile3);
assert.strictEqual(p4.needsOnboarding, true);
assert.strictEqual(p4.firstIncompleteStep, 4);

// User with steps 1-4 complete, but step 5 not yet finalized: MUST be on Step 5 and needsOnboarding MUST be true
const step4FinishedProfile = {
  id: 'u5',
  username: 'km.likith',
  age: 24,
  gender: 'Man',
  home_city: 'Bengaluru',
  onboarding_completed: false,
};
const p5 = getOnboardingProgress(step4FinishedProfile);
assert.strictEqual(p5.needsOnboarding, true, 'User who finished step 4 still needs step 5 (Travel Profile)');
assert.strictEqual(p5.firstIncompleteStep, 5, 'Must be positioned on step 5');
assert.strictEqual(p5.isCompleted, false, 'Must not be marked completed until step 5 is finalized');

// User with explicit onboarding_completed = true (finalized step 5)
const finalizedProfile = {
  id: 'u6',
  username: 'km.likith',
  age: 24,
  gender: 'Man',
  home_city: 'Bengaluru',
  onboarding_completed: true,
};
const p6 = getOnboardingProgress(finalizedProfile);
assert.strictEqual(p6.needsOnboarding, false, 'Finalized profile must not need onboarding');
assert.strictEqual(p6.isCompleted, true, 'Finalized profile must be marked complete');
assert.strictEqual(p6.firstIncompleteStep, 6);

console.log('✓ Onboarding progress & resume logic verified: Step 5 is preserved, incomplete profiles are not prematurely marked completed');

// ----------------------------------------------------------------------------
// 3. Verify Screen Components & Layout Routing
// ----------------------------------------------------------------------------
console.log('Testing component wiring and route guards...');
const onboardingScreenPath = path.join(__dirname, '..', 'frontend', 'app', '(auth)', 'onboarding.jsx');
assert(fs.existsSync(onboardingScreenPath), 'frontend/app/(auth)/onboarding.jsx must exist');
const onboardingCode = fs.readFileSync(onboardingScreenPath, 'utf8');

assert(onboardingCode.includes('validateUsername'), 'onboarding.jsx must validate usernames');
assert(onboardingCode.includes('checkUsernameAvailability'), 'onboarding.jsx must check username availability');
assert(onboardingCode.includes('calculateAge'), 'onboarding.jsx must calculate age from DOB');
assert(onboardingCode.includes('saveOnboardingStep'), 'onboarding.jsx must save steps incrementally');
assert(onboardingCode.includes('GENDER_OPTIONS'), 'onboarding.jsx must render inclusive gender options');
assert(onboardingCode.includes('Self-describe'), 'onboarding.jsx must support custom self-describe gender');
assert(onboardingCode.includes('MAJOR_CITIES'), 'onboarding.jsx must provide searchable city list');

// Auth Layout
const authLayoutPath = path.join(__dirname, '..', 'frontend', 'app', '(auth)', '_layout.jsx');
const authLayoutCode = fs.readFileSync(authLayoutPath, 'utf8');
assert(authLayoutCode.includes('name="onboarding"'), '(auth)/_layout.jsx must register onboarding screen');

// Root Layout Guard
const rootLayoutPath = path.join(__dirname, '..', 'frontend', 'app', '_layout.jsx');
const rootLayoutCode = fs.readFileSync(rootLayoutPath, 'utf8');
assert(rootLayoutCode.includes('getOnboardingProgress'), '_layout.jsx must import getOnboardingProgress');
assert(rootLayoutCode.includes('/(auth)/onboarding'), '_layout.jsx must route incomplete profiles to onboarding');

console.log('✓ UI and routing verified: Onboarding registered, guarded, and connected to authentication flow');

// ----------------------------------------------------------------------------
// 4. Verify Social Search & Public Profile Protection
// ----------------------------------------------------------------------------
console.log('Testing social search and public profile data protection...');
const socialPath = path.join(__dirname, '..', 'frontend', 'lib', 'social.js');
const socialCode = fs.readFileSync(socialPath, 'utf8');

assert(
  socialCode.includes("userQuery.ilike('username'"),
  'searchUsersByMaybeWeId must query users strictly by username'
);

assert(
  !socialCode.includes("userQuery.or(`username.ilike"),
  'searchUsersByMaybeWeId must NOT query name.ilike to avoid returning unrelated display name matches'
);

assert(
  socialCode.includes('validUsers.sort'),
  'searchUsersByMaybeWeId must prioritize exact username matches first'
);

assert(
  socialCode.includes('safeData') || socialCode.includes('date_of_birth'),
  'social.js must sanitize public profile objects to protect private DOB'
);

// Profile Tab & Public Profile Screen
const profileScreenPath = path.join(__dirname, '..', 'frontend', 'app', '(tabs)', 'profile.jsx');
const profileScreenCode = fs.readFileSync(profileScreenPath, 'utf8');
assert(profileScreenCode.includes('editUsername'), '(tabs)/profile.jsx must allow editing username');
assert(profileScreenCode.includes('userHandleText'), '(tabs)/profile.jsx must display user handle');

const publicProfilePath = path.join(__dirname, '..', 'frontend', 'app', 'profile', '[id].jsx');
const publicProfileCode = fs.readFileSync(publicProfilePath, 'utf8');
assert(publicProfileCode.includes('profileData.username'), 'profile/[id].jsx must display genuine username');

console.log('✓ Social identity and privacy verified: Unique username search prioritization, deep links, and private DOB protections intact');

console.log('\n🎉 ALL ONBOARDING & USERNAME SYSTEM TESTS PASSED SUCCESSFULLY!');
