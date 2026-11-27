const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Test destination matching and discovery eligibility rules
// Load destinationDiscovery.js via Babel transform in Node
const babel = require('@babel/core');

function loadModule(relPath) {
  const fullPath = path.resolve(__dirname, '..', relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  // Replace require('../assets/...') image requires with stub strings for Node unit test
  const stubbed = src.replace(/require\((['"])\.\.\/assets\/[^'"]+\1\)/g, (_, q) => `${q}stub-image${q}`);
  const { code } = babel.transformSync(stubbed, {
    presets: ['babel-preset-expo'],
    filename: fullPath,
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', '__filename', '__dirname', code);
  const localRequire = (id) => {
    if (id.startsWith('.')) {
      const target = path.resolve(path.dirname(fullPath), id);
      if (target.endsWith('supabaseClient.js') || target.endsWith('supabaseClient')) {
        return { supabase: null, isSupabaseConfigured: false, isValidUUID: () => false };
      }
      if (target.endsWith('tripPlanner.js') || target.endsWith('tripPlanner')) {
        return {
          normalizeTrip: (t) => t,
          getUserTrips: async () => [],
          getTripMembers: async () => [],
          getUserJoinedTrips: async () => [],
          getUserPendingRequests: async () => [],
        };
      }
    }
    return require(id);
  };
  fn(localRequire, mod, mod.exports, fullPath, path.dirname(fullPath));
  return mod.exports;
}

const discovery = loadModule('frontend/lib/destinationDiscovery.js');

// 1. Verify 8 curated destinations and 3 homepage destinations
assert.strictEqual(discovery.CURATED_DESTINATIONS.length, 8, 'Should have exactly 8 curated destinations');
assert.deepStrictEqual(
  discovery.CURATED_DESTINATIONS.map((d) => d.name),
  ['Coorg', 'Goa', 'Manali', 'Ladakh', 'Pondicherry', 'Maharashtra', 'Kerala', 'Hyderabad']
);
assert.strictEqual(discovery.HOMEPAGE_TRENDING_DESTINATIONS.length, 3, 'Homepage should show 3 trending destinations');
assert.deepStrictEqual(
  discovery.HOMEPAGE_TRENDING_DESTINATIONS.map((d) => d.name),
  ['Coorg', 'Goa', 'Manali']
);

// 2. Verify all 8 destination image files exist on disk
const destImgFiles = [
  'coorg.jpg',
  'goa.jpg',
  'manali.jpg',
  'ladakh.jpg',
  'pondicherry.jpg',
  'maharashtra.jpg',
  'kerala.jpg',
  'hyderabad.jpg',
];
for (const file of destImgFiles) {
  const p = path.resolve(__dirname, '..', 'frontend/assets/images/destinations', file);
  assert.ok(fs.existsSync(p), `Missing destination image: ${file}`);
  assert.ok(fs.statSync(p).size > 50000, `Destination image too small: ${file}`);
}

// 3. Verify reliable destination matching
assert.ok(discovery.doesTripMatchDestination({ destination: 'Coorg' }, 'coorg'));
assert.ok(discovery.doesTripMatchDestination({ destination: 'Coorg, Karnataka' }, 'coorg'));
assert.ok(discovery.doesTripMatchDestination({ destination: 'Kodagu' }, 'coorg'));
assert.ok(!discovery.doesTripMatchDestination({ destination: 'Bangalore, Karnataka' }, 'coorg'));

assert.ok(discovery.doesTripMatchDestination({ destination: 'Goa' }, 'goa'));
assert.ok(discovery.doesTripMatchDestination({ destination: 'North Goa' }, 'goa'));
assert.ok(!discovery.doesTripMatchDestination({ destination: 'Gokarna' }, 'goa'), 'Goa must NOT loosely match Gokarna');

assert.ok(discovery.doesTripMatchDestination({ destination: 'Manali' }, 'manali'));
assert.ok(discovery.doesTripMatchDestination({ destination: 'Old Manali, Himachal Pradesh' }, 'manali'));

assert.ok(discovery.doesTripMatchDestination({ destination: 'Leh, Ladakh' }, 'ladakh'));
assert.ok(discovery.doesTripMatchDestination({ destination: 'Ladakh' }, 'ladakh'));

assert.ok(discovery.doesTripMatchDestination({ destination: 'Pondicherry' }, 'pondicherry'));
assert.ok(discovery.doesTripMatchDestination({ destination: 'Puducherry' }, 'pondicherry'));

assert.ok(discovery.doesTripMatchDestination({ destination: 'Maharashtra' }, 'maharashtra'));
assert.ok(discovery.doesTripMatchDestination({ destination: 'Lonavala, Maharashtra' }, 'maharashtra'));

assert.ok(discovery.doesTripMatchDestination({ destination: 'Kerala' }, 'kerala'));
assert.ok(discovery.doesTripMatchDestination({ destination: 'Munnar, Kerala' }, 'kerala'));

assert.ok(discovery.doesTripMatchDestination({ destination: 'Hyderabad' }, 'hyderabad'));
assert.ok(discovery.doesTripMatchDestination({ destination: 'Hyderabad, Telangana' }, 'hyderabad'));

// 4. Verify eligibility filtering (no cancelled, deleted, completed, or private trips)
assert.ok(discovery.isTripEligibleForDiscovery({ id: '1', status: 'active', is_public: true }));
assert.ok(!discovery.isTripEligibleForDiscovery({ id: '2', status: 'cancelled', is_public: true }));
assert.ok(!discovery.isTripEligibleForDiscovery({ id: '3', status: 'completed', is_public: true }));
assert.ok(!discovery.isTripEligibleForDiscovery({ id: '4', status: 'active', is_public: false }));
assert.ok(!discovery.isTripEligibleForDiscovery({ id: '5', status: 'active', is_public: true, deleted_at: '2026-01-01T00:00:00Z' }));

console.log('ALL DESTINATION DISCOVERY TESTS PASSED');
