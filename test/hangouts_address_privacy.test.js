// ============================================================================
// MAYBEWE COMMUNITY HANGOUTS — STRUCTURED ADDRESS & PRIVACY TESTS
// Uses isolated local fixtures and zero real Supabase user accounts.
// ============================================================================

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runTests() {
  console.log('🧪 Running Community Hangouts Address & Privacy Tests...\n');

  const {
    validatePinCode,
    validateStructuredAddress,
    buildGeneralArea,
    formatFullMeetingAddress,
    createHangout,
    fetchDiscoverHangouts,
    joinHangout,
    respondToHangoutJoinRequest,
  } = await import('../frontend/lib/hangouts.js');

  const { calculateDistanceKm } = await import('../frontend/lib/locationPickerService.js');

  // 1. UI & Code Structure Checks
  console.log('--- 1. Verifying Host Form & Discovery UI Rules ---');
  const modalCode = fs.readFileSync(
    path.join(__dirname, '../frontend/components/CreateHangoutModal.jsx'),
    'utf8'
  );
  const hangoutsScreenCode = fs.readFileSync(
    path.join(__dirname, '../frontend/app/hangouts.jsx'),
    'utf8'
  );
  const migrationCode = fs.readFileSync(
    path.join(__dirname, '../supabase/migrations/33_hangout_structured_address_privacy.sql'),
    'utf8'
  );

  // Heading & Swiggy-inspired fields
  assert.ok(modalCode.includes('Where should everyone meet?'), 'Host form must display heading "Where should everyone meet?"');
  assert.ok(modalCode.includes('Flat / House No. / Building Name'), 'Must include Building Name field');
  assert.ok(modalCode.includes('Street / Road / Area'), 'Must include Street/Road/Area field');
  assert.ok(modalCode.includes('Nearby Landmark'), 'Must include Landmark field');
  assert.ok(modalCode.includes('PIN Code'), 'Must include PIN Code field');
  assert.ok(modalCode.includes('Meeting Instructions'), 'Must include Meeting Instructions field');

  // Must NOT auto-populate meeting address from GPS or ask for phone number
  assert.ok(!modalCode.includes('getCurrentDeviceLocation'), 'Host form must NOT auto-populate address from live GPS');
  assert.ok(!modalCode.includes('Use My GPS'), 'Host form must NOT have Use My GPS button for meeting address');
  assert.ok(!modalCode.toLowerCase().includes('phone number'), 'Host form must NOT request host phone number');

  // 3 sections in Host form
  assert.ok(modalCode.includes('A. HANGOUT DETAILS'), 'Must have Section A: Hangout Details');
  assert.ok(modalCode.includes('B. MEETING DETAILS'), 'Must have Section B: Meeting Details');
  assert.ok(modalCode.includes('C. PARTICIPANTS'), 'Must have Section C: Participants');
  assert.ok(modalCode.includes('Publish Hangout'), 'Must have fixed Publish Hangout button');

  // Discovery screen simplifications
  assert.ok(!hangoutsScreenCode.includes('floatingHostFab'), 'Discovery screen must NOT have floating Host Hangout FAB');
  assert.ok(hangoutsScreenCode.includes('Host a Hangout'), 'Discovery screen must have single "Host a Hangout" action');
  assert.ok(hangoutsScreenCode.includes('All Hangouts'), 'Must retain All Hangouts filter');
  assert.ok(hangoutsScreenCode.includes('Nearby'), 'Must retain Nearby filter');
  assert.ok(hangoutsScreenCode.includes('Upcoming'), 'Must retain Upcoming filter');
  assert.ok(hangoutsScreenCode.includes('My Hangouts'), 'Must retain My Hangouts filter');

  // Migration 33 RLS checks
  assert.ok(migrationCode.includes('CREATE TABLE IF NOT EXISTS public.hangout_private_addresses'), 'Migration 33 must create hangout_private_addresses');
  assert.ok(migrationCode.includes('ALTER TABLE public.hangout_private_addresses ENABLE ROW LEVEL SECURITY'), 'RLS must be enabled on hangout_private_addresses');
  assert.ok(migrationCode.includes('is_approved_hangout_group_member'), 'RLS must restrict exact addresses to approved members & host');
  console.log('✅ UI architecture and SQL RLS policies verified.');

  // 2. PIN Code & Required Field Validation
  console.log('--- 2. Testing Required Fields & PIN Code Validation ---');
  assert.strictEqual(validatePinCode('560038', 'IN').valid, true, 'Valid Indian PIN code must pass');
  assert.strictEqual(validatePinCode('060038', 'IN').valid, false, 'PIN starting with 0 must fail');
  assert.strictEqual(validatePinCode('5600', 'IN').valid, false, 'Short PIN must fail');
  assert.strictEqual(validatePinCode('', 'IN').valid, false, 'Empty PIN must fail');

  const emptyAddrCheck = validateStructuredAddress({});
  assert.strictEqual(emptyAddrCheck.valid, false, 'Empty address must fail validation');
  assert.ok(emptyAddrCheck.errors.building_details, 'Must flag missing building_details');
  assert.ok(emptyAddrCheck.errors.street_area, 'Must flag missing street_area');
  assert.ok(emptyAddrCheck.errors.city, 'Must flag missing city');
  assert.ok(emptyAddrCheck.errors.state, 'Must flag missing state');
  assert.ok(emptyAddrCheck.errors.pin_code, 'Must flag missing pin_code');

  const validAddr = {
    address_type: 'Other',
    building_details: 'Flat 402, Sunshine Residency',
    street_area: '100 Feet Road, Indiranagar',
    landmark: 'Opposite Metro Station',
    city: 'Bengaluru',
    state: 'Karnataka',
    pin_code: '560038',
    meeting_instructions: 'Wait near main courtyard gate',
  };
  assert.strictEqual(validateStructuredAddress(validAddr).valid, true, 'Complete valid address must pass');
  assert.strictEqual(buildGeneralArea(validAddr), 'Indiranagar, Bengaluru', 'General area must extract locality + city without flat/PIN');
  assert.ok(formatFullMeetingAddress(validAddr).includes('Flat 402, Sunshine Residency'), 'Full address formatter must include building details');
  console.log('✅ Address & PIN validation passed.');

  // 3. Manual Entry Without Coordinates (No Fake Coordinates)
  console.log('--- 3. Testing Manual Entry Without Geocoding / Coordinates ---');
  const hostId = 'mock-host-user-1';
  const created = await createHangout({
    creatorId: hostId,
    creatorName: 'Host User',
    title: 'Indiranagar Board Games Evening',
    description: 'Friendly board game meetup.',
    destination: 'Bengaluru',
    structuredAddress: validAddr,
    latitude: null,
    longitude: null,
    targetDate: 'Tomorrow',
    targetTime: '18:00',
    maxTravelers: 4,
    joinPolicy: 'approval_required',
  }, hostId);

  assert.strictEqual(created.success, true, 'Manual hangout creation without coordinates must succeed');
  assert.strictEqual(created.latitude, null, 'Must NOT fabricate latitude');
  assert.strictEqual(created.longitude, null, 'Must NOT fabricate longitude');
  assert.strictEqual(created.general_area, 'Indiranagar, Bengaluru', 'General area must be Indiranagar, Bengaluru');
  console.log('✅ Manual entry without geocoding works and stores zero fake coordinates.');

  // 4. Address Privacy Enforcement (Public vs Pending vs Approved vs Host)
  console.log('--- 4. Testing Address Privacy Across Viewer Roles ---');
  const unrelatedUserId = 'mock-unrelated-user-2';
  const applicantUserId = 'mock-applicant-user-3';

  // Public / unrelated viewer must NOT see building_details, pin_code, or meeting_instructions
  const publicList = await fetchDiscoverHangouts({ currentUserId: unrelatedUserId });
  const publicView = publicList.find((h) => h.id === created.id);
  assert.ok(publicView, 'Hangout must be discoverable publicly');
  assert.strictEqual(publicView.can_view_exact_address, false, 'Unrelated user must NOT have exact address access');
  assert.strictEqual(publicView.private_address, null, 'private_address must be null for unrelated user');
  assert.strictEqual(publicView.place_address, 'Indiranagar, Bengaluru', 'Public place_address must show only general area');
  assert.ok(!JSON.stringify(publicView).includes('Flat 402'), 'Public response must NOT contain Flat 402');
  assert.ok(!JSON.stringify(publicView).includes('560038'), 'Public response must NOT contain PIN code');
  assert.ok(!JSON.stringify(publicView).includes('courtyard gate'), 'Public response must NOT contain meeting instructions');

  // Applicant requests to join (approval_required -> pending)
  const joinRes = await joinHangout(created.id, { id: applicantUserId, name: 'Applicant User' });
  assert.strictEqual(joinRes.pending, true, 'Approval-required hangout must place new user in pending state');

  // Pending user must STILL NOT see exact address
  const pendingList = await fetchDiscoverHangouts({ currentUserId: applicantUserId });
  const pendingView = pendingList.find((h) => h.id === created.id);
  assert.strictEqual(pendingView.is_pending, true, 'Applicant should see pending status');
  assert.strictEqual(pendingView.can_view_exact_address, false, 'Pending user must NOT see exact address');
  assert.strictEqual(pendingView.private_address, null, 'private_address must be null for pending user');

  // Host approves applicant
  await respondToHangoutJoinRequest(created.id, applicantUserId, 'approve', hostId);

  // Host can see exact address
  const hostList = await fetchDiscoverHangouts({ currentUserId: hostId });
  const hostView = hostList.find((h) => h.id === created.id);
  assert.strictEqual(hostView.can_view_exact_address, true, 'Host must see exact address');
  assert.strictEqual(hostView.private_address.building_details, 'Flat 402, Sunshine Residency');

  // Nearby GPS distance calculation still works separately when coordinates exist
  const distKm = calculateDistanceKm(12.9716, 77.5946, 12.9784, 77.6408);
  assert.ok(distKm >= 4 && distKm <= 7, `Nearby distance calculation must still work (~5 km), got ${distKm}`);
  console.log('✅ Address privacy and Nearby distance calculation verified.');

  console.log('\n🎉 ALL COMMUNITY HANGOUTS ADDRESS & PRIVACY TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
