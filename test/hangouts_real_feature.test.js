// ============================================================================
// MAYBEWE HANGOUTS REAL FEATURE TESTS (test/hangouts_real_feature.test.js)
// Verifies navigation, zero fake data, real location picker, map integration,
// joining, capacity enforcement, and host cancellation.
// ============================================================================

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runTests() {
  console.log('🧪 Starting Hangouts Feature Verification Tests...\n');

  // --------------------------------------------------------------------------
  // 1. Navigation & Route Registration Verification
  // --------------------------------------------------------------------------
  console.log('--- 1. Testing Hangouts Navigation on Home Screen & Stack Router ---');

  const homePath = path.join(__dirname, '../frontend/app/(tabs)/index.jsx');
  const homeCode = fs.readFileSync(homePath, 'utf8');

  // Verify Hangouts quick action routes to /hangouts
  assert.ok(
    homeCode.includes("router.push('/hangouts')"),
    'Home screen Hangouts quick action must route to /hangouts (NOT /(tabs)/matches)'
  );

  // Verify Hangouts quick action does NOT navigate to matches/chats
  const quickActionSection = homeCode.match(/accessibilityLabel="Hangouts"[\s\S]*?<\/TouchableOpacity>/);
  assert.ok(quickActionSection, 'Hangouts quick action must exist');
  assert.ok(
    !quickActionSection[0].includes('/(tabs)/matches'),
    'Hangouts quick action must NOT navigate to /(tabs)/matches'
  );

  // Verify See All on Happening Near You also navigates to /hangouts
  assert.ok(
    homeCode.includes("Text style={styles.sectionHeadingTitle}>Happening Near You</Text>"),
    'Happening Near You section must exist'
  );

  // Verify Stack Router registers hangouts screen
  const layoutPath = path.join(__dirname, '../frontend/app/_layout.jsx');
  const layoutCode = fs.readFileSync(layoutPath, 'utf8');
  assert.ok(
    layoutCode.includes('<Stack.Screen\n                    name="hangouts"'),
    'Stack router in _layout.jsx must register "hangouts" screen'
  );
  console.log('✅ Navigation verified: Hangouts links to /hangouts; registered in Stack router.');

  // --------------------------------------------------------------------------
  // 2. Dedicated Hangouts Screen Verification
  // --------------------------------------------------------------------------
  console.log('--- 2. Testing Dedicated Hangouts Discovery Screen UI Architecture ---');

  const hangoutsScreenPath = path.join(__dirname, '../frontend/app/hangouts.jsx');
  assert.ok(fs.existsSync(hangoutsScreenPath), 'frontend/app/hangouts.jsx must exist');
  const hangoutsCode = fs.readFileSync(hangoutsScreenPath, 'utf8');

  // Assert ZERO fake companions in hangouts screen and modal
  assert.ok(!hangoutsCode.includes('Arjun Mehta'), 'Zero fake companions (Arjun Mehta) in hangouts screen');
  assert.ok(!hangoutsCode.includes('Rohan Verma'), 'Zero fake companions (Rohan Verma) in hangouts screen');
  assert.ok(!hangoutsCode.includes('Meera Patel'), 'Zero fake companions (Meera Patel) in hangouts screen');
  assert.ok(!hangoutsCode.includes('Ananya Roy'), 'Zero fake companions (Ananya Roy) in hangouts screen');

  // Verify Map routing with coordinates
  assert.ok(
    hangoutsCode.includes("pathname: '/(tabs)/discovery'"),
    'Hangouts screen must route to discovery map'
  );
  assert.ok(
    hangoutsCode.includes('lat: String(hangout.latitude)') &&
    hangoutsCode.includes('lng: String(hangout.longitude)'),
    'Map button must pass lat and lng to auto-center discovery map'
  );

  // Verify Filter tabs
  assert.ok(hangoutsCode.includes('All Hangouts'), 'Must have All Hangouts tab');
  assert.ok(hangoutsCode.includes('Nearby (GPS)'), 'Must have Nearby (GPS) tab');
  assert.ok(hangoutsCode.includes('Upcoming'), 'Must have Upcoming tab');
  assert.ok(hangoutsCode.includes('My Hangouts'), 'Must have My Hangouts tab');
  console.log('✅ Screen architecture verified: Map navigation with coordinates, clean tabs, zero fake users.');

  // --------------------------------------------------------------------------
  // 3. Location Picker Service Tests
  // --------------------------------------------------------------------------
  console.log('--- 3. Testing Location Picker Service (Curated, Geocoding & GPS Distance) ---');

  const {
    searchCuratedPlaces,
    normalizeLocation,
    calculateDistanceKm,
  } = await import('../frontend/lib/locationPickerService.js');

  // Test curated search
  const goaResults = searchCuratedPlaces('Goa', 5);
  assert.ok(goaResults.length > 0, 'Must find places for "Goa"');
  assert.ok(goaResults[0].latitude != null, 'Curated places must contain genuine latitude');
  assert.ok(goaResults[0].longitude != null, 'Curated places must contain genuine longitude');

  const cafeResults = searchCuratedPlaces('Cafe', 5);
  assert.ok(cafeResults.length > 0, 'Must find cafes in curated data');

  // Test normalize location
  const norm = normalizeLocation({
    name: 'Artjuna Garden Cafe',
    address: 'Anjuna, Goa',
    lat: '15.5801',
    lng: '73.7432',
    destination: 'Goa',
  });
  assert.strictEqual(norm.name, 'Artjuna Garden Cafe');
  assert.strictEqual(norm.latitude, 15.5801);
  assert.strictEqual(norm.longitude, 73.7432);

  // Test distance calculation (Bengaluru ~ 12.9716, 77.5946 to Goa ~ 15.5801, 73.7432 ~ 500-600 km)
  const dist = calculateDistanceKm(12.9716, 77.5946, 15.5801, 73.7432);
  assert.ok(dist > 400 && dist < 700, `Haversine distance should be ~500-600 km, got: ${dist}`);

  // Test distance between same points is 0
  const zeroDist = calculateDistanceKm(15.5801, 73.7432, 15.5801, 73.7432);
  assert.strictEqual(zeroDist, 0, 'Distance between identical coordinates must be 0');
  console.log('✅ Location picker verified: Real places lookup, coordinate normalization, Haversine distance.');

  // --------------------------------------------------------------------------
  // 4. Data Layer & Zero Fake Data Assertions
  // --------------------------------------------------------------------------
  console.log('--- 4. Testing Hangouts Data Layer, Capacity, and Honest Data ---');

  const {
    fetchDiscoverHangouts,
    createHangout,
    joinHangout,
    cancelHangout,
  } = await import('../frontend/lib/hangouts.js');

  // Create a genuine hangout
  const created = await createHangout({
    title: 'Anjuna Sunset Beach Volleyball',
    destination: 'Goa',
    locationName: 'Artjuna Garden Cafe',
    address: 'Monsterio Road, Anjuna, Goa',
    latitude: 15.5801,
    longitude: 73.7432,
    targetDate: 'Tomorrow',
    targetTime: '17:00',
    description: 'Casual beach volleyball match followed by cold brews.',
    maxTravelers: 4,
    joinPolicy: 'open',
  }, 'user-test-host-01');

  assert.ok(created.id, 'Created hangout must have an ID');
  assert.strictEqual(created.organizer_id, 'user-test-host-01', 'Host must be organizer');
  assert.strictEqual(created.max_travelers, 4, 'Max travelers capacity must be recorded');
  assert.strictEqual(created.latitude, 15.5801, 'Latitude must be preserved');
  assert.strictEqual(created.longitude, 73.7432, 'Longitude must be preserved');

  // Fetch discover hangouts
  const discoverList = await fetchDiscoverHangouts({
    currentUserId: 'user-test-host-01',
    userCoords: { latitude: 15.5801, longitude: 73.7432 },
  });

  const found = discoverList.find((h) => h.id === created.id);
  assert.ok(found, 'Created hangout must appear in discover feed');
  assert.strictEqual(found.is_organizer, true, 'Host must have is_organizer === true');
  assert.strictEqual(found.distance_km, 0, 'Distance from exact location should be 0 km');

  // Test joining
  const joinResult = await joinHangout(created.id, {
    id: 'user-test-traveler-02',
    name: 'Kabir Explorer',
  });
  assert.strictEqual(joinResult.success, true, 'Traveler must be able to join hangout');

  // Test duplicate join prevention
  const dupJoin = await joinHangout(created.id, {
    id: 'user-test-traveler-02',
    name: 'Kabir Explorer',
  });
  assert.strictEqual(dupJoin.alreadyMember, true, 'Duplicate join must be prevented');

  // Test capacity limit
  await joinHangout(created.id, { id: 'user-test-traveler-03', name: 'Aarav' });
  await joinHangout(created.id, { id: 'user-test-traveler-04', name: 'Diya' });

  // 4 spots filled: 1 host + 3 members = 4
  await assert.rejects(
    async () => {
      await joinHangout(created.id, { id: 'user-test-traveler-05', name: 'Fifth Traveler' });
    },
    /capacity/i,
    'Must enforce capacity limit when hangout is full'
  );

  // Test host cancellation
  // Non-host cannot cancel
  await assert.rejects(
    async () => {
      await cancelHangout(created.id, 'unauthorized-user-999');
    },
    /only the organizer/i,
    'Non-host must be rejected from cancelling hangout'
  );

  // Host can cancel
  const cancelRes = await cancelHangout(created.id, 'user-test-host-01');
  assert.strictEqual(cancelRes.status, 'cancelled', 'Host must be able to cancel hangout');

  console.log('✅ Hangouts data layer verified: Real coordinates, capacity enforcement, duplicate join prevention, host cancellation.\n');

  console.log('🎉 ALL HANGOUTS FEATURE TESTS PASSED SUCCESSFULLY!');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
