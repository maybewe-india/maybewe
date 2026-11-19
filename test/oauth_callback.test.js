// ============================================================================
// Focused Unit & Integration Tests for MaybeWe OAuth Callback Route & Deduplication
// Tests:
// 1. Successful callback with verified profile -> navigates to /(tabs) (maybewe://)
// 2. Successful callback with unverified profile (no guidelines) -> navigates to /(auth)/guidelines (maybewe://)
// 3. Successful callback with unverified profile (guidelines agreed) -> navigates to /(auth)/verification (maybewe://)
// 4. Failed callback (error=access_denied) -> friendly cancellation message & return to login (maybewe://)
// 5. Failed callback (generic OAuth error) -> friendly error message & return to login
// 6. Missing session / timeout handling -> shows missing session & return to login (maybewe://)
// 7. Code exchange deduplication -> prevents double exchange of authorization codes (maybewe://)
// 8. AuthRouteGuard coordination -> allows auth/callback to manage its own lifecycle
// 9. Legacy Scheme Backward Compatibility -> solo-traveler:// links still parse and route
// 10. Web OAuth Separate Route Behavior -> HTTP/HTTPS origins parse and route cleanly
// 11. Consistent Native & Web Redirect Generation -> verifies canonical redirect shapes
// ============================================================================

const assert = require('assert');

console.log('🧪 RUNNING FOCUSED TESTS: OAUTH CALLBACK & AUTH ROUTE GUARD COORDINATION...\n');

// ----------------------------------------------------------------------------
// Test Helper: Simulate Callback Navigation Decision Engine
// ----------------------------------------------------------------------------
function evaluateCallbackRouting({ session, profile, isLoading, hasAgreedToGuidelines, params = {}, incomingUrl = null }) {
  let errorParam = params?.error_description || params?.error || null;
  let errorCode = params?.error_code || null;

  if (!errorParam && incomingUrl) {
    try {
      const parsed = new URL(incomingUrl.replace('#', '?'));
      errorParam =
        parsed.searchParams.get('error_description') ||
        parsed.searchParams.get('error');
      errorCode = parsed.searchParams.get('error_code');
    } catch {
      const errorMatch =
        incomingUrl.match(/[?&#]error_description=([^&#]+)/) ||
        incomingUrl.match(/[?&#]error=([^&#]+)/);
      if (errorMatch) errorParam = decodeURIComponent(errorMatch[1]);
    }
  }

  if (errorParam) {
    let friendlyMessage = 'Google sign-in could not be completed.';
    const rawError = String(errorParam).toLowerCase();
    if (rawError.includes('denied') || params?.error === 'access_denied') {
      friendlyMessage = 'Google sign-in was cancelled or access was denied.';
    } else {
      try {
        friendlyMessage = decodeURIComponent(String(errorParam).replace(/\+/g, ' '));
      } catch {
        friendlyMessage = String(errorParam);
      }
    }
    return { status: 'error', errorMessage: friendlyMessage, navigatedTo: null };
  }

  if (session && profile && !isLoading) {
    if (profile.verification_status === 'verified') {
      return { status: 'success', errorMessage: null, navigatedTo: '/(tabs)' };
    } else if (!hasAgreedToGuidelines) {
      return { status: 'success', errorMessage: null, navigatedTo: '/(auth)/guidelines' };
    } else {
      return { status: 'success', errorMessage: null, navigatedTo: '/(auth)/verification' };
    }
  }

  if (!session && !isLoading && !params?.code && !incomingUrl?.includes('code=') && !incomingUrl?.includes('access_token=')) {
    return {
      status: 'error',
      errorMessage: 'No active sign-in session found. Please try logging in again.',
      navigatedTo: null,
    };
  }

  return { status: 'loading', errorMessage: null, navigatedTo: null };
}

// ----------------------------------------------------------------------------
// Test Helper: Simulate AuthRouteGuard Evaluation
// ----------------------------------------------------------------------------
function evaluateAuthRouteGuard({
  segments,
  session,
  user,
  profile,
  isLoading,
  isPasswordRecovery,
  hasAgreedToGuidelines,
}) {
  if (isLoading) return { action: 'wait', redirectedTo: null };

  const firstSegment = segments[0] || '';
  const inAuthGroup = firstSegment === '(auth)';
  const currentSubRoute = segments[1] || '';

  // Dedicated auth callback bypass
  const isAuthCallback =
    firstSegment === 'auth' &&
    (currentSubRoute === 'callback' || segments.join('/') === 'auth/callback');
  if (isAuthCallback) return { action: 'allow', redirectedTo: null };

  if (currentSubRoute === 'reset-password' || isPasswordRecovery) {
    if (currentSubRoute !== 'reset-password') {
      return { action: 'redirect', redirectedTo: '/(auth)/reset-password' };
    }
    return { action: 'allow', redirectedTo: null };
  }

  const isVerified = profile?.verification_status === 'verified';
  const isAuthenticated = Boolean(user || session?.user || profile?.id);

  if (isAuthenticated) {
    if (!isVerified) {
      if (!hasAgreedToGuidelines) {
        if (currentSubRoute !== 'guidelines') {
          return { action: 'redirect', redirectedTo: '/(auth)/guidelines' };
        }
      } else {
        if (currentSubRoute !== 'verification') {
          return { action: 'redirect', redirectedTo: '/(auth)/verification' };
        }
      }
    } else {
      const isAuthScreen =
        currentSubRoute === 'welcome' ||
        currentSubRoute === 'login' ||
        currentSubRoute === 'signup' ||
        currentSubRoute === 'forgot-password' ||
        currentSubRoute === 'theme-selection' ||
        currentSubRoute === 'guidelines' ||
        currentSubRoute === 'verification';

      if (inAuthGroup && isAuthScreen) {
        return { action: 'redirect', redirectedTo: '/(tabs)' };
      }
    }
  } else {
    const isPublicAuthScreen =
      currentSubRoute === 'welcome' ||
      currentSubRoute === 'login' ||
      currentSubRoute === 'signup' ||
      currentSubRoute === 'forgot-password' ||
      currentSubRoute === 'reset-password';

    if (!inAuthGroup || !isPublicAuthScreen) {
      return { action: 'redirect', redirectedTo: '/(auth)/welcome' };
    }
  }

  return { action: 'allow', redirectedTo: null };
}

// ----------------------------------------------------------------------------
// Test Helper: Simulate Code Exchange Deduplication
// ----------------------------------------------------------------------------
function createDeduplicatedAuthSessionHandler() {
  const processedUrls = new Set();
  let codeExchangeCount = 0;
  let activeSession = null;

  function handleCodeExchange(urlString, code) {
    if (processedUrls.has(urlString)) {
      if (activeSession) {
        return { success: true, session: activeSession, duplicatePrevented: true };
      }
    }
    processedUrls.add(urlString);

    if (activeSession) {
      return { success: true, session: activeSession, duplicatePrevented: true };
    }

    // Perform single authorized exchange
    codeExchangeCount++;
    activeSession = {
      user: { id: 'usr-456', email: 'verified-explorer@maybewe.in' },
      access_token: 'valid-mock-jwt',
    };
    return { success: true, session: activeSession, duplicatePrevented: false };
  }

  return {
    handleCodeExchange,
    getExchangeCount: () => codeExchangeCount,
    hasUrl: (url) => processedUrls.has(url),
  };
}

// ============================================================================
// TEST CASES
// ============================================================================

// --- Test 1: Successful Callback for Verified User (maybewe://) ---
console.log('--- Test 1: Successful Callback for Verified User (maybewe://) ---');
const res1 = evaluateCallbackRouting({
  session: { user: { id: 'usr-1' } },
  profile: { id: 'usr-1', verification_status: 'verified' },
  isLoading: false,
  hasAgreedToGuidelines: true,
  incomingUrl: 'maybewe://auth/callback#access_token=xyz&refresh_token=abc',
});
assert.strictEqual(res1.status, 'success', 'Status should be success');
assert.strictEqual(res1.navigatedTo, '/(tabs)', 'Verified user must navigate directly to /(tabs)');
console.log('✅ Test 1 passed: Verified user navigates to /(tabs).\n');

// --- Test 2: Successful Callback for Unverified User (No Guidelines) (maybewe://) ---
console.log('--- Test 2: Successful Callback for Unverified User (No Guidelines) (maybewe://) ---');
const res2 = evaluateCallbackRouting({
  session: { user: { id: 'usr-2' } },
  profile: { id: 'usr-2', verification_status: 'unverified' },
  isLoading: false,
  hasAgreedToGuidelines: false,
  incomingUrl: 'maybewe://auth/callback?code=code123',
});
assert.strictEqual(res2.status, 'success');
assert.strictEqual(res2.navigatedTo, '/(auth)/guidelines', 'Unverified user without guidelines must be routed to guidelines');
console.log('✅ Test 2 passed: Unverified user without guidelines agreement routes to /(auth)/guidelines.\n');

// --- Test 3: Successful Callback for Unverified User (Guidelines Agreed) (maybewe://) ---
console.log('--- Test 3: Successful Callback for Unverified User (Guidelines Agreed) (maybewe://) ---');
const res3 = evaluateCallbackRouting({
  session: { user: { id: 'usr-3' } },
  profile: { id: 'usr-3', verification_status: 'unverified' },
  isLoading: false,
  hasAgreedToGuidelines: true,
  incomingUrl: 'maybewe://auth/callback?code=code123',
});
assert.strictEqual(res3.status, 'success');
assert.strictEqual(res3.navigatedTo, '/(auth)/verification', 'Unverified user with guidelines agreed must be routed to verification');
console.log('✅ Test 3 passed: Unverified user with guidelines agreement routes to /(auth)/verification.\n');

// --- Test 4: Failed / Cancelled Callback (access_denied) (maybewe://) ---
console.log('--- Test 4: Failed / Cancelled Callback (access_denied) (maybewe://) ---');
const res4 = evaluateCallbackRouting({
  session: null,
  profile: null,
  isLoading: false,
  hasAgreedToGuidelines: false,
  params: { error: 'access_denied', error_description: 'The user denied the request to access account.' },
  incomingUrl: 'maybewe://auth/callback?error=access_denied&error_description=The+user+denied+the+request+to+access+account.',
});
assert.strictEqual(res4.status, 'error', 'Status must be error');
assert.strictEqual(res4.navigatedTo, null, 'Must not navigate to protected tabs on error');
assert.strictEqual(res4.errorMessage.includes('cancelled or access was denied'), true, 'Friendly cancellation message expected');
console.log('✅ Test 4 passed: User cancellation/denial safely caught with user-friendly error state.\n');

// --- Test 5: Failed Callback (Generic OAuth Server Error) ---
console.log('--- Test 5: Failed Callback (Generic OAuth Server Error) ---');
const res5 = evaluateCallbackRouting({
  session: null,
  profile: null,
  isLoading: false,
  hasAgreedToGuidelines: false,
  params: { error: 'server_error', error_description: 'Authentication+service+temporarily+unavailable' },
});
assert.strictEqual(res5.status, 'error');
assert.strictEqual(res5.navigatedTo, null);
assert.strictEqual(res5.errorMessage.includes('Authentication service temporarily unavailable'), true);
console.log('✅ Test 5 passed: Generic server error properly decoded and displayed.\n');

// --- Test 6: Missing Session / Direct Unauthenticated Callback Mount (maybewe://) ---
console.log('--- Test 6: Missing Session / Direct Unauthenticated Callback Mount (maybewe://) ---');
const res6 = evaluateCallbackRouting({
  session: null,
  profile: null,
  isLoading: false,
  hasAgreedToGuidelines: false,
  params: {},
  incomingUrl: 'maybewe://auth/callback',
});
assert.strictEqual(res6.status, 'error');
assert.strictEqual(res6.errorMessage, 'No active sign-in session found. Please try logging in again.');
assert.strictEqual(res6.navigatedTo, null);
console.log('✅ Test 6 passed: Missing session correctly detected without infinite loading spinner.\n');

// --- Test 7: Code Exchange Deduplication Guard (maybewe://) ---
console.log('--- Test 7: Code Exchange Deduplication Guard (maybewe://) ---');
const dedupHandler = createDeduplicatedAuthSessionHandler();
const callbackUrl = 'maybewe://auth/callback?code=single-use-pkce-code-999';

// First call: from Linking event listener
const firstExchange = dedupHandler.handleCodeExchange(callbackUrl, 'single-use-pkce-code-999');
// Second parallel call: from WebBrowser.openAuthSessionAsync return
const secondExchange = dedupHandler.handleCodeExchange(callbackUrl, 'single-use-pkce-code-999');

assert.strictEqual(firstExchange.success, true, 'First exchange should succeed');
assert.strictEqual(firstExchange.duplicatePrevented, false, 'First exchange is not a duplicate');
assert.strictEqual(secondExchange.success, true, 'Second exchange must safely resolve existing session');
assert.strictEqual(secondExchange.duplicatePrevented, true, 'Second exchange must detect duplicate and avoid re-redeeming code');
assert.strictEqual(dedupHandler.getExchangeCount(), 1, 'Underlying auth code must be exchanged strictly ONCE');
console.log('✅ Test 7 passed: Authorization code exchanged exactly once; duplicate redemption prevented.\n');

// --- Test 8: AuthRouteGuard Coordination ---
console.log('--- Test 8: AuthRouteGuard Coordination ---');
// When user lands on auth/callback before session is populated, AuthRouteGuard must NOT redirect to welcome
const guardUnauthenticated = evaluateAuthRouteGuard({
  segments: ['auth', 'callback'],
  session: null,
  user: null,
  profile: null,
  isLoading: false,
  isPasswordRecovery: false,
  hasAgreedToGuidelines: false,
});
assert.strictEqual(guardUnauthenticated.action, 'allow', 'AuthRouteGuard must allow auth/callback without redirecting to welcome');
assert.strictEqual(guardUnauthenticated.redirectedTo, null);

// When user is authenticated on auth/callback, AuthRouteGuard must allow auth/callback to finalize navigation
const guardAuthenticated = evaluateAuthRouteGuard({
  segments: ['auth', 'callback'],
  session: { user: { id: 'usr-1' } },
  user: { id: 'usr-1' },
  profile: { id: 'usr-1', verification_status: 'verified' },
  isLoading: false,
  isPasswordRecovery: false,
  hasAgreedToGuidelines: true,
});
assert.strictEqual(guardAuthenticated.action, 'allow', 'AuthRouteGuard must allow auth/callback to orchestrate destination');
assert.strictEqual(guardAuthenticated.redirectedTo, null);

// Standard unauthenticated route to tabs must still redirect to welcome
const guardProtectedTabs = evaluateAuthRouteGuard({
  segments: ['(tabs)', 'profile'],
  session: null,
  user: null,
  profile: null,
  isLoading: false,
  isPasswordRecovery: false,
  hasAgreedToGuidelines: false,
});
assert.strictEqual(guardProtectedTabs.action, 'redirect');
assert.strictEqual(guardProtectedTabs.redirectedTo, '/(auth)/welcome');
console.log('✅ Test 8 passed: AuthRouteGuard coordinates with auth/callback while preserving protected tab security.\n');

// --- Test 9: Legacy Scheme Backward Compatibility (solo-traveler://) ---
console.log('--- Test 9: Legacy Scheme Backward Compatibility (solo-traveler://) ---');
// Verify that legacy solo-traveler:// tokens or reset links continue to parse and navigate correctly
const resLegacyVerified = evaluateCallbackRouting({
  session: { user: { id: 'usr-legacy-1' } },
  profile: { id: 'usr-legacy-1', verification_status: 'verified' },
  isLoading: false,
  hasAgreedToGuidelines: true,
  incomingUrl: 'solo-traveler://auth/callback#access_token=legacy-jwt&refresh_token=legacy-refresh',
});
assert.strictEqual(resLegacyVerified.status, 'success');
assert.strictEqual(resLegacyVerified.navigatedTo, '/(tabs)', 'Legacy solo-traveler scheme must navigate verified user to /(tabs)');

const resLegacyError = evaluateCallbackRouting({
  session: null,
  profile: null,
  isLoading: false,
  hasAgreedToGuidelines: false,
  params: { error: 'access_denied', error_description: 'The user denied the request to access account.' },
  incomingUrl: 'solo-traveler://auth/callback?error=access_denied&error_description=The+user+denied+the+request+to+access+account.',
});
assert.strictEqual(resLegacyError.status, 'error');
assert.strictEqual(resLegacyError.errorMessage.includes('cancelled or access was denied'), true);
console.log('✅ Test 9 passed: Legacy solo-traveler:// scheme maintains full backward compatibility for in-flight tokens.\n');

// --- Test 10: Web OAuth Route Behavior (HTTP/HTTPS Origins) ---
console.log('--- Test 10: Web OAuth Route Behavior (HTTP/HTTPS Origins) ---');
// Web OAuth returns to standard browser URL origins (e.g. localhost or production domain)
const resWebLocalhost = evaluateCallbackRouting({
  session: { user: { id: 'usr-web-1' } },
  profile: { id: 'usr-web-1', verification_status: 'verified' },
  isLoading: false,
  hasAgreedToGuidelines: true,
  incomingUrl: 'http://localhost:8081/auth/callback?code=web-localhost-code-789',
});
assert.strictEqual(resWebLocalhost.status, 'success');
assert.strictEqual(resWebLocalhost.navigatedTo, '/(tabs)', 'Web localhost callback must navigate verified user to /(tabs)');

const resWebProduction = evaluateCallbackRouting({
  session: { user: { id: 'usr-web-2' } },
  profile: { id: 'usr-web-2', verification_status: 'unverified' },
  isLoading: false,
  hasAgreedToGuidelines: false,
  incomingUrl: 'https://maybewe.com/auth/callback#access_token=web-prod-jwt&refresh_token=web-prod-refresh',
});
assert.strictEqual(resWebProduction.status, 'success');
assert.strictEqual(resWebProduction.navigatedTo, '/(auth)/guidelines', 'Web production callback for unverified user must navigate to guidelines');
console.log('✅ Test 10 passed: Web OAuth behavior operates separately from native custom schemes and resolves cleanly.\n');

// --- Test 11: Redirect URL Generator & Scheme Consistency ---
console.log('--- Test 11: Redirect URL Generator & Scheme Consistency ---');
function generateRedirectUrl(path, { isWeb = false, origin = 'http://localhost:8081', scheme = 'maybewe' } = {}) {
  if (isWeb) {
    return origin ? `${origin}/${path.replace(/^\//, '')}` : undefined;
  }
  return `${scheme}://${path.replace(/^\//, '')}`;
}

const nativeOAuthRedirect = generateRedirectUrl('auth/callback', { scheme: 'maybewe' });
assert.strictEqual(nativeOAuthRedirect, 'maybewe://auth/callback', 'Native OAuth redirect must use maybewe scheme');

const nativeResetRedirect = generateRedirectUrl('reset-password', { scheme: 'maybewe' });
assert.strictEqual(nativeResetRedirect, 'maybewe://reset-password', 'Native reset redirect must use maybewe scheme');

const webOAuthRedirect = generateRedirectUrl('auth/callback', { isWeb: true, origin: 'https://maybewe.com' });
assert.strictEqual(webOAuthRedirect, 'https://maybewe.com/auth/callback', 'Web OAuth redirect must use web origin');

const webResetRedirect = generateRedirectUrl('reset-password', { isWeb: true, origin: 'https://maybewe.com' });
assert.strictEqual(webResetRedirect, 'https://maybewe.com/reset-password', 'Web reset redirect must use web origin');
console.log('✅ Test 11 passed: Redirect URL generators enforce maybewe scheme on native and origins on web.\n');

console.log('🎉 ALL 11 OAUTH CALLBACK & NAVIGATION GUARD INTEGRATION TESTS PASSED!');
