const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Starting 5-Step Username-Free Signup & Onboarding Flow Tests ---');

const root = path.join(__dirname, '..');
const signupCode = fs.readFileSync(path.join(root, 'frontend/app/(auth)/signup.jsx'), 'utf8');
const onboardingCode = fs.readFileSync(path.join(root, 'frontend/app/(auth)/onboarding.jsx'), 'utf8');
const loginCode = fs.readFileSync(path.join(root, 'frontend/app/(auth)/login.jsx'), 'utf8');
const layoutCode = fs.readFileSync(path.join(root, 'frontend/app/_layout.jsx'), 'utf8');
const authContextCode = fs.readFileSync(path.join(root, 'frontend/lib/authContext.jsx'), 'utf8');
const { getOnboardingProgress, calculateAge } = require(path.join(root, 'frontend/lib/onboardingService.js'));

// 1. Step 1/5 (Account Creation) does not fabricate DOB/age or Gender
assert(signupCode.includes('1 of 5'), 'signup.jsx must show 1 of 5 progress indicator');
assert(signupCode.includes('Full Name'), 'signup.jsx must collect Full Name');
assert(signupCode.includes('Email Address'), 'signup.jsx must collect Email Address');
assert(signupCode.includes('Create Password'), 'signup.jsx must collect Password');
assert(signupCode.includes('Confirm Password'), 'signup.jsx must collect Confirm Password');
assert(signupCode.includes('handleGoogleSignUp'), 'signup.jsx must preserve Google Sign-Up');
assert(!signupCode.includes("gender: 'Prefer not to say'"), 'signup.jsx must not prefill Prefer not to say gender');
assert(!signupCode.includes('age: 21'), 'signup.jsx must not pass hardcoded age: 21');
console.log('✓ 1. Step 1/5 (signup.jsx) verified without fabricated age/gender');

// 2. authContext.signup initializes date_of_birth: null, gender: initialGender (nullable), onboarding_step: 1
assert(authContextCode.includes('date_of_birth: null'), 'authContext signup must keep date_of_birth: null');
assert(authContextCode.includes('gender: initialGender'), 'authContext signup must not fabricate Not specified gender');
assert(authContextCode.includes('onboarding_step: 1'), 'authContext signup must initialize onboarding_step: 1');
assert(!authContextCode.includes("gender: userData.gender || 'Not specified'"), 'authContext signup must not default gender to Not specified');
console.log('✓ 2. authContext.jsx signup defaults verified');

// 3. Onboarding Steps 2/5 - 5/5 without Username, Empty DOB, Unselected Gender
assert(!onboardingCode.includes('validateUsername'), 'onboarding.jsx must not import or call validateUsername');
assert(!onboardingCode.includes('checkUsernameAvailability'), 'onboarding.jsx must not import or call checkUsernameAvailability');
assert(!onboardingCode.includes('Choose your username'), 'onboarding.jsx must not render username selection screen');
assert(!onboardingCode.includes('currentStep === 1'), 'onboarding.jsx must not have a Step 1 username branch');
assert(onboardingCode.includes('currentStep === 2') && onboardingCode.includes('When is your birthday?'), 'onboarding.jsx must have Step 2/5 Date of Birth');
assert(onboardingCode.includes('currentStep === 3') && onboardingCode.includes('currentStep === 4') && onboardingCode.includes('currentStep === 5'), 'onboarding.jsx must have Steps 3, 4, and 5');
assert(!onboardingCode.includes("existingDob ? String(existingDob.getDate()) : '15'"), 'onboarding.jsx must not preselect day 15');
assert(!onboardingCode.includes("existingDob ? String(existingDob.getMonth() + 1) : '6'"), 'onboarding.jsx must not preselect month 6');
assert(!onboardingCode.includes(": '2000'"), 'onboarding.jsx must not preselect year 2000');
assert(!onboardingCode.includes('currentYear - profile.age'), 'onboarding.jsx must not derive DOB year from placeholder age');
assert(onboardingCode.includes('resolveValidGender(profile?.gender)'), 'onboarding.jsx must leave gender unselected unless a valid saved option exists');
assert(onboardingCode.includes('(currentStep === 3 && !selectedGender)'), 'onboarding.jsx must require explicit gender selection');
assert(onboardingCode.includes("router.replace('/(auth)/guidelines')") && onboardingCode.includes("router.replace('/(auth)/verification')"), 'onboarding.jsx must route unverified users to verification flow after Step 5');
console.log('✓ 3. Onboarding Steps 2/5 - 5/5 (empty DOB, unselected gender, username-free) verified');

// 4. DOB validation (valid, future date rejection, < 18 rejection)
const futureRes = calculateAge('2099-01-01');
assert.strictEqual(futureRes.valid, false, 'Future DOB must be rejected');
const underageRes = calculateAge('2015-05-10');
assert.strictEqual(underageRes.isAdult, false, 'Underage DOB must have isAdult: false');
const adultRes = calculateAge('1998-04-12');
assert.strictEqual(adultRes.valid, true);
assert.strictEqual(adultRes.isAdult, true);
console.log('✓ 4. DOB validation (future & 18+ checks) verified');

// 5. Login & Layout Route Guard
assert(!loginCode.includes('Email or username'), 'login.jsx must not prompt for username');
assert(loginCode.includes('Email Address'), 'login.jsx must prompt for Email Address');
assert(loginCode.includes('handleGoogleSignIn'), 'login.jsx must preserve Google Login');
assert(layoutCode.includes("currentSubRoute === 'login'") && layoutCode.includes("router.replace('/(tabs)')"), '_layout.jsx must send completed users from login directly to Home');
assert(layoutCode.includes("currentSubRoute === 'onboarding'") && layoutCode.includes("router.replace('/(auth)/guidelines')"), '_layout.jsx must route unverified users finishing onboarding to guidelines/verification');
console.log('✓ 5. Login screen & _layout.jsx AuthRouteGuard verified');

// 6. Exact 1/5 -> 2/5 -> 3/5 -> 4/5 -> 5/5 sequence & resumption
const newlySignedUpProfile = {
  id: 'u1',
  name: 'Asha Rao',
  email: 'asha@example.com',
  age: 18, // DB NOT NULL placeholder
  date_of_birth: null,
  gender: null,
  home_city: null,
  onboarding_step: 1,
  onboarding_completed: false,
};
const stepAfterSignup = getOnboardingProgress(newlySignedUpProfile);
assert.strictEqual(stepAfterSignup.needsOnboarding, true);
assert.strictEqual(stepAfterSignup.firstIncompleteStep, 2, 'Brand-new user after signup (1/5) must land on DOB (2/5), NOT Home City (4/5)');

const afterDob = getOnboardingProgress({ ...newlySignedUpProfile, date_of_birth: '1997-04-12', age: 29, onboarding_step: 2 });
assert.strictEqual(afterDob.firstIncompleteStep, 3, 'After DOB (2/5), user must land on Gender (3/5)');

const afterGender = getOnboardingProgress({ ...newlySignedUpProfile, date_of_birth: '1997-04-12', age: 29, gender: 'Woman', onboarding_step: 3 });
assert.strictEqual(afterGender.firstIncompleteStep, 4, 'After Gender (3/5), user must land on Home City (4/5)');

const afterCity = getOnboardingProgress({ ...newlySignedUpProfile, date_of_birth: '1997-04-12', age: 29, gender: 'Woman', home_city: 'Bengaluru', onboarding_step: 4 });
assert.strictEqual(afterCity.firstIncompleteStep, 5, 'After Home City (4/5), user must land on Travel Profile (5/5)');

const completedWithoutUsername = getOnboardingProgress({ ...newlySignedUpProfile, date_of_birth: '1997-04-12', age: 29, gender: 'Woman', home_city: 'Bengaluru', onboarding_step: 5, onboarding_completed: true });
assert.strictEqual(completedWithoutUsername.needsOnboarding, false);
assert.strictEqual(completedWithoutUsername.isCompleted, true);
console.log('✓ 6. Exact 1/5 -> 2/5 -> 3/5 -> 4/5 -> 5/5 sequence & resumption verified');

console.log('--- All 5-Step Signup & Onboarding Flow Tests Passed! ---');
