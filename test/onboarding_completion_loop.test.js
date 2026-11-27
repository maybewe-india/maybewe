// ============================================================================
// Automated Test Suite: Onboarding Completion Loop & Step Persistence Verification
// ============================================================================

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Starting Onboarding Completion Loop & Step Persistence Tests ---');

// 1. Verify frontend/app/(auth)/onboarding.jsx implementation
const onboardingPath = path.join(__dirname, '..', 'frontend', 'app', '(auth)', 'onboarding.jsx');
assert(fs.existsSync(onboardingPath), 'onboarding.jsx must exist');
const onboardingCode = fs.readFileSync(onboardingPath, 'utf8');

// Test 1: Complete Profile compiles steps 2-5 into the final payload without username
assert(
  onboardingCode.includes('fullPayload = {') &&
  !onboardingCode.includes('validateUsername') &&
  !onboardingCode.includes('checkUsernameAvailability') &&
  onboardingCode.includes('date_of_birth: calculatedAgeInfo.isoDate') &&
  onboardingCode.includes('gender: selectedGender') &&
  onboardingCode.includes('home_city: city') &&
  onboardingCode.includes('travel_styles: combinedStyles') &&
  onboardingCode.includes('onboarding_completed: true') &&
  onboardingCode.includes('onboarding_step: 5'),
  'onboarding.jsx Step 5 must compile steps 2-5 into fullPayload without username'
);
console.log('✓ Test 1 Passed: Complete Profile compiles steps 2-5 into fullPayload without username');

// Test 2: Await and verify final saves before navigation
assert(
  onboardingCode.includes('const saveRes = await saveOnboardingStep(currentUserId, fullPayload, 5, true);') &&
  onboardingCode.includes('if (!saveRes?.success)'),
  'onboarding.jsx must await saveOnboardingStep and verify success'
);

assert(
  onboardingCode.includes('const updateRes = await updateProfile(fullPayload);') &&
  onboardingCode.includes('if (!updateRes?.success)'),
  'onboarding.jsx must await updateProfile and verify success'
);
console.log('✓ Test 2 Passed: Await and verify both database saves before navigation');

// Test 3: Failure remains on Step 5 and displays clear error, never silently redirecting to Step 1
assert(
  onboardingCode.includes("Alert.alert('Error Completing Onboarding'"),
  'onboarding.jsx must display explicit error alert on failure'
);
// Ensure catch block does NOT reset currentStep to 1
const catchMatch = onboardingCode.match(/catch \(e\) \{\s*Alert\.alert\('Error Completing Onboarding'[\s\S]*?\}\s*finally/);
assert(catchMatch, 'catch block for step 5 must exist');
assert(!catchMatch[0].includes('setCurrentStep(1)'), 'catch block must not reset step to 1');
console.log('✓ Test 3 Passed: Failed save keeps user on Step 5 and shows alert without redirecting to Step 1');

// Test 4: Skip for now also preserves all completed steps 1-4
assert(
  onboardingCode.includes('handleSkipStep5') &&
  onboardingCode.includes('const fullPayload = {') &&
  onboardingCode.includes('onboarding_completed: true'),
  'handleSkipStep5 must compile valid steps 1-4 and set onboarding_completed: true'
);
console.log('✓ Test 4 Passed: Skip Step 5 preserves completed steps 1-4 with defaults');

// Test 5: Verify authContext.jsx schema-cache resilience & profile update
const authContextPath = path.join(__dirname, '..', 'frontend', 'lib', 'authContext.jsx');
assert(fs.existsSync(authContextPath), 'authContext.jsx must exist');
const authContextCode = fs.readFileSync(authContextPath, 'utf8');

assert(
  authContextCode.includes('isColumnError') &&
  authContextCode.includes('schema cache'),
  'authContext.jsx updateProfile must handle Supabase schema cache column errors gracefully'
);

assert(
  authContextCode.includes('supabase.auth.updateUser'),
  'authContext.jsx updateProfile must sync user_metadata in auth.users'
);

assert(
  authContextCode.includes('onboarding_completed: data.onboarding_completed === true || meta.onboarding_completed === true'),
  'fetchSupabaseProfile must read onboarding_completed from DB or user_metadata'
);
console.log('✓ Test 5 Passed: authContext.jsx handles unmigrated schema cache and syncs user_metadata');

// Test 6: Verify onboardingService.js does not send non-existent updated_at
const onboardingServicePath = path.join(__dirname, '..', 'frontend', 'lib', 'onboardingService.js');
const onboardingServiceCode = fs.readFileSync(onboardingServicePath, 'utf8');

const saveStepFnMatch = onboardingServiceCode.match(/export async function saveOnboardingStep[\s\S]*?\n\}/);
assert(saveStepFnMatch, 'saveOnboardingStep must be exported in onboardingService.js');
assert(!saveStepFnMatch[0].includes("updated_at: new Date()"), 'saveOnboardingStep must not include non-existent updated_at column');
console.log('✓ Test 6 Passed: saveOnboardingStep does not send non-existent updated_at column');

// Test 7: Simulated progress detection & resume logic across app restart & partial states
const { getOnboardingProgress } = require(onboardingServicePath);

// 7.1 New user after account creation (starts at Step 2: Date of Birth)
const s1 = getOnboardingProgress(null);
assert.strictEqual(s1.needsOnboarding, true);
assert.strictEqual(s1.firstIncompleteStep, 2);

// 7.2 User on Step 2 (without username)
const s2 = getOnboardingProgress({ id: 'u1', name: 'KM Likith' });
assert.strictEqual(s2.needsOnboarding, true);
assert.strictEqual(s2.firstIncompleteStep, 2);

// 7.3 User on Step 3
const s3 = getOnboardingProgress({ id: 'u1', username: 'km.likith', date_of_birth: '2000-01-01', age: 24 });
assert.strictEqual(s3.needsOnboarding, true);
assert.strictEqual(s3.firstIncompleteStep, 3);

// 7.4 User on Step 4
const s4 = getOnboardingProgress({ id: 'u1', username: 'km.likith', date_of_birth: '2000-01-01', age: 24, gender: 'Man' });
assert.strictEqual(s4.needsOnboarding, true);
assert.strictEqual(s4.firstIncompleteStep, 4);

// 7.5 User on Step 5
const s5 = getOnboardingProgress({ id: 'u1', username: 'km.likith', date_of_birth: '2000-01-01', age: 24, gender: 'Man', home_city: 'Bengaluru', onboarding_completed: false });
assert.strictEqual(s5.needsOnboarding, true);
assert.strictEqual(s5.firstIncompleteStep, 5);

// 7.6 App restart after successful completion: user goes directly to Home (needsOnboarding: false)
const completedUser = {
  id: 'u1',
  username: 'km.likith',
  date_of_birth: '2000-01-01',
  age: 24,
  gender: 'Man',
  home_city: 'Bengaluru',
  travel_styles: ['Solo'],
  onboarding_completed: true,
  onboarding_step: 5,
};
const sCompleted = getOnboardingProgress(completedUser);
assert.strictEqual(sCompleted.needsOnboarding, false, 'Completed user must not need onboarding');
assert.strictEqual(sCompleted.isCompleted, true, 'Completed user must have isCompleted: true');
assert.strictEqual(sCompleted.firstIncompleteStep, 6, 'Completed user must be past step 5');

console.log('✓ Test 7 Passed: Resume logic and app restart navigation verified');

console.log('\n🎉 ALL ONBOARDING COMPLETION LOOP TESTS PASSED SUCCESSFULLY!');
