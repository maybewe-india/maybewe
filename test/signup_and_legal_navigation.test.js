import assert from 'node:assert';
import fs from 'node:fs';

console.log('🧪 RUNNING TARGETED VERIFICATION: SIGNUP UI & TERMS/PRIVACY NAVIGATION...\n');

// 1. Inspect signup.jsx
console.log('--- 1. Inspecting signup.jsx layout and responsive properties ---');
const signupSrc = fs.readFileSync('frontend/app/(auth)/signup.jsx', 'utf8');

// Assert root background and clean mobile container
assert.ok(signupSrc.includes("backgroundColor: '#F4F8FC'"), 'signup.jsx uses soft-blue background #F4F8FC');
assert.ok(signupSrc.includes("maxWidth: 420"), 'contentContainer has maxWidth 420');
assert.ok(signupSrc.includes("alignSelf: 'center'"), 'contentContainer has alignSelf center');
assert.ok(signupSrc.includes("paddingHorizontal: 20"), 'scrollContent has paddingHorizontal 20');

// Assert full-width properly sized Sign Up button
assert.ok(signupSrc.includes("signUpBtn: {"), 'signUpBtn is defined');
const signUpBtnDef = signupSrc.slice(signupSrc.indexOf('signUpBtn: {'), signupSrc.indexOf('signUpBtn: {') + 250);
assert.ok(signUpBtnDef.includes("width: '100%'"), 'signUpBtn has width: 100%');
assert.ok(signUpBtnDef.includes("alignSelf: 'stretch'"), 'signUpBtn has alignSelf: stretch');
assert.ok(signUpBtnDef.includes("height: 50"), 'signUpBtn has height 50');
assert.ok(signUpBtnDef.includes("borderRadius: 14"), 'signUpBtn has borderRadius 14');
assert.ok(signUpBtnDef.includes("backgroundColor: '#0A84FF'"), 'signUpBtn uses brand blue #0A84FF');

// Assert inputWrapper is responsive with full-width stretch
assert.ok(signupSrc.includes("inputWrapper: {"), 'inputWrapper is defined');
const inputWrapperDef = signupSrc.slice(signupSrc.indexOf('inputWrapper: {'), signupSrc.indexOf('inputWrapper: {') + 300);
assert.ok(inputWrapperDef.includes("width: '100%'"), 'inputWrapper has width: 100%');
assert.ok(inputWrapperDef.includes("alignSelf: 'stretch'"), 'inputWrapper has alignSelf: stretch');
assert.ok(inputWrapperDef.includes("height: 50"), 'inputWrapper has height 50');
assert.ok(inputWrapperDef.includes("borderRadius: 14"), 'inputWrapper has borderRadius 14');

// Assert no decorative accent shapes causing clipping
assert.strictEqual(signupSrc.includes('accentCurvedShape'), false, 'No accentCurvedShape decorative overlay');
assert.strictEqual(signupSrc.includes('bottomAccentContainer'), false, 'No bottomAccentContainer overlay');

// Assert Terms and Privacy navigation
assert.ok(signupSrc.includes("router.push('/(auth)/terms')"), 'Terms of Service routes to /(auth)/terms');
assert.ok(signupSrc.includes("router.push('/(auth)/privacy')"), 'Privacy Policy routes to /(auth)/privacy');
assert.ok(signupSrc.includes("router.push('/(auth)/login')"), 'Sign In link routes to /(auth)/login');

// Assert input focus states
assert.ok(signupSrc.includes('nameFocused'), 'Has nameFocused state');
assert.ok(signupSrc.includes('emailFocused'), 'Has emailFocused state');
assert.ok(signupSrc.includes('passwordFocused'), 'Has passwordFocused state');
assert.ok(signupSrc.includes('confirmPasswordFocused'), 'Has confirmPasswordFocused state');

console.log('✅ Test 1 passed: signup.jsx UI structure and navigation verified.');

// 2. Inspect root _layout.jsx AuthRouteGuard
console.log('\n--- 2. Inspecting _layout.jsx AuthRouteGuard for public routes ---');
const rootLayoutSrc = fs.readFileSync('frontend/app/_layout.jsx', 'utf8');

assert.ok(rootLayoutSrc.includes("currentSubRoute === 'terms'"), 'AuthRouteGuard allows unauthenticated terms');
assert.ok(rootLayoutSrc.includes("currentSubRoute === 'privacy'"), 'AuthRouteGuard allows unauthenticated privacy');
assert.ok(rootLayoutSrc.includes("currentSubRoute !== 'terms'"), 'AuthRouteGuard does not block unverified access to terms');
assert.ok(rootLayoutSrc.includes("currentSubRoute !== 'privacy'"), 'AuthRouteGuard does not block unverified access to privacy');

console.log('✅ Test 2 passed: _layout.jsx public route guard rules verified.');

// 3. Inspect (auth)/_layout.jsx Stack screens
console.log('\n--- 3. Inspecting (auth)/_layout.jsx Stack Screen definitions ---');
const authLayoutSrc = fs.readFileSync('frontend/app/(auth)/_layout.jsx', 'utf8');
assert.ok(authLayoutSrc.includes('<Stack.Screen name="terms" />'), '(auth)/_layout has terms screen');
assert.ok(authLayoutSrc.includes('<Stack.Screen name="privacy" />'), '(auth)/_layout has privacy screen');
console.log('✅ Test 3 passed: (auth)/_layout.jsx stack configuration verified.');

// 4. Inspect terms.jsx and privacy.jsx
console.log('\n--- 4. Inspecting terms.jsx and privacy.jsx ---');
const termsSrc = fs.readFileSync('frontend/app/(auth)/terms.jsx', 'utf8');
const privacySrc = fs.readFileSync('frontend/app/(auth)/privacy.jsx', 'utf8');

assert.ok(termsSrc.includes("Terms of Service"), 'terms.jsx has title');
assert.ok(termsSrc.includes("router.replace('/(auth)/signup')"), 'terms.jsx fallback back navigation to signup');
assert.ok(privacySrc.includes("Privacy Policy"), 'privacy.jsx has title');
assert.ok(privacySrc.includes("router.replace('/(auth)/signup')"), 'privacy.jsx fallback back navigation to signup');

console.log('✅ Test 4 passed: terms.jsx and privacy.jsx verified.');

console.log('\n🎉 ALL TARGETED VERIFICATIONS PASSED SUCCESSFULLY!');
