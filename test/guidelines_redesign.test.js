import assert from 'node:assert';
import fs from 'node:fs';

console.log('🧪 RUNNING TARGETED VERIFICATION: COMMUNITY SAFETY / GUIDELINES REDESIGN...\n');

// 1. Read guidelines.jsx source
console.log('--- 1. Inspecting guidelines.jsx Visual Design & Layout ---');
const src = fs.readFileSync('frontend/app/(auth)/guidelines.jsx', 'utf8');

// Assert soft blue background and absence of cream/beige
assert.ok(src.includes("backgroundColor: '#F4F8FC'"), 'guidelines.jsx uses soft-blue background #F4F8FC');
assert.strictEqual(src.includes('warmOffWhite'), false, 'Does not use cream/beige warmOffWhite');
assert.strictEqual(src.includes('PrimaryButton'), false, 'Does not use legacy heavy black PrimaryButton');

// Assert responsive container
assert.ok(src.includes("maxWidth: 440"), 'contentContainer has maxWidth 440');
assert.ok(src.includes("alignSelf: 'center'"), 'contentContainer has alignSelf center');
assert.ok(src.includes("paddingHorizontal: 20"), 'scrollContent has paddingHorizontal 20');

// Assert top navigation bar and back button
assert.ok(src.includes('backButton'), 'Has circular back button');
assert.ok(src.includes("name=\"chevron-back\""), 'Back button uses chevron-back');
assert.ok(src.includes('MaybeWeBrandLogo'), 'Includes MaybeWe brand logo');

// Assert community safety badge
assert.ok(src.includes('COMMUNITY SAFETY'), 'Displays COMMUNITY SAFETY badge');
assert.ok(src.includes("name=\"shield-checkmark\""), 'Badge includes shield-checkmark icon');

// Assert heading
assert.ok(src.includes('Our Travel Principles'), 'Heading is Our Travel Principles');

// Assert all 5 principles
assert.ok(src.includes('Respect others'), 'Has principle 1: Respect others');
assert.ok(src.includes('Keep conversations safe'), 'Has principle 2: Keep conversations safe');
assert.ok(src.includes('Meet in public places'), 'Has principle 3: Meet in public places');
assert.ok(src.includes('Never share financial info'), 'Has principle 4: Never share financial info');
assert.ok(src.includes('Report suspicious behavior'), 'Has principle 5: Report suspicious behavior');

// Assert principle cards styling
assert.ok(src.includes("backgroundColor: '#FFFFFF'"), 'Principle cards use clean white background');
assert.ok(src.includes("borderRadius: 14"), 'Principle cards use consistent 14px radius');
assert.ok(src.includes("color: '#0A84FF'"), 'Icons and accents use MaybeWe blue #0A84FF');

// Assert agreement button styling
assert.ok(src.includes('agreeBtn: {'), 'agreeBtn is defined');
const agreeBtnDef = src.slice(src.indexOf('agreeBtn: {'), src.indexOf('agreeBtn: {') + 250);
assert.ok(agreeBtnDef.includes("width: '100%'"), 'agreeBtn has width: 100%');
assert.ok(agreeBtnDef.includes("alignSelf: 'stretch'"), 'agreeBtn has alignSelf: stretch');
assert.ok(agreeBtnDef.includes("height: 50"), 'agreeBtn has height: 50');
assert.ok(agreeBtnDef.includes("borderRadius: 14"), 'agreeBtn has borderRadius: 14');
assert.ok(agreeBtnDef.includes("backgroundColor: '#0A84FF'"), 'agreeBtn has MaybeWe blue #0A84FF');
assert.ok(src.includes('I Agree & Continue'), 'Button label is I Agree & Continue');

// Assert functionality preservation
assert.ok(src.includes('agreeToGuidelines()'), 'Calls agreeToGuidelines()');
assert.ok(src.includes("router.push('/(auth)/verification')"), 'Navigates to /(auth)/verification');
assert.ok(src.includes('router.canGoBack()'), 'Handles back navigation safely');

console.log('✅ Test 1 passed: All visual design, layout, and functionality requirements verified.');

console.log('\n🎉 ALL TARGETED GUIDELINES TESTS PASSED SUCCESSFULLY!');
