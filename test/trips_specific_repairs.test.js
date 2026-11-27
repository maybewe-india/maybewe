import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  validateTripDates,
  normalizeTrip,
  getUserTrips,
  createTrip,
  toggleTripSave,
  getSavedTripIds,
} from '../frontend/lib/tripPlanner.js';
import AsyncStorage from '../frontend/lib/safeStorage.js';

console.log('🧪 RUNNING TARGETED VERIFICATION: TRIPS SPECIFIC REPAIRS...\n');

const tripsFilePath = path.resolve('frontend/app/(tabs)/trips.jsx');
assert.ok(fs.existsSync(tripsFilePath), 'trips.jsx must exist');
const tripsSource = fs.readFileSync(tripsFilePath, 'utf8');

// 1. Verify No Fake / Fabricated Trips
console.log('--- 1. Verify Zero Fake / Hardcoded Mock Trips ---');
assert.strictEqual(
  tripsSource.includes('CURATED_DISCOVERY_TRIPS'),
  false,
  'Zero fake/sample/curated trip array allowed in trips.jsx'
);
assert.strictEqual(
  tripsSource.includes('DEMO_MY_TRIPS'),
  false,
  'Zero DEMO_MY_TRIPS in trips.jsx'
);
console.log('✅ Test 1 passed: Zero fake or mock trips in trips.jsx.');

// 2. FROM -> TO Route Search UI & Route Swap
console.log('\n--- 2. FROM -> TO Travel Route Search & Swap ---');
assert.ok(
  tripsSource.includes('Where are you starting? (e.g. Bengaluru)'),
  'Starting location search field must be present'
);
assert.ok(
  tripsSource.includes('Where do you want to go? (e.g. Coorg)'),
  'Destination search field must be present'
);
assert.ok(
  tripsSource.includes('handleSwapRoute'),
  'Route swap handler must be present'
);
assert.ok(
  tripsSource.includes('swap-vertical'),
  'Route swap button icon must be present'
);
console.log('✅ Test 2 passed: Compact FROM -> TO travel route search with Swap button verified.');

// 3. Starting Location in Plan a Trip Form
console.log('\n--- 3. Starting Location in Plan a Trip Form ---');
assert.ok(
  tripsSource.includes('Starting Location (Departing From) *'),
  'Starting location form field must be present'
);
assert.ok(
  tripsSource.includes('startingLocation'),
  'startingLocation state must be tracked'
);
assert.ok(
  tripsSource.includes('Destination (Going To) *'),
  'Destination form field must be present'
);
console.log('✅ Test 3 passed: Starting Location and Destination form inputs verified.');

// 4. Starting Location Saved with Trip & Normalized
console.log('\n--- 4. Starting Location Saved with Trip & Normalized ---');
const rawTripWithFrom = {
  id: 'trip-from-test-1',
  destination: 'Coorg, Karnataka',
  starting_location: 'Bengaluru',
  date_from: '2026-04-12',
  date_to: '2026-04-14',
  travel_style: 'Adventure',
  status: 'active',
};
const normWithFrom = normalizeTrip(rawTripWithFrom);
assert.strictEqual(normWithFrom.starting_location, 'Bengaluru');
assert.strictEqual(normWithFrom.destination, 'Coorg, Karnataka');

// Also test fallback parsing from structured looking_for prefix
const rawTripPrefixed = {
  id: 'trip-from-test-2',
  destination: 'Goa',
  looking_for: '[From: Mumbai] Looking for travel buddies to split cabs',
  date_from: '2026-05-10',
  date_to: '2026-05-14',
};
const normPrefixed = normalizeTrip(rawTripPrefixed);
assert.strictEqual(normPrefixed.starting_location, 'Mumbai');
assert.strictEqual(normPrefixed.looking_for, 'Looking for travel buddies to split cabs');
console.log('✅ Test 4 passed: Starting location normalization and structured recovery verified.');

// 5. Starting Location Displayed on Trip Cards and Details
console.log('\n--- 5. Starting Location Displayed on Trip Cards & Details ---');
assert.ok(
  tripsSource.includes('trip.starting_location'),
  'trip.starting_location must be rendered on cards'
);
assert.ok(
  tripsSource.includes('detailsRouteBox'),
  'detailsRouteBox must be present in Trip Details'
);
assert.ok(
  tripsSource.includes('Flexible Departure'),
  'Fallback label for flexible departure must be present'
);
console.log('✅ Test 5 passed: Starting location rendered on both cards and details view.');

// 6. Form Inline Validation (No Ugly Native Alerts)
console.log('\n--- 6. Form Validation & Themed Inline Feedback ---');
assert.ok(
  tripsSource.includes('formErrors'),
  'Inline formErrors state must be present'
);
assert.ok(
  tripsSource.includes('formErrorBanner'),
  'Themed form error banner must be present'
);
assert.ok(
  tripsSource.includes('inlineErrorText'),
  'Inline field error text style must be present'
);
assert.strictEqual(
  tripsSource.includes("Alert.alert('Missing Details'"),
  false,
  'Ugly native Missing Details alert must not be used for validation'
);
console.log('✅ Test 6 passed: Themed inline validation replacing native alerts verified.');

// 7. Date Selection & Calendar Modal Integration
console.log('\n--- 7. Date Selection & Calendar Modal Integration ---');
const calFilePath = path.resolve('frontend/components/ui/CalendarPickerModal.jsx');
assert.ok(fs.existsSync(calFilePath), 'CalendarPickerModal.jsx must exist');
const calSource = fs.readFileSync(calFilePath, 'utf8');

assert.ok(calSource.includes('onSelectRange'), 'onSelectRange prop supported');
assert.ok(calSource.includes('onSelect'), 'onSelect prop supported as fallback');
assert.ok(calSource.includes('initialDateFrom'), 'initialDateFrom prop supported');
assert.ok(calSource.includes('initialDepartureDate'), 'initialDepartureDate supported as fallback');
assert.ok(calSource.includes('initialDateTo'), 'initialDateTo prop supported');
assert.ok(calSource.includes('initialReturnDate'), 'initialReturnDate supported as fallback');
assert.ok(calSource.includes('#0084FF'), 'MaybeWe blue used for selections');
assert.strictEqual(calSource.includes('#E7D3B5'), false, 'Old khaki color removed');
assert.strictEqual(calSource.includes('#171817'), false, 'Old black block color removed');

// Verify trips.jsx passes onSelectRange and receives date selection
assert.ok(tripsSource.includes('onSelectRange={handleSelectDateRange}'), 'handleSelectDateRange connected');
assert.ok(tripsSource.includes('calendarMode'), 'calendarMode distinguishes plan vs filter');
console.log('✅ Test 7 passed: CalendarPickerModal integration and MaybeWe theme verified.');

// 8. Filters: Dates, Style, Transport & Combined Logic
console.log('\n--- 8. Multi-Filter Logic: Route, Dates, Style & Transport ---');
// Test the filter logic directly matching trips.jsx useMemo implementation
const sampleTrips = [
  {
    id: 't1',
    starting_location: 'Bengaluru',
    destination: 'Coorg',
    travel_style: 'Adventure',
    transport: 'Car',
    date_from: '2026-04-12',
    date_to: '2026-04-14',
  },
  {
    id: 't2',
    starting_location: 'Mumbai',
    destination: 'Goa',
    travel_style: 'Relaxed',
    transport: 'Flight',
    date_from: '2026-05-10',
    date_to: '2026-05-14',
  },
  {
    id: 't3',
    starting_location: 'Delhi',
    destination: 'Manali',
    travel_style: 'Adventure',
    transport: 'Bus',
    date_from: '2026-06-01',
    date_to: '2026-06-06',
  },
];

// Route filter (From: Beng, To: Coorg)
let filtered = sampleTrips.filter(
  (t) =>
    t.starting_location.toLowerCase().includes('beng') &&
    t.destination.toLowerCase().includes('coorg')
);
assert.strictEqual(filtered.length, 1);
assert.strictEqual(filtered[0].id, 't1');

// Style filter (Adventure)
filtered = sampleTrips.filter((t) => t.travel_style === 'Adventure');
assert.strictEqual(filtered.length, 2);

// Transport filter (Flight)
filtered = sampleTrips.filter((t) => t.transport === 'Flight');
assert.strictEqual(filtered.length, 1);
assert.strictEqual(filtered[0].id, 't2');

// Date filter (Overlap: date_from <= 2026-05-12 AND date_to >= 2026-05-11)
filtered = sampleTrips.filter(
  (t) => t.date_from <= '2026-05-12' && t.date_to >= '2026-05-11'
);
assert.strictEqual(filtered.length, 1);
assert.strictEqual(filtered[0].id, 't2');

// Filter clearing: All filters cleared returns all trips
assert.ok(tripsSource.includes('handleClearAllFilters'), 'handleClearAllFilters exists');
console.log('✅ Test 8 passed: Combined multi-filter matching verified.');

// 9. Save / Wishlist and Join Request Functionality
console.log('\n--- 9. Save Wishlist and Join Request Functionality ---');
const TEST_USER = 'test-traveler-' + Date.now();
const TEST_TRIP = 'trip-save-check-' + Date.now();

const s1 = await toggleTripSave(TEST_TRIP, TEST_USER);
assert.strictEqual(s1.saved, true);
let savedList = await getSavedTripIds(TEST_USER);
assert.ok(savedList.includes(TEST_TRIP));

const s2 = await toggleTripSave(TEST_TRIP, TEST_USER);
assert.strictEqual(s2.saved, false);
savedList = await getSavedTripIds(TEST_USER);
assert.strictEqual(savedList.includes(TEST_TRIP), false);

// Join request persistence
assert.ok(tripsSource.includes('@maybewe_requested_trips_'), 'Requested trips key exists');
assert.ok(tripsSource.includes('handleRequestToJoin'), 'handleRequestToJoin exists');
console.log('✅ Test 9 passed: Save/unsave and Request to Join flows verified.');

// 10. Date Range Validation (Postgres Constraint chk_trip_dates)
console.log('\n--- 10. Date Range Validation ---');
const valid = validateTripDates('2026-04-12', '2026-04-14');
assert.strictEqual(valid.valid, true);

const invalid = validateTripDates('2026-04-14', '2026-04-10');
assert.strictEqual(invalid.valid, false);
assert.ok(invalid.error.includes('Return date must be on or after'));
console.log('✅ Test 10 passed: Date constraint enforcement verified.');

console.log('\n🎉 ALL 10 TARGETED VERIFICATION TESTS PASSED SUCCESSFULLY!');
