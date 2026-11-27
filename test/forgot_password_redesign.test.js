// ============================================================================
// MAYBEWE FORGOT PASSWORD REDESIGN TARGETED TEST
// (test/forgot_password_redesign.test.js)
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('Forgot Password Screen Visual & Functional Contract', () => {
  console.log('\n--- Testing Forgot Password Screen Redesign ---');

  const filePath = path.resolve('frontend/app/(auth)/forgot-password.jsx');
  assert.ok(fs.existsSync(filePath), 'forgot-password.jsx must exist');
  const src = fs.readFileSync(filePath, 'utf8');

  // 1. Pure JSX - Zero TypeScript syntax
  assert.ok(!src.includes(': React.FC'), 'Must be pure JSX without TypeScript types');
  assert.ok(!src.includes('interface '), 'Must be pure JSX without interface');

  // 2. Branding: MaybeWe brand logo used, NO boxed airplane badge
  assert.ok(src.includes('MaybeWeBrandLogo'), 'Must render MaybeWeBrandLogo');
  assert.ok(!src.includes('brandBadge'), 'Must NOT contain boxed airplane brandBadge');

  // 3. Atmosphere & Styling: Soft blue background (#F4F8FC), NO beige, NO black buttons
  assert.ok(src.includes('#F4F8FC'), 'Must use MaybeWe soft blue atmosphere (#F4F8FC)');
  assert.ok(!src.includes('#F7F6F2'), 'Must NOT use old beige background (#F7F6F2)');
  assert.ok(!src.includes('InputField'), 'Must NOT use legacy Champagne Pearl InputField');
  assert.ok(!src.includes('PrimaryButton'), 'Must NOT use legacy black PrimaryButton');
  assert.ok(src.includes('#0A84FF'), 'Must use MaybeWe signature blue #0A84FF');

  // 4. Content & Heading
  assert.ok(src.includes('Reset Password'), 'Must contain Reset Password heading');
  assert.ok(src.includes('Enter the email associated with your account'), 'Must contain accurate subtitle');

  // 5. Input Field
  assert.ok(src.includes('mail-outline'), 'Must render email icon');
  assert.ok(src.includes('emailFocused'), 'Must handle input focus state');
  assert.ok(src.includes('height: 50'), 'Input must have sleek 50px height matching Login');

  // 6. Action Button: Full-width, signature blue, loading indicator
  assert.ok(src.includes('Send Reset Link'), 'Must have Send Reset Link button text');
  assert.ok(src.includes('alignSelf: \'stretch\'') || src.includes('width: \'100%\''), 'Must be full-width');
  assert.ok(src.includes('ActivityIndicator'), 'Must show ActivityIndicator during submission');

  // 7. Navigation & Links
  assert.ok(src.includes("Remember your password?"), 'Must contain prompt text');
  assert.ok(src.includes("Sign In"), 'Must contain Sign In link');
  assert.ok(src.includes('/(auth)/login'), 'Must route to login');

  // 8. Success State
  assert.ok(src.includes('Check your inbox'), 'Must have Check your inbox title');
  assert.ok(src.includes('submittedEmail'), 'Must render submitted email in confirmation');
  assert.ok(src.includes('Back to Sign In'), 'Must provide Back to Sign In button');
  assert.ok(src.includes('Try a different email'), 'Must allow trying a different email');

  // 9. Auth Functionality Preservation
  assert.ok(src.includes('resetPassword'), 'Must call resetPassword from useAuth');

  console.log('✅ Forgot Password Screen Redesign verified successfully!');
});
