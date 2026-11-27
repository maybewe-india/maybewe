import assert from 'node:assert';
import fs from 'node:fs';

console.log('🧪 RUNNING TARGETED VERIFICATION: IDENTITY VERIFICATION UI REDESIGN...\n');

// 1. Read verification.jsx source
console.log('--- 1. Inspecting verification.jsx Visual Design & Styling ---');
const src = fs.readFileSync('frontend/app/(auth)/verification.jsx', 'utf8');

// Assert soft blue background and absence of cream/beige
assert.ok(src.includes("backgroundColor: '#F4F8FC'"), 'verification.jsx uses soft-blue background #F4F8FC');
assert.strictEqual(src.includes('#F7F5F0'), false, 'Does not use legacy beige background #F7F5F0');
assert.strictEqual(src.includes('#171817'), false, 'Does not use legacy dark surface #171817');

// Assert responsive container
assert.ok(src.includes("maxWidth: 440"), 'contentContainer has maxWidth 440');
assert.ok(src.includes("alignSelf: 'center'"), 'contentContainer has alignSelf center');
assert.ok(src.includes("paddingHorizontal: 20"), 'scrollContent has paddingHorizontal 20');

// Assert top navigation bar and back button
assert.ok(src.includes('backButton'), 'Has circular back button');
assert.ok(src.includes("name=\"chevron-back\""), 'Back button uses chevron-back');
assert.ok(src.includes('MaybeWeBrandLogo'), 'Includes MaybeWe brand logo');

// Assert main headings
assert.ok(src.includes('Verify your identity'), 'Heading is Verify your identity');
assert.ok(src.includes('A quick selfie helps us build a safer community for travelers.'), 'Subtitle matches requirements');

// Assert selfie capture section and 3 tips
assert.ok(src.includes('Take a quick selfie'), 'Selfie section heading is Take a quick selfie');
assert.ok(src.includes('Face the camera in good lighting.'), 'Tip 1 verified');
assert.ok(src.includes('Keep your face clearly visible.'), 'Tip 2 verified');
assert.ok(src.includes('Remove sunglasses or face coverings.'), 'Tip 3 verified');

// Assert primary Take Selfie button
assert.ok(src.includes('primaryActionBtn: {'), 'primaryActionBtn is defined');
const btnDef = src.slice(src.indexOf('primaryActionBtn: {'), src.indexOf('primaryActionBtn: {') + 300);
assert.ok(btnDef.includes("width: '100%'"), 'primaryActionBtn has width: 100%');
assert.ok(btnDef.includes("alignSelf: 'stretch'"), 'primaryActionBtn has alignSelf: stretch');
assert.ok(btnDef.includes("height: 50"), 'primaryActionBtn has height 50');
assert.ok(btnDef.includes("borderRadius: 14"), 'primaryActionBtn has borderRadius 14');
assert.ok(btnDef.includes("backgroundColor: '#0A84FF'"), 'primaryActionBtn has MaybeWe blue #0A84FF');
assert.ok(src.includes('Take Selfie'), 'Button text Take Selfie is present');

// Assert privacy reassurance
assert.ok(src.includes('privacyReassuranceRow'), 'Has privacyReassuranceRow');
assert.ok(src.includes('Your selfie is used for identity verification and community safety.'), 'Reassurance text matches requirements');
assert.ok(src.includes('lock-closed-outline'), 'Reassurance includes lock-closed-outline icon');

// Assert preserved functionality
assert.ok(src.includes('ImagePicker.launchCameraAsync'), 'Preserves ImagePicker launchCameraAsync');
assert.ok(src.includes('submitVerification(selfieUri)'), 'Preserves submitVerification');
assert.ok(src.includes('checkVerificationStatus()'), 'Preserves checkVerificationStatus');
assert.ok(src.includes('updateProfile('), 'Preserves updateProfile');
assert.ok(src.includes("router.replace('/(tabs)')"), 'Preserves finish navigation to tabs');

console.log('✅ Test 1 passed: All visual design, layout, and functionality requirements verified.');

console.log('\n🎉 ALL TARGETED VERIFICATION UI TESTS PASSED SUCCESSFULLY!');
