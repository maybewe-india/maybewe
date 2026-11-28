// ============================================================================
// MAYBEWE — RESET PASSWORD REDESIGN & ICON FONT LOADING TESTS
// Verifies Ionicons font preloading, MaybeWe blue-and-white branding,
// password validation, recovery flow preservation, and InputField toggles.
// ============================================================================

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function runTests() {
  console.log('🧪 Running Reset Password Redesign & Icon Font Tests...\n');

  const layoutCode = fs.readFileSync(
    path.join(__dirname, '../frontend/app/_layout.jsx'),
    'utf8'
  );
  const resetCode = fs.readFileSync(
    path.join(__dirname, '../frontend/app/(auth)/reset-password.jsx'),
    'utf8'
  );
  const inputFieldCode = fs.readFileSync(
    path.join(__dirname, '../frontend/components/ui/InputField.jsx'),
    'utf8'
  );

  // 1. Ionicons Font Preloading in _layout.jsx
  console.log('--- 1. Verifying Ionicons Font Loading ---');
  assert.ok(
    layoutCode.includes("ionicons: require('../assets/fonts/Ionicons.ttf')"),
    '_layout.jsx must preload first-party Ionicons.ttf in FONT_ASSETS'
  );
  assert.ok(
    layoutCode.includes('useFonts(FONT_ASSETS)'),
    '_layout.jsx must pass FONT_ASSETS to useFonts'
  );
  assert.ok(
    layoutCode.includes('!fontsLoaded && !fontError && !fontWaitExpired'),
    '_layout.jsx must wait for fontsLoaded (with timeout fallback) before rendering'
  );
  console.log('✅ Ionicons font preloading verified.');

  // 2. Real MaybeWe Branding & Blue-and-White Design System
  console.log('--- 2. Verifying Branding & MaybeWe Design System ---');
  assert.ok(
    resetCode.includes('MaybeWeBrandLogo'),
    'reset-password.jsx must use official MaybeWeBrandLogo component'
  );
  assert.ok(
    !resetCode.includes('brandBadgeText') && !resetCode.includes('name="airplane"'),
    'reset-password.jsx must NOT use placeholder MAYBEWE airplane badge'
  );
  assert.ok(
    !resetCode.includes('#F7F6F2') && !resetCode.includes('#D9D8D3'),
    'reset-password.jsx must NOT use old beige styling'
  );
  assert.ok(
    resetCode.includes('#F4F8FC') && resetCode.includes('#0A84FF') && resetCode.includes('#0F172A'),
    'reset-password.jsx must use MaybeWe blue-and-white palette (#F4F8FC, #0A84FF, #0F172A)'
  );
  console.log('✅ MaybeWe branding and blue-and-white palette verified.');

  // 3. Password Inputs, Validation & Visibility Toggle
  console.log('--- 3. Verifying Password Inputs & Validation ---');
  assert.ok(resetCode.includes('Create a new password'), 'Must show heading "Create a new password"');
  assert.ok(resetCode.includes('Choose a strong password to secure your account.'), 'Must show subtitle');
  assert.ok(resetCode.includes('label="New Password"'), 'Must include New Password input');
  assert.ok(resetCode.includes('label="Confirm New Password"'), 'Must include Confirm New Password input');
  assert.ok(resetCode.includes('MIN_PASSWORD_LENGTH = 6'), 'Must align with Supabase 6-character minimum');
  assert.ok(resetCode.includes('Passwords do not match'), 'Must validate password mismatch');
  assert.ok(resetCode.includes('lock-closed-outline'), 'Must use Ionicons lock-closed-outline icon');
  assert.ok(
    inputFieldCode.includes('eye-outline') && inputFieldCode.includes('eye-off-outline'),
    'InputField must use Ionicons eye-outline / eye-off-outline visibility toggle'
  );
  assert.ok(
    resetCode.includes('KeyboardAvoidingView'),
    'reset-password.jsx must wrap form in KeyboardAvoidingView'
  );
  console.log('✅ Password inputs, validation, and visibility toggles verified.');

  // 4. Preserved Supabase Recovery Flow
  console.log('--- 4. Verifying Preserved Recovery Session Logic ---');
  assert.ok(resetCode.includes('exchangeCodeForSession'), 'Must preserve PKCE code exchange');
  assert.ok(resetCode.includes('setSession'), 'Must preserve hash access_token recovery');
  assert.ok(resetCode.includes('getSession'), 'Must preserve active session verification');
  assert.ok(resetCode.includes('Invalid or Expired Link'), 'Must preserve expired-link handling');
  assert.ok(resetCode.includes('updateUserPassword') && resetCode.includes('supabase.auth.updateUser'), 'Must preserve password update');
  assert.ok(resetCode.includes("signOut({ scope: 'local' })"), 'Must preserve recovery session cleanup');
  assert.ok(resetCode.includes('Password Reset Successfully'), 'Must preserve success state');
  assert.ok(resetCode.includes("router.replace('/(auth)/login')"), 'Must preserve navigation back to sign-in');
  console.log('✅ All Supabase recovery flows preserved.');

  console.log('\n🎉 ALL RESET PASSWORD REDESIGN TESTS PASSED!');
}

runTests();
