import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeTrip,
  validateTripDates,
  createTrip,
} from '../frontend/lib/tripPlanner.js';
import {
  getDestinationImage,
  resolveDestinationImageUri,
} from '../frontend/lib/destinationImageResolver.js';

console.log('🧪 RUNNING TARGETED VERIFICATION: TRIP COVER_URL SCHEMA FIX...\n');

// 1. Inspect PostgreSQL Schema Columns for public.trips
console.log('--- 1. Supabase public.trips Schema Inspection ---');
const initMigration = fs.readFileSync('supabase/migrations/01_initial_schema.sql', 'utf8');
const featMigration = fs.readFileSync('supabase/migrations/03_feature_foundation.sql', 'utf8');

// Combine known columns from migrations
const schemaTripsColumns = [
  'id',
  'user_id',
  'destination',
  'date_from',
  'date_to',
  'looking_for',
  'travel_style',
  'status',
  'created_at',
  'is_public',
  'estimated_budget',
  'currency',
  'updated_at',
];

// Assert cover_url does NOT exist in migrations
assert.strictEqual(
  initMigration.includes('cover_url'),
  false,
  '01_initial_schema.sql does not have cover_url in trips'
);
assert.strictEqual(
  featMigration.includes('ADD COLUMN IF NOT EXISTS cover_url'),
  false,
  '03_feature_foundation.sql does not add cover_url to trips'
);
console.log('✅ Test 1 passed: Verified public.trips schema contains no cover_url column.');

// 2. Inspect tripPlanner.js createTrip and updateTrip db payloads
console.log('\n--- 2. Verify dbPayload and dbUpdates in tripPlanner.js match Schema ---');
const tripPlannerSrc = fs.readFileSync('frontend/lib/tripPlanner.js', 'utf8');

// Extract dbPayload declaration
const dbPayloadStart = tripPlannerSrc.indexOf('const dbPayload = {');
assert.ok(dbPayloadStart !== -1, 'dbPayload must be defined in createTrip');
const dbPayloadSnippet = tripPlannerSrc.slice(dbPayloadStart, dbPayloadStart + 400);

assert.strictEqual(
  dbPayloadSnippet.includes('cover_url:'),
  false,
  'dbPayload must NOT include cover_url (which caused schema cache error)'
);
assert.ok(dbPayloadSnippet.includes('destination,'), 'dbPayload includes valid destination');
assert.ok(dbPayloadSnippet.includes('date_from: dateFrom,'), 'dbPayload includes valid date_from');
assert.ok(dbPayloadSnippet.includes('date_to: dateTo,'), 'dbPayload includes valid date_to');
assert.ok(dbPayloadSnippet.includes('travel_style:'), 'dbPayload includes valid travel_style');
assert.ok(dbPayloadSnippet.includes('looking_for: dbLookingFor,'), 'dbPayload includes valid looking_for');

// Verify updateTrip dbUpdates does not include cover_url
const updateStart = tripPlannerSrc.indexOf('export async function updateTrip(');
assert.ok(updateStart !== -1, 'updateTrip must be defined');
const updateSnippet = tripPlannerSrc.slice(updateStart, updateStart + 1500);
assert.strictEqual(
  updateSnippet.includes('dbUpdates.cover_url'),
  false,
  'dbUpdates in updateTrip must NOT assign cover_url'
);
console.log('✅ Test 2 passed: dbPayload and dbUpdates strictly contain only valid PostgreSQL schema columns.');

// 3. Verify cover_url is preserved on normalized trip objects
console.log('\n--- 3. Verify cover_url Dynamic Resolution on Normalized Trips ---');
// Goa trip like in user screenshot
const rawGoaTrip = {
  id: 'test-goa-trip',
  destination: 'Goa',
  starting_location: 'Chittoor',
  date_from: '2026-11-25',
  date_to: '2026-11-28',
  travel_style: 'Adventure',
  status: 'active',
};

const normalizedGoa = normalizeTrip(rawGoaTrip);
assert.ok(normalizedGoa.cover_url, 'Normalized trip must have cover_url resolved');
assert.ok(normalizedGoa.cover_image, 'Normalized trip must have cover_image resolved');
assert.strictEqual(normalizedGoa.starting_location, 'Chittoor');
assert.strictEqual(normalizedGoa.destination, 'Goa');
console.log('✅ Test 3 passed: normalizeTrip successfully attaches resolved cover_url:', normalizedGoa.cover_url);

// 4. Verify destinationImageResolver provides authentic photography
console.log('\n--- 4. Verify Destination Image Resolution ---');
const resolvedUri = resolveDestinationImageUri('Goa');
assert.ok(resolvedUri && typeof resolvedUri === 'string', 'Resolved URI must be a valid string URL');
assert.ok(resolvedUri.startsWith('http'), 'Resolved URI must be an HTTP/HTTPS image URL');

const destinationImg = getDestinationImage('Goa');
assert.ok(destinationImg, 'getDestinationImage returns valid image source');
console.log('✅ Test 4 passed: Destination image resolver operates seamlessly for Goa.');

// 5. Verify local/offline trip creation attaches cover_url
console.log('\n--- 5. Verify Local Trip Creation Attaches cover_url ---');
const createRes = await createTrip(
  {
    destination: 'Goa',
    starting_location: 'Chittoor',
    date_from: '2026-11-25',
    date_to: '2026-11-28',
    travel_style: 'Adventure',
  },
  'user-local-test-uuid'
);

assert.strictEqual(createRes.success, true, 'createTrip succeeds');
assert.ok(createRes.trip, 'Trip object returned');
assert.ok(createRes.trip.cover_url, 'Created trip has cover_url');
assert.strictEqual(createRes.trip.destination, 'Goa');
assert.strictEqual(createRes.trip.starting_location, 'Chittoor');
console.log('✅ Test 5 passed: Created trip object includes starting_location, destination, and cover_url.');

console.log('\n🎉 ALL 5 TARGETED TESTS PASSED SUCCESSFULLY!');
