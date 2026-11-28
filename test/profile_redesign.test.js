// ============================================================================
// MAYBEWE — COMPLETE PROFILE SCREEN REDESIGN TESTS
// Verifies shared ProfileView usage, removal of Travel Experience,
// 3-card Traveler Stats, real trip-based stats calculation, and privacy.
// ============================================================================

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runTests() {
  console.log('🧪 Running Profile Screen Redesign Tests...\n');

  const {
    computeTravelerStats,
    computeRealMatchPercentage,
    formatCompactCount,
  } = await import('../frontend/lib/profileStats.js');

  const profileViewCode = fs.readFileSync(
    path.join(__dirname, '../frontend/components/ProfileView.jsx'),
    'utf8'
  );
  const ownProfileCode = fs.readFileSync(
    path.join(__dirname, '../frontend/app/(tabs)/profile.jsx'),
    'utf8'
  );
  const publicProfileCode = fs.readFileSync(
    path.join(__dirname, '../frontend/app/profile/[id].jsx'),
    'utf8'
  );

  // 1. Unified ProfileView & Travel Experience Removal
  console.log('--- 1. Verifying Unified ProfileView & Travel Experience Removal ---');
  assert.ok(ownProfileCode.includes('<ProfileView'), '(tabs)/profile.jsx must render shared ProfileView');
  assert.ok(publicProfileCode.includes('<ProfileView'), 'profile/[id].jsx must render shared ProfileView');

  assert.ok(!profileViewCode.includes('Travel Experience'), 'ProfileView must NOT include Travel Experience');
  assert.ok(!publicProfileCode.includes('Travel Experience'), 'profile/[id].jsx must NOT include Travel Experience');

  assert.ok(profileViewCode.includes('Traveler Stats'), 'Must include Traveler Stats heading');
  assert.ok(profileViewCode.includes('Tours') && profileViewCode.includes('Completed'), 'Must include Tours Completed card');
  assert.ok(profileViewCode.includes('Countries') && profileViewCode.includes('Visited'), 'Must include Countries Visited card');
  assert.ok(profileViewCode.includes('Cities Explored'), 'Must include Cities Explored card');
  assert.ok(profileViewCode.includes('Trip Info'), 'Must include Trip Info section');
  assert.ok(profileViewCode.includes('Posts') && profileViewCode.includes('Followers') && profileViewCode.includes('Following'), 'Must include Posts, Followers, Following stats');
  console.log('✅ Unified ProfileView and 3-card Traveler Stats verified.');

  // 2. Real Trip-Based Traveler Stats Calculation
  console.log('--- 2. Testing Traveler Stats Calculation ---');
  const emptyStats = computeTravelerStats([]);
  assert.deepStrictEqual(
    {
      toursCompleted: emptyStats.toursCompleted,
      countriesVisited: emptyStats.countriesVisited,
      citiesExplored: emptyStats.citiesExplored,
    },
    { toursCompleted: 0, countriesVisited: 0, citiesExplored: 0 },
    'Empty trips must yield 0 stats (zero fabricated numbers)'
  );

  const sampleTrips = [
    { id: 't1', destination: 'Goa', country: 'India', date_from: '2024-01-10', date_to: '2024-01-15', status: 'active' },
    { id: 't2', destination: 'Jaipur', country: 'India', date_from: '2024-05-01', date_to: '2024-05-05', status: 'completed' },
    { id: 't3', destination: 'Manali', country: 'India', date_from: '2024-06-01', date_to: '2024-06-05', status: 'cancelled' },
    { id: 't4', destination: 'Berlin', country: 'Germany', date_from: '2027-12-01', date_to: '2027-12-10', status: 'active' },
  ];
  const computed = computeTravelerStats(sampleTrips);
  assert.strictEqual(computed.toursCompleted, 2, 'Cancelled trip must NOT count as completed (expected 2)');
  assert.strictEqual(computed.countriesVisited, 2, 'Must count 2 unique non-cancelled countries (India, Germany)');
  assert.strictEqual(computed.citiesExplored, 3, 'Must count 3 unique non-cancelled cities (Goa, Jaipur, Berlin)');
  assert.strictEqual(computed.upcomingTrips.length, 1, 'Must have 1 upcoming trip (Berlin)');
  assert.strictEqual(computed.completedTrips.length, 2, 'Must have 2 completed trips');
  console.log('✅ Traveler stats calculation verified (cancelled trips excluded).');

  // 3. Real Match Percentage & Compact Counts
  console.log('--- 3. Testing Match Percentage & Compact Formatting ---');
  assert.strictEqual(
    computeRealMatchPercentage({ id: 'u1', travel_styles: ['Culture'] }, { id: 'u1', travel_styles: ['Culture'] }),
    null,
    'Own profile must NOT show a match percentage'
  );
  assert.strictEqual(
    computeRealMatchPercentage({ id: 'u1', travel_styles: [] }, { id: 'u2', travel_styles: ['Culture'] }),
    null,
    'Missing travel styles must return null instead of fabricating a match score'
  );
  const match = computeRealMatchPercentage(
    { id: 'u1', travel_styles: ['Culture', 'Food'] },
    { id: 'u2', travel_styles: ['Culture', 'Food', 'Trekking'] }
  );
  assert.ok(typeof match === 'number' && match >= 65 && match <= 98, `Valid match score expected, got ${match}`);

  assert.strictEqual(formatCompactCount(24), '24');
  assert.strictEqual(formatCompactCount(1400), '1.4K');
  assert.strictEqual(formatCompactCount(312), '312');
  console.log('✅ Match percentage & compact count formatting verified.');

  console.log('\n🎉 ALL PROFILE REDESIGN TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
