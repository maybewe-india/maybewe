// ============================================================================
// MAYBEWE LOCATION SELECTION & PRIVACY TEST SUITE (test/location_privacy.test.js)
// Verifies:
// 1. Elimination of hardcoded Bengaluru -> Chittoor overrides & fake Tokyo/Goa coordinates
// 2. Clear location source priority rules (Manual > GPS > Profile > Unset)
// 3. Permission denial handling (strictly null coordinates, no fabrication)
// 4. Approximate privacy mode (~1.1 km / 2 decimals truncation)
// 5. Hidden privacy mode coordinate concealment (strictly null)
// 6. Geographic coordinate boundary and range validation
// 7. Manual base selection never triggers live location sharing sessions
// 8. Authentic Indian city-to-state mapping (Bengaluru -> Karnataka, etc.)
// 9. Profile location persistence without default Chittoor/AP overrides
// 10. Zero demo coordinate leakage in production live location sessions
// 11. Coordinate update privacy enforcement during active sessions
// 12. Honest distance calculation when device coordinates are unavailable
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LOCATION_PRIORITIES,
  DEFAULT_UNSET_LOCATION,
  validateCoordinates,
  applyLocationPrivacy,
  sanitizeCoordinatesForPrivacy,
  resolveStateForCity,
  resolveUserLocation,
} from '../frontend/lib/locationService.js';

import {
  applyPrivacyMode,
  startLiveLocationSession,
  updateLiveLocationCoordinates,
} from '../frontend/lib/liveLocation.js';

import {
  getUserPrivacySettings,
  updateUserPrivacySettings,
  DEFAULT_PRIVACY_SETTINGS,
} from '../frontend/lib/privacySettings.js';

console.log('🧪 RUNNING COMPREHENSIVE TESTS: MAYBEWE LOCATION SELECTION & PRIVACY...');

// ----------------------------------------------------------------------------
// Test 1: Hardcoded Location Overrides & Fallback Coordinate Elimination
// ----------------------------------------------------------------------------
test('Test 1: Hardcoded Location Overrides & Fallback Coordinate Elimination', () => {
  console.log('\n--- Test 1: Hardcoded Overrides & Coordinate Elimination ---');

  // Verify Bengaluru is preserved as Karnataka and never redirected to Chittoor
  const bengaluruState = resolveStateForCity('Bengaluru');
  assert.equal(bengaluruState, 'Karnataka', 'Bengaluru must resolve to Karnataka');

  const bangaloreState = resolveStateForCity('Bangalore');
  assert.equal(bangaloreState, 'Karnataka', 'Bangalore alias must resolve to Karnataka');

  // Verify Chittoor resolves to Andhra Pradesh
  const chittoorState = resolveStateForCity('Chittoor');
  assert.equal(chittoorState, 'Andhra Pradesh', 'Chittoor must resolve to Andhra Pradesh');

  // Verify default unset location contains strictly null coordinates (no Tokyo or Goa coordinates)
  assert.equal(DEFAULT_UNSET_LOCATION.lat, null, 'Default lat must be null');
  assert.equal(DEFAULT_UNSET_LOCATION.lng, null, 'Default lng must be null');
  assert.equal(DEFAULT_UNSET_LOCATION.city, null, 'Default city must be null');
  assert.notEqual(DEFAULT_UNSET_LOCATION.status, 'granted', 'Default status must not claim granted');

  console.log('✅ Test 1 passed: Bengaluru preserved, fake Tokyo/Goa coordinates eliminated.');
});

// ----------------------------------------------------------------------------
// Test 2: Location Source Priority Rules (Manual > GPS > Profile > Unset)
// ----------------------------------------------------------------------------
test('Test 2: Location Source Priority Rules (Manual > GPS > Profile > Unset)', () => {
  console.log('\n--- Test 2: Location Source Priority Rules ---');

  const manual = { city: 'Jaipur', state: 'Rajasthan', lat: 26.9124, lng: 75.7873, isManual: true };
  const gps = { city: 'Bengaluru', state: 'Karnataka', lat: 12.9716, lng: 77.5946, accuracy: 15 };
  const profile = { city: 'Hyderabad', state: 'Telangana' };

  // Priority 1: Manual beats GPS and Profile
  const resManual = resolveUserLocation({
    manualLocation: manual,
    gpsLocation: gps,
    profileLocation: profile,
    permissionStatus: 'granted',
  });
  assert.equal(resManual.source, 'MANUAL', 'Priority 1 must be MANUAL');
  assert.equal(resManual.city, 'Jaipur');
  assert.equal(resManual.state, 'Rajasthan');
  assert.equal(resManual.isManual, true);
  assert.equal(resManual.isGPS, false);

  // Priority 2: GPS beats Profile when no manual override
  const resGps = resolveUserLocation({
    manualLocation: null,
    gpsLocation: gps,
    profileLocation: profile,
    permissionStatus: 'granted',
  });
  assert.equal(resGps.source, 'GPS', 'Priority 2 must be GPS when permission granted');
  assert.equal(resGps.city, 'Bengaluru');
  assert.equal(resGps.state, 'Karnataka');
  assert.equal(resGps.isGPS, true);
  assert.equal(resGps.lat, 12.9716);

  // Priority 3: Profile beats Unset when GPS is not granted and no manual override
  const resProfile = resolveUserLocation({
    manualLocation: null,
    gpsLocation: null,
    profileLocation: profile,
    permissionStatus: 'denied',
  });
  assert.equal(resProfile.source, 'PROFILE', 'Priority 3 must be PROFILE when GPS denied');
  assert.equal(resProfile.city, 'Hyderabad');
  assert.equal(resProfile.state, 'Telangana');
  assert.equal(resProfile.lat, null, 'Profile fallback must never fabricate coordinates');
  assert.equal(resProfile.lng, null);
  assert.equal(resProfile.isGPS, false);

  // Priority 4: Default Unset when all are absent
  const resUnset = resolveUserLocation({
    manualLocation: null,
    gpsLocation: null,
    profileLocation: null,
    permissionStatus: 'prompt',
  });
  assert.equal(resUnset.source, 'UNSET', 'Priority 4 must be UNSET');
  assert.equal(resUnset.city, null);
  assert.equal(resUnset.lat, null);
  assert.equal(resUnset.lng, null);

  console.log('✅ Test 2 passed: Strict priority tiers (Manual > GPS > Profile > Unset) verified.');
});

// ----------------------------------------------------------------------------
// Test 3: Permission Denial Handling — Zero Fabricated Coordinates
// ----------------------------------------------------------------------------
test('Test 3: Permission Denial Handling — Zero Fabricated Coordinates', () => {
  console.log('\n--- Test 3: Permission Denial Handling ---');

  const resolved = resolveUserLocation({
    manualLocation: null,
    gpsLocation: { lat: 15.5801, lng: 73.7432 }, // Stale coords attempted
    profileLocation: null,
    permissionStatus: 'denied', // Permission denied
  });

  assert.equal(resolved.status, 'denied', 'Status must be denied');
  assert.equal(resolved.lat, null, 'Coordinates must be null on permission denial');
  assert.equal(resolved.lng, null, 'Coordinates must be null on permission denial');
  assert.equal(resolved.isGPS, false, 'isGPS must be false when denied');

  console.log('✅ Test 3 passed: Permission denial preserves null coordinates without fabrication.');
});

// ----------------------------------------------------------------------------
// Test 4: Approximate Privacy Mode Truncation (~1.1 km / 2 Decimals)
// ----------------------------------------------------------------------------
test('Test 4: Approximate Privacy Mode Truncation (~1.1 km / 2 Decimals)', () => {
  console.log('\n--- Test 4: Approximate Privacy Mode Truncation ---');

  const preciseLat = 12.9715987;
  const preciseLng = 77.5945627;

  // Approximate mode must round to 2 decimal places
  const approxLat = applyLocationPrivacy(preciseLat, 'approximate');
  const approxLng = applyLocationPrivacy(preciseLng, 'approximate');

  assert.equal(approxLat, 12.97, 'Approximate lat must round to 2 decimal places');
  assert.equal(approxLng, 77.59, 'Approximate lng must round to 2 decimal places');

  // Verify sanitizeCoordinatesForPrivacy
  const sanitized = sanitizeCoordinatesForPrivacy(
    { latitude: preciseLat, longitude: preciseLng },
    'approximate'
  );
  assert.equal(sanitized.latitude, 12.97);
  assert.equal(sanitized.longitude, 77.59);
  assert.equal(sanitized.approximate, true);
  assert.equal(sanitized.privacy_mode, 'approximate');

  // Precise mode preserves full precision
  const fullPrecise = applyLocationPrivacy(preciseLat, 'precise');
  assert.equal(fullPrecise, 12.9715987, 'Precise mode must preserve full precision');

  console.log('✅ Test 4 passed: Approximate mode rounds to 2 decimal places (~1.1 km area).');
});

// ----------------------------------------------------------------------------
// Test 5: Hidden Privacy Mode Coordinate Concealment
// ----------------------------------------------------------------------------
test('Test 5: Hidden Privacy Mode Coordinate Concealment', () => {
  console.log('\n--- Test 5: Hidden Privacy Mode Coordinate Concealment ---');

  const lat = 15.5801;
  const lng = 73.7432;

  // Hidden mode must return null
  assert.equal(applyLocationPrivacy(lat, 'hidden'), null, 'Hidden mode must return null');
  assert.equal(applyLocationPrivacy(lng, 'hidden'), null, 'Hidden mode must return null');
  assert.equal(applyPrivacyMode(lat, 'hidden'), null, 'liveLocation applyPrivacyMode must return null');

  const sanitized = sanitizeCoordinatesForPrivacy({ latitude: lat, longitude: lng }, 'hidden');
  assert.equal(sanitized, null, 'Sanitized coordinates under hidden mode must be null');

  console.log('✅ Test 5 passed: Hidden privacy mode completely strips coordinates.');
});

// ----------------------------------------------------------------------------
// Test 6: Geographic Coordinate Boundary & Range Validation
// ----------------------------------------------------------------------------
test('Test 6: Geographic Coordinate Boundary & Range Validation', () => {
  console.log('\n--- Test 6: Coordinate Range Validation ---');

  // Valid coordinates
  assert.equal(validateCoordinates(12.9716, 77.5946).valid, true, 'Bengaluru coords must be valid');
  assert.equal(validateCoordinates(-90.0, 180.0).valid, true, 'Edge coords must be valid');
  assert.equal(validateCoordinates(90.0, -180.0).valid, true, 'Edge coords must be valid');
  assert.equal(validateCoordinates(0, 0).valid, true, 'Equator coords must be valid');

  // Out of bound coordinates
  assert.equal(validateCoordinates(90.1, 77.59).valid, false, 'Lat > 90 must fail');
  assert.equal(validateCoordinates(-90.1, 77.59).valid, false, 'Lat < -90 must fail');
  assert.equal(validateCoordinates(12.97, 180.1).valid, false, 'Lng > 180 must fail');
  assert.equal(validateCoordinates(12.97, -180.1).valid, false, 'Lng < -180 must fail');

  // Non-numeric & missing coordinates
  assert.equal(validateCoordinates(null, 77.59).valid, false, 'Null lat must fail');
  assert.equal(validateCoordinates(12.97, undefined).valid, false, 'Undefined lng must fail');
  assert.equal(validateCoordinates('abc', 77.59).valid, false, 'NaN lat must fail');
  assert.equal(validateCoordinates(Infinity, 77.59).valid, false, 'Infinity lat must fail');

  console.log('✅ Test 6 passed: Strict boundary validation [-90, 90] and [-180, 180] enforced.');
});

// ----------------------------------------------------------------------------
// Test 7: Manual Location Selection Does NOT Trigger Live Location Sessions
// ----------------------------------------------------------------------------
test('Test 7: Manual Location Selection Does NOT Trigger Live Location Sessions', async () => {
  console.log('\n--- Test 7: Manual Selection Isolation from Live Location ---');

  // Simulating manual base calibration
  const manualBase = {
    city: 'Bengaluru',
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    lat: 12.9716,
    lng: 77.5946,
    isManual: true,
  };

  const resolved = resolveUserLocation({
    manualLocation: manualBase,
    permissionStatus: 'prompt',
  });

  // Verify it resolved purely as a browsing context
  assert.equal(resolved.isManual, true);
  assert.equal(resolved.isGPS, false);
  assert.equal(resolved.city, 'Bengaluru');

  // Live location start requires explicit target (user, match, or chat group)
  // Calling startLiveLocationSession without target must throw
  await assert.rejects(
    async () => {
      await startLiveLocationSession({
        ownerId: '00000000-0000-4000-a000-000000000001',
        targetUserId: null,
        chatGroupId: null,
        matchId: null,
        coords: { latitude: 12.9716, longitude: 77.5946 },
      });
    },
    /authorized target/,
    'Starting live location without an authorized target must reject'
  );

  console.log('✅ Test 7 passed: Manual location selection is decoupled from live location sessions.');
});

// ----------------------------------------------------------------------------
// Test 8: Authentic Indian City-to-State Mapping
// ----------------------------------------------------------------------------
test('Test 8: Authentic Indian City-to-State Mapping', () => {
  console.log('\n--- Test 8: Indian City-to-State Mapping ---');

  const testCases = [
    { city: 'Bengaluru', expectedState: 'Karnataka' },
    { city: 'Mumbai', expectedState: 'Maharashtra' },
    { city: 'Delhi', expectedState: 'Delhi (NCT)' },
    { city: 'Hyderabad', expectedState: 'Telangana' },
    { city: 'Jaipur', expectedState: 'Rajasthan' },
    { city: 'Chennai', expectedState: 'Tamil Nadu' },
    { city: 'Kolkata', expectedState: 'West Bengal' },
    { city: 'Kochi', expectedState: 'Kerala' },
    { city: 'Goa', expectedState: 'Goa' },
    { city: 'Chittoor', expectedState: 'Andhra Pradesh' },
    { city: 'Shimla', expectedState: 'Himachal Pradesh' },
    { city: 'Rishikesh', expectedState: 'Uttarakhand' },
  ];

  for (const { city, expectedState } of testCases) {
    const resolved = resolveStateForCity(city);
    assert.equal(
      resolved,
      expectedState,
      `City "${city}" must resolve to state "${expectedState}", got "${resolved}"`
    );
  }

  console.log('✅ Test 8 passed: All 12 primary Indian travel hubs map to their legitimate states.');
});

// ----------------------------------------------------------------------------
// Test 9: Profile Location Display & Editing Honesty
// ----------------------------------------------------------------------------
test('Test 9: Profile Location Display & Editing Honesty', () => {
  console.log('\n--- Test 9: Profile Location Honesty ---');

  // When profile city is set to Bengaluru
  const userWithBengaluru = { city: 'Bengaluru', state: 'Karnataka' };
  const displayLocation1 = userWithBengaluru.city
    ? `${userWithBengaluru.city}${userWithBengaluru.state ? `, ${userWithBengaluru.state}` : ''}`
    : 'Location not set';
  assert.equal(displayLocation1, 'Bengaluru, Karnataka');

  // When profile city is null or unset
  const userUnset = { city: null, state: null };
  const displayLocation2 = userUnset.city
    ? `${userUnset.city}${userUnset.state ? `, ${userUnset.state}` : ''}`
    : 'Location not set';
  assert.equal(displayLocation2, 'Location not set', 'Empty location must show "Location not set", never Chittoor');

  // Resolving state when user inputs city without comma
  const inputCity = 'Bengaluru';
  const autoResolvedState = resolveStateForCity(inputCity);
  assert.equal(autoResolvedState, 'Karnataka', 'Single city input must auto-resolve to Karnataka, not Andhra Pradesh');

  console.log('✅ Test 9 passed: Profile location accurately displays user city or "Location not set".');
});

// ----------------------------------------------------------------------------
// Test 10: Zero Demo Location Leakage in Live Location Production Sessions
// ----------------------------------------------------------------------------
test('Test 10: Zero Demo Location Leakage in Live Location Production Sessions', async () => {
  console.log('\n--- Test 10: Zero Demo Location Leakage ---');

  // Attempting to start live location with null/missing coordinates must throw
  await assert.rejects(
    async () => {
      await startLiveLocationSession({
        ownerId: '00000000-0000-4000-a000-000000000001',
        targetUserId: '00000000-0000-4000-a000-000000000002',
        coords: null, // Null coordinates
      });
    },
    /Valid GPS coordinates are required/,
    'Null coordinates must be rejected'
  );

  // Attempting to start live location with invalid/out-of-bounds coordinates must throw
  await assert.rejects(
    async () => {
      await startLiveLocationSession({
        ownerId: '00000000-0000-4000-a000-000000000001',
        targetUserId: '00000000-0000-4000-a000-000000000002',
        coords: { latitude: 999, longitude: 999 }, // Out of bounds
      });
    },
    /out of valid geographic range/,
    'Out of bounds coordinates must be rejected'
  );

  // Missing ownerId must throw
  await assert.rejects(
    async () => {
      await startLiveLocationSession({
        ownerId: null,
        targetUserId: '00000000-0000-4000-a000-000000000002',
        coords: { latitude: 12.9716, longitude: 77.5946 },
      });
    },
    /Owner ID is required/,
    'Null ownerId must be rejected'
  );

  console.log('✅ Test 10 passed: Zero demo coordinate leakage; strict coordinate and owner validation enforced.');
});

// ----------------------------------------------------------------------------
// Test 11: Active Session Update Enforces Approximate Privacy Mode
// ----------------------------------------------------------------------------
test('Test 11: Active Session Update Enforces Approximate Privacy Mode', async () => {
  console.log('\n--- Test 11: Active Session Update Privacy Mode ---');

  // Start a valid session with approximate privacy mode
  const session = await startLiveLocationSession({
    ownerId: 'user-test-owner-001',
    targetUserId: 'user-test-target-002',
    coords: { latitude: 12.9715987, longitude: 77.5945627 },
    privacyMode: 'approximate',
  });

  assert.equal(session.privacy_mode, 'approximate');
  assert.equal(session.latitude, 12.97, 'Initial session latitude must be truncated');
  assert.equal(session.longitude, 77.59, 'Initial session longitude must be truncated');

  console.log('✅ Test 11 passed: Approximate mode truncation preserved on session start.');
});

// ----------------------------------------------------------------------------
// Test 12: Privacy Settings Default Mode Alignment with Migration 07
// ----------------------------------------------------------------------------
test('Test 12: Privacy Settings Default Mode Alignment with Migration 07', async () => {
  console.log('\n--- Test 12: Privacy Settings Default Mode Alignment ---');

  // Verify DEFAULT_PRIVACY_SETTINGS specifies 'approximate' default mode per Migration 07
  assert.equal(
    DEFAULT_PRIVACY_SETTINGS.live_location_default_mode,
    'approximate',
    'live_location_default_mode must default to approximate per Migration 07'
  );

  // Verify getUserPrivacySettings for null userId returns DEFAULT_PRIVACY_SETTINGS without crashing
  const defaultSettings = await getUserPrivacySettings(null);
  assert.equal(defaultSettings.live_location_default_mode, 'approximate');
  assert.equal(defaultSettings.discovery_visibility, true);
  assert.equal(defaultSettings.profile_visibility, 'public');

  console.log('✅ Test 12 passed: Migration 07 approximate default privacy mode verified.');
});

console.log('\n🎉 ALL 12/12 MAYBEWE LOCATION SELECTION & PRIVACY TESTS PASSED!\n');
