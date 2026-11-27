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

console.log('🧪 RUNNING TARGETED VERIFICATION: TRIPS UI REFINEMENT (SCREENS 1, 2, 3)...');

// Test 1: Verify trips.jsx exists and has valid syntax
console.log('\n--- 1. Verify trips.jsx code structure and design tokens ---');
const tripsFilePath = path.resolve('frontend/app/(tabs)/trips.jsx');
assert.ok(fs.existsSync(tripsFilePath), 'trips.jsx must exist');
const tripsSource = fs.readFileSync(tripsFilePath, 'utf8');

// Ensure zero hardcoded mock/curated trips
assert.strictEqual(
  tripsSource.includes('CURATED_DISCOVERY_TRIPS'),
  false,
  'Zero fake/sample/curated trip array allowed in trips.jsx'
);

// Ensure key Screen 1 elements are present (Join a Trip)
assert.ok(tripsSource.includes('Join a Trip'), 'Screen 1 title "Join a Trip" must be present');
assert.ok(tripsSource.includes('Where are you starting?'), 'Screen 1 FROM search field must be present');
assert.ok(tripsSource.includes('Where do you want to go?'), 'Screen 1 TO search field must be present');
assert.ok(tripsSource.includes('All'), 'Screen 1 filter chip "All" must be present');
assert.ok(tripsSource.includes('Dates'), 'Screen 1 filter chip "Dates" must be present');
assert.ok(tripsSource.includes('Style'), 'Screen 1 filter chip "Style" must be present');
assert.ok(tripsSource.includes('Transport'), 'Screen 1 filter chip "Transport" must be present');
assert.ok(tripsSource.includes('MaybeWeBrandLogo'), 'Brand logo header must be present');
assert.ok(tripsSource.includes('No Trips Planned Yet'), 'Clean empty state must be present when no trips exist');

// Ensure key Screen 2 elements are present (Plan a Trip form)
assert.ok(tripsSource.includes('Plan a Trip'), 'Screen 2 title "Plan a Trip" must be present');
assert.ok(tripsSource.includes('Trip Name'), 'Screen 2 Trip Name field must be present');
assert.ok(tripsSource.includes('Destination'), 'Screen 2 Destination field must be present');
assert.ok(tripsSource.includes('Start Date'), 'Screen 2 Start Date column must be present');
assert.ok(tripsSource.includes('End Date'), 'Screen 2 End Date column must be present');
assert.ok(tripsSource.includes('Travel Style'), 'Screen 2 Travel Style column must be present');
assert.ok(tripsSource.includes('Budget (per person)'), 'Screen 2 Budget column must be present');
assert.ok(tripsSource.includes('Group Size'), 'Screen 2 Group Size column must be present');
assert.ok(tripsSource.includes('Accommodation'), 'Screen 2 Accommodation field must be present');
assert.ok(tripsSource.includes('About the Trip'), 'Screen 2 About the Trip field must be present');
assert.ok(tripsSource.includes('Join Approval'), 'Screen 2 Join Approval switch row must be present');
assert.ok(tripsSource.includes('Create Trip'), 'Screen 2 Create Trip action button must be present');

// Ensure key Screen 3 elements are present (Trip Details)
assert.ok(tripsSource.includes('Hosted by'), 'Screen 3 Host row must be present');
assert.ok(tripsSource.includes('About this Trip'), 'Screen 3 About this Trip section must be present');
assert.ok(tripsSource.includes('Itinerary ('), 'Screen 3 Expandable Itinerary surface must be present');
assert.ok(tripsSource.includes('Request to Join'), 'Screen 3 Request to Join action button must be present');
assert.ok(tripsSource.includes('Edit Trip'), 'Screen 3 Edit Trip owner action must be present');
console.log('✅ Test 1 passed: All 3 screens and design components are present in trips.jsx.');

// Test 2: Date Validation in tripPlanner
console.log('\n--- 2. Date validation rules ---');
const validDates = validateTripDates('2026-04-12', '2026-04-14');
assert.strictEqual(validDates.valid, true, 'Valid date range must pass');

const invalidDates = validateTripDates('2026-04-14', '2026-04-10');
assert.strictEqual(invalidDates.valid, false, 'End date before start date must fail');
assert.ok(invalidDates.error.includes('Return date must be on or after'), 'Clear error message returned');

const emptyDates = validateTripDates('', '');
assert.strictEqual(emptyDates.valid, false, 'Empty dates must fail');
console.log('✅ Test 2 passed: Date validation prevents invalid ranges.');

// Test 3: Normalization of trip data
console.log('\n--- 3. Trip data normalization ---');
const rawTrip = {
  id: 'test-trip-001',
  destination: 'Coorg, Karnataka',
  start_date: '2026-04-12',
  end_date: '2026-04-14',
  travel_style: 'Adventure',
  status: 'active',
};
const normalized = normalizeTrip(rawTrip);
assert.strictEqual(normalized.destination, 'Coorg, Karnataka');
assert.strictEqual(normalized.date_from, '2026-04-12');
assert.strictEqual(normalized.date_to, '2026-04-14');
assert.strictEqual(normalized.start_date, '2026-04-12');
assert.strictEqual(normalized.end_date, '2026-04-14');
assert.ok(normalized.cover_url, 'Cover URL must be automatically resolved');
console.log('✅ Test 3 passed: Trip normalization guarantees unified field access.');

// Test 4: Save & Bookmark Toggling
console.log('\n--- 4. Toggle Save Trip (Heart) ---');
const TEST_USER_ID = 'test-traveler-uuid-' + Date.now();
const TEST_TRIP_ID = 'trip-save-test-id';

// Initial save
const saveRes1 = await toggleTripSave(TEST_TRIP_ID, TEST_USER_ID);
assert.strictEqual(saveRes1.saved, true, 'First toggle must save trip');
let savedIds = await getSavedTripIds(TEST_USER_ID);
assert.ok(savedIds.includes(TEST_TRIP_ID), 'Trip ID must be in saved list');

// Second toggle (unsave)
const saveRes2 = await toggleTripSave(TEST_TRIP_ID, TEST_USER_ID);
assert.strictEqual(saveRes2.saved, false, 'Second toggle must unsave trip');
savedIds = await getSavedTripIds(TEST_USER_ID);
assert.strictEqual(savedIds.includes(TEST_TRIP_ID), false, 'Trip ID must no longer be in saved list');
console.log('✅ Test 4 passed: Save/heart toggling functions seamlessly.');

// Test 5: Verify no TypeScript in trips.jsx
console.log('\n--- 5. Verify pure JavaScript / no TypeScript ---');
assert.strictEqual(tripsSource.includes(': React.FC'), false, 'No TS React.FC');
assert.strictEqual(tripsSource.includes(': string'), false, 'No TS string annotations');
assert.strictEqual(tripsSource.includes('interface '), false, 'No TS interfaces');
console.log('✅ Test 5 passed: trips.jsx is 100% pure React Native JavaScript.');

console.log('\n🎉 ALL TRIPS UI REFINEMENT VERIFICATIONS PASSED SUCCESSFULLY!');
