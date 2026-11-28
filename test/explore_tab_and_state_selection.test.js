const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Starting Explore Tab & State Selection Tests ---');

const root = path.join(__dirname, '..');
const {
  getAllIndianStates,
  normalizeIndianStateName,
  savePersistedExploreState,
  getPersistedExploreState,
  clearPersistedExploreState,
  resolveExploreState,
  extractStateFromGeocodeAddress,
  filterApprovedListingsForState,
  getApprovedExploreListings,
  EXPLORE_CATEGORIES,
  EXPLORE_APPROVAL_STATUS,
  EXPLORE_STATE_SOURCES,
} = require(path.join(root, 'frontend/lib/exploreService.js'));

const tabsLayoutCode = fs.readFileSync(path.join(root, 'frontend/app/(tabs)/_layout.jsx'), 'utf8');
const exploreCode = fs.readFileSync(path.join(root, 'frontend/app/(tabs)/explore.jsx'), 'utf8');

async function run() {
  // 1. All 36 Indian States & Union Territories supported
  const states = getAllIndianStates();
  assert.strictEqual(states.length, 36, 'Must include all 28 States and 8 Union Territories');
  assert.strictEqual(normalizeIndianStateName('NCT of Delhi'), 'Delhi');
  assert.strictEqual(normalizeIndianStateName('Pondicherry'), 'Puducherry');
  assert.strictEqual(normalizeIndianStateName('Karnataka'), 'Karnataka');
  console.log('✓ 1. All 36 Indian States & UTs and aliases verified');

  // 2. Scenario 1: User has saved home state -> Explore defaults to that state
  const resProfile = resolveExploreState({
    persistedManualState: null,
    profile: { id: 'u1', home_state: 'Kerala' },
    detectedLocationState: 'Maharashtra',
  });
  assert.strictEqual(resProfile.selectedState, 'Kerala');
  assert.strictEqual(resProfile.source, EXPLORE_STATE_SOURCES.PROFILE);
  assert.strictEqual(resProfile.needsManualSelection, false);
  console.log('✓ 2. Saved profile home_state priority verified');

  // 3. Scenario 2: No saved state, device location permission granted -> resolves current state
  const gpsFromGeocode = extractStateFromGeocodeAddress({ region: 'Goa', country: 'India' });
  assert.strictEqual(gpsFromGeocode, 'Goa');
  const resGps = resolveExploreState({
    persistedManualState: null,
    profile: { id: 'u1', home_state: null },
    detectedLocationState: gpsFromGeocode,
    permissionStatus: 'granted',
  });
  assert.strictEqual(resGps.selectedState, 'Goa');
  assert.strictEqual(resGps.source, EXPLORE_STATE_SOURCES.GPS);
  assert.strictEqual(resGps.needsManualSelection, false);
  console.log('✓ 3. GPS state resolution fallback verified');

  // 4. Scenario 3: Location permission denied -> honest UNSET prompt (never fabricates Bengaluru)
  const resDenied = resolveExploreState({
    persistedManualState: null,
    profile: { id: 'u1', home_state: null },
    detectedLocationState: null,
    permissionStatus: 'denied',
  });
  assert.strictEqual(resDenied.selectedState, null);
  assert.strictEqual(resDenied.source, EXPLORE_STATE_SOURCES.UNSET);
  assert.strictEqual(resDenied.needsManualSelection, true);
  assert.strictEqual(resDenied.permissionStatus, 'denied');
  console.log('✓ 4. Permission denied honest prompt (no fabricated location) verified');

  // 5. Scenario 4 & 5: Manual state selection persists across app restart & overrides defaults
  await clearPersistedExploreState();
  await savePersistedExploreState('Rajasthan');
  const restored = await getPersistedExploreState();
  assert.strictEqual(restored, 'Rajasthan');
  const resManual = resolveExploreState({
    persistedManualState: restored,
    profile: { id: 'u1', home_state: 'Kerala' },
    detectedLocationState: 'Goa',
  });
  assert.strictEqual(resManual.selectedState, 'Rajasthan');
  assert.strictEqual(resManual.source, EXPLORE_STATE_SOURCES.MANUAL);
  await clearPersistedExploreState();
  console.log('✓ 5. Manual state persistence across restart verified');

  // 6. Scenario 6: No approved businesses exist -> honest empty states & strict approval filter
  const cafesRes = await getApprovedExploreListings({ state: 'Rajasthan', category: EXPLORE_CATEGORIES.CAFE });
  const restRes = await getApprovedExploreListings({ state: 'Rajasthan', category: EXPLORE_CATEGORIES.RESTAURANT });
  assert.deepStrictEqual(cafesRes.items, []);
  assert.deepStrictEqual(restRes.items, []);

  const filtered = filterApprovedListingsForState(
    [
      { business_name: 'Unapproved Cafe', category: 'cafe', state: 'Rajasthan', approval_status: EXPLORE_APPROVAL_STATUS.PENDING_REVIEW, is_published: true },
      { business_name: 'Unpublished Cafe', category: 'cafe', state: 'Rajasthan', approval_status: EXPLORE_APPROVAL_STATUS.APPROVED, is_published: false },
      { business_name: 'Other State Cafe', category: 'cafe', state: 'Goa', approval_status: EXPLORE_APPROVAL_STATUS.APPROVED, is_published: true },
      { business_name: 'Approved Jaipur Cafe', category: 'cafe', state: 'Rajasthan', approval_status: EXPLORE_APPROVAL_STATUS.APPROVED, is_published: true },
    ],
    'Rajasthan',
    EXPLORE_CATEGORIES.CAFE
  );
  assert.strictEqual(filtered.length, 1);
  assert.strictEqual(filtered[0].business_name, 'Approved Jaipur Cafe');

  assert(!exploreCode.includes('placesData'), 'explore.jsx must not import placesData.js');
  assert(exploreCode.includes('Discover handpicked cafes coming soon.'), 'explore.jsx must show Featured Cafes empty copy');
  assert(exploreCode.includes('Local dining spots will appear here soon.'), 'explore.jsx must show Featured Restaurants empty copy');
  assert(exploreCode.includes('See All') && exploreCode.includes("pathname: '/explore/[category]'"), 'explore.jsx must navigate See All to /explore/[category]');
  assert(exploreCode.includes("['All', 'States', 'Union Territories']"), 'explore.jsx must include All, States, Union Territories filters');
  assert(!exploreCode.includes('NotificationCenterModal') && !exploreCode.includes('notifications-outline'), 'explore.jsx must not render a notification bell button');
  assert(fs.existsSync(path.join(root, 'frontend/app/explore/[category].jsx')), 'explore/[category].jsx must exist');
  assert(fs.existsSync(path.join(root, 'frontend/lib/exploreImages.js')), 'exploreImages.js must exist');
  console.log('✓ 6. Empty states, See All route, filters, notifications, and photo assets verified');

  // 7. Scenario 7 & 8: Bottom navigation displays Explore instead of Map & preserves other routes
  assert(tabsLayoutCode.includes("name: 'explore'") && tabsLayoutCode.includes("label: 'Explore'"), '_layout.jsx must configure Explore tab');
  assert(!tabsLayoutCode.includes("label: 'Map'"), '_layout.jsx must not display Map in bottom tabs');
  assert(!tabsLayoutCode.includes("title: 'Map'"), '_layout.jsx must not title any tab as Map');
  assert(tabsLayoutCode.includes("name: 'index'") && tabsLayoutCode.includes("label: 'Home'"), 'Home tab preserved');
  assert(tabsLayoutCode.includes("name: 'matches'") && tabsLayoutCode.includes("label: 'Chat'"), 'Chat tab preserved');
  assert(tabsLayoutCode.includes("name: 'profile'") && tabsLayoutCode.includes("label: 'You'"), 'You tab preserved');
  assert(tabsLayoutCode.includes('CreateHangoutModal'), 'Central Create (+) preserved');
  assert(tabsLayoutCode.includes('<Tabs.Screen name="trips"'), 'Trips route preserved');
  assert(tabsLayoutCode.includes('<Tabs.Screen name="discovery" options={{ href: null'), 'Legacy discovery map route preserved as hidden');
  console.log('✓ 7. Bottom navigation & route preservation verified');

  console.log('--- All Explore Tab & State Selection Tests Passed! ---');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
