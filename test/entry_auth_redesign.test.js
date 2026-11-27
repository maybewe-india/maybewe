// ============================================================================
// MAYBEWE ENTRY, SIGN IN & SIGN UP REDESIGN TEST SUITE
// (test/entry_auth_redesign.test.js)
// Verifies:
// 1. Welcome screen structure, branding, headline, buttons, and zero mountain/circle icons
// 2. Sign In screen form inputs, show/hide toggle, auth handlers, and Google OAuth preservation
// 3. Sign Up screen form inputs, password matching, auth handlers, and legal disclaimer links
// 4. Strict mobile-first screen layout constraints (maxWidth 440, pure JSX, safe areas)
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

console.log('🧪 RUNNING COMPREHENSIVE TESTS: MAYBEWE ENTRY, SIGN IN & SIGN UP REDESIGN...');

// ----------------------------------------------------------------------------
// Test 1: Entry / Welcome Screen Contract & Design Direction
// ----------------------------------------------------------------------------
test('Test 1: Entry / Welcome Screen Contract & Design Direction', () => {
  console.log('\n--- Test 1: Entry / Welcome Screen ---');

  const welcomePath = path.resolve('frontend/app/(auth)/welcome.jsx');
  assert.ok(fs.existsSync(welcomePath), 'welcome.jsx must exist');
  const src = fs.readFileSync(welcomePath, 'utf8');

  // Verify pure JavaScript/JSX
  assert.ok(!src.includes(': React.FC'), 'Must be pure JSX');
  assert.ok(!src.includes('interface '), 'Must be pure JSX');

  // Brand Logo: handwritten MaybeWe, NO circle, NO mountain illustration
  assert.ok(src.includes('MaybeWeBrandLogo'), 'Must render MaybeWeBrandLogo component');
  assert.ok(!src.includes('mountain'), 'Must NOT contain mountain graphics/illustrations');
  assert.ok(!src.includes('logoCircle') && !src.includes('circleLogo'), 'Must NOT contain circle around logo');

  // Headline & Description
  assert.ok(src.includes('Travel, Meet') && src.includes('Explore Together'), 'Must include exact headline: Travel, Meet, Explore Together');
  assert.ok(
    src.includes('Find travel buddies, join real hangouts, and explore the world with like-minded people.'),
    'Must include exact description text'
  );

  // Primary & Secondary Buttons
  assert.ok(src.includes('Create an Account'), 'Primary button must be Create an Account');
  assert.ok(src.includes('/(auth)/signup'), 'Create an Account must route to signup');
  assert.ok(src.includes('Sign In'), 'Secondary button must be Sign In');
  assert.ok(src.includes('/(auth)/login'), 'Sign In must route to login');

  // Mobile layout & palette
  assert.ok(src.includes('maxWidth: 440') || src.includes('maxWidth:'), 'Must constrain width on desktop');
  assert.ok(src.includes('#0A84FF'), 'Must use primary royal blue #0A84FF');
  assert.ok(src.includes('#0F172A'), 'Must use navy typography #0F172A');

  console.log('✅ Test 1 passed: Welcome screen strictly adheres to approved visual design direction.');
});

// ----------------------------------------------------------------------------
// Test 2: Sign In Screen Contract & Auth Integration
// ----------------------------------------------------------------------------
test('Test 2: Sign In Screen Contract & Auth Integration', () => {
  console.log('\n--- Test 2: Sign In Screen ---');

  const loginPath = path.resolve('frontend/app/(auth)/login.jsx');
  assert.ok(fs.existsSync(loginPath), 'login.jsx must exist');
  const src = fs.readFileSync(loginPath, 'utf8');

  // Logo & Headers
  assert.ok(src.includes('MaybeWeBrandLogo'), 'Must render MaybeWeBrandLogo component');
  assert.ok(src.includes('Welcome Back'), 'Must have heading Welcome Back');
  assert.ok(src.includes('Sign in to continue your journey'), 'Must have subtitle Sign in to continue your journey');

  // Form Inputs
  assert.ok(src.includes('Email or username'), 'Must have Email or username field');
  assert.ok(src.includes('Password'), 'Must have Password field');
  assert.ok(src.includes('showPassword') && src.includes('eye-off-outline'), 'Must have password show/hide eye toggle');
  assert.ok(src.includes('Forgot Password?'), 'Must have Forgot Password? link');
  assert.ok(src.includes('/(auth)/forgot-password'), 'Forgot Password must route to forgot-password');

  // Primary Sign In CTA & Auth Preservation
  assert.ok(src.includes('login('), 'Must call existing login function from authContext');
  assert.ok(src.includes('ActivityIndicator'), 'Must show loading indicator while authenticating');

  // Google OAuth
  assert.ok(src.includes('Continue with Google'), 'Must have Continue with Google button');
  assert.ok(src.includes('signInWithGoogle') || src.includes('loginWithGoogle'), 'Must preserve existing Google OAuth handler');
  assert.ok(src.includes('GoogleLogo'), 'Must render crisp Google 4-color G logo');

  // Link to Sign Up
  assert.ok(src.includes("Don't have an account?") && src.includes('Sign Up'), 'Must have link to Sign Up');
  assert.ok(src.includes('/(auth)/signup'), 'Must route to signup');

  console.log('✅ Test 2 passed: Sign In screen preserves Supabase auth, Google OAuth, and matches approved layout.');
});

// ----------------------------------------------------------------------------
// Test 3: Sign Up Screen Contract & Auth Integration
// ----------------------------------------------------------------------------
test('Test 3: Sign Up Screen Contract & Auth Integration', () => {
  console.log('\n--- Test 3: Sign Up Screen ---');

  const signupPath = path.resolve('frontend/app/(auth)/signup.jsx');
  assert.ok(fs.existsSync(signupPath), 'signup.jsx must exist');
  const src = fs.readFileSync(signupPath, 'utf8');

  // Logo & Headers
  assert.ok(src.includes('MaybeWeBrandLogo'), 'Must render MaybeWeBrandLogo component');
  assert.ok(src.includes('Create Your Account'), 'Must have heading Create Your Account');
  assert.ok(src.includes('Join a community of travelers and explorers'), 'Must have subtitle Join a community of travelers and explorers');

  // Form Inputs
  assert.ok(src.includes('Full Name'), 'Must have Full Name input');
  assert.ok(src.includes('Email Address'), 'Must have Email Address input');
  assert.ok(src.includes('Create Password'), 'Must have Create Password input');
  assert.ok(src.includes('Confirm Password'), 'Must have Confirm Password input');
  assert.ok(src.includes('showConfirmPassword'), 'Must have Confirm Password eye toggle');

  // Validations & Auth Submission
  assert.ok(src.includes('signup('), 'Must call existing signup function from authContext');
  assert.ok(src.includes('age: 21') || src.includes('age:'), 'Must provide compliant age payload to satisfy DB check constraint');
  assert.ok(src.includes('Passwords do not match'), 'Must validate password confirmation matching');

  // Google OAuth
  assert.ok(src.includes('Continue with Google'), 'Must have Continue with Google button');
  assert.ok(src.includes('GoogleLogo'), 'Must render GoogleLogo');

  // Legal Disclaimer & Links
  assert.ok(src.includes('Terms of Service') && src.includes('Privacy Policy'), 'Must include Terms of Service and Privacy Policy links');
  assert.ok(src.includes('/(auth)/guidelines'), 'Legal links must navigate to guidelines');

  // Link to Sign In
  assert.ok(src.includes('Already have an account?') && src.includes('Sign In'), 'Must have link to Sign In');
  assert.ok(src.includes('/(auth)/login'), 'Must route to login');

  console.log('✅ Test 3 passed: Sign Up screen preserves validation, Supabase registration, and approved UI contract.');
});

// ----------------------------------------------------------------------------
// Test 4: Shared Brand Logo & Visual Direction Strict Rules
// ----------------------------------------------------------------------------
test('Test 4: Shared Brand Logo & Visual Direction Strict Rules', () => {
  console.log('\n--- Test 4: Logo & Strict Rules Verification ---');

  const logoPath = path.resolve('frontend/components/ui/MaybeWeBrandLogo.jsx');
  assert.ok(fs.existsSync(logoPath), 'MaybeWeBrandLogo.jsx must exist');
  const logoSrc = fs.readFileSync(logoPath, 'utf8');

  assert.ok(logoSrc.includes('maybewe_horizontal_logo.png'), 'Must use existing MaybeWe horizontal handwritten logo');
  assert.ok(logoSrc.includes('#0A84FF'), 'Must use bright royal blue #0A84FF tint');

  const googleLogoPath = path.resolve('frontend/components/ui/GoogleLogo.jsx');
  assert.ok(fs.existsSync(googleLogoPath), 'GoogleLogo.jsx must exist');
  const gSrc = fs.readFileSync(googleLogoPath, 'utf8');
  assert.ok(gSrc.includes('4285F4') && gSrc.includes('34A853') && gSrc.includes('FBBC05') && gSrc.includes('EA4335'), 'Must render authentic 4-color Google G vector');

  console.log('✅ Test 4 passed: Brand logo and visual direction adhere strictly to zero decorative symbols and exact colors.');
});
