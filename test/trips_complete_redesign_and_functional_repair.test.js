import assert from 'assert';
import fs from 'fs';
import path from 'path';
import {
  createTrip,
  normalizeTrip,
  validateTripDates,
  requestToJoinTrip,
  respondToTripJoinRequest,
  getTripMembers,
  getTripJoinRequests,
  getUserJoinedTrips,
  getUserPendingRequests,
  cancelTrip,
} from '../frontend/lib/tripPlanner.js';
import {
  getOrCreateTripChat,
  addUserToTripChat,
  getTripChatGroup,
  fetchConversations,
} from '../frontend/lib/groupChat.js';

console.log('🧪 RUNNING COMPREHENSIVE VERIFICATION: TRIPS COMPLETE REDESIGN & FUNCTIONAL REPAIR...\n');

// ============================================================================
// 1. Starting Location & Destination Separation & Normalization
// ============================================================================
console.log('--- 1. Starting Location & Destination Separation ---');
const testPayload = {
  title: 'Coorg Weekend Escape',
  starting_location: 'Bengaluru',
  destination: 'Coorg',
  date_from: '2026-04-12',
  date_to: '2026-04-14',
  travel_style: 'Adventure',
  transport: 'Car',
  budget: '₹5,000 – 7,000',
  group_size: '4 – 8',
  accommodation: 'Homestay / Stay',
  description: 'Exploring coffee plantations and abbey falls.',
};

const norm = normalizeTrip(testPayload);
assert.strictEqual(norm.starting_location, 'Bengaluru', 'Starting location preserved separately');
assert.strictEqual(norm.destination, 'Coorg', 'Destination preserved separately');
assert.strictEqual(norm.transport, 'Car', 'Transport preserved');
assert.strictEqual(norm.budget, '₹5,000 – 7,000', 'Budget preserved');
assert.strictEqual(norm.group_size, '4 – 8', 'Group size preserved');
console.log('✅ Test 1 passed: Starting location and destination strictly separated and normalized.');

// ============================================================================
// 2. Automatic Trip Group Chat Creation & Idempotency
// ============================================================================
console.log('\n--- 2. Automatic Trip Group Chat Creation ---');
const testHostId = 'user-test-host-' + Date.now();
const tripRes = await createTrip(testPayload, testHostId);
assert.strictEqual(tripRes.success, true, 'Trip created successfully');
assert.ok(tripRes.trip.id, 'Trip has valid ID');
assert.ok(tripRes.trip.chat_group_id, 'Trip has automatically linked chat_group_id');

const chatGroup = await getTripChatGroup(tripRes.trip.id);
assert.ok(chatGroup, 'Chat group exists for this trip');
assert.strictEqual(chatGroup.trip_id, tripRes.trip.id, 'Chat group linked via trip_id');
assert.ok(chatGroup.members.some((m) => m.user_id === testHostId && m.role === 'admin'), 'Host is group admin');

// Verify idempotency (no duplicate groups if retried)
const chatRes2 = await getOrCreateTripChat(tripRes.trip.id, testHostId, testPayload);
assert.strictEqual(chatRes2.id, chatGroup.id, 'Idempotent chat lookup avoids duplicate group creation');
console.log('✅ Test 2 passed: Automatic trip group chat creation and idempotency verified.');

// ============================================================================
// 3. Trip Group Visible in Chats Section
// ============================================================================
console.log('\n--- 3. Trip Group Chat Visible in Chats Section ---');
const hostConvos = await fetchConversations(testHostId);
const tripConvo = hostConvos.find((c) => c.trip_id === tripRes.trip.id);
assert.ok(tripConvo, 'Trip group chat is visible in user conversations list');
console.log('✅ Test 3 passed: Dedicated trip group chat is visible in Conversations list.');

// ============================================================================
// 4. Join Request Flow & Notification
// ============================================================================
console.log('\n--- 4. Join Request Flow ---');
const testTravelerId = 'user-test-traveler-' + Date.now();
const travelerUser = {
  id: testTravelerId,
  name: 'Kavya Rao',
  avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500',
  verification_status: 'verified',
};

const reqRes = await requestToJoinTrip(tripRes.trip, travelerUser, 'Would love to join this Coorg trip!');
assert.strictEqual(reqRes.success, true, 'Join request successfully submitted');

const pendingRequests = await getTripJoinRequests(tripRes.trip.id);
assert.ok(pendingRequests.some((r) => r.user_id === testTravelerId && r.status === 'pending'), 'Request stored as pending');

const userPendingTrips = await getUserPendingRequests(testTravelerId);
assert.ok(userPendingTrips.includes(tripRes.trip.id), 'Trip is tracked in user pending requests');
console.log('✅ Test 4 passed: Join request registered, stored, and tracked.');

// ============================================================================
// 5. Host Approval & Automatic Group Membership
// ============================================================================
console.log('\n--- 5. Host Approval & Group Membership ---');
const approveRes = await respondToTripJoinRequest(
  tripRes.trip,
  testTravelerId,
  'accept',
  { id: testHostId, name: 'Arjun Mehta' }
);
assert.strictEqual(approveRes.success, true, 'Host accepted join request');
assert.strictEqual(approveRes.status, 'accepted');

// Verify traveler added to trip members
const tripMembers = await getTripMembers(tripRes.trip.id);
assert.ok(tripMembers.some((m) => m.user_id === testTravelerId), 'Traveler added to trip membership');

// Verify traveler added to user joined trips
const userJoined = await getUserJoinedTrips(testTravelerId);
assert.ok(userJoined.includes(tripRes.trip.id), 'Trip visible in traveler joined list');

// Verify traveler added to the trip group chat
const updatedChatGroup = await getTripChatGroup(tripRes.trip.id);
assert.ok(
  updatedChatGroup.members.some((m) => m.user_id === testTravelerId),
  'Accepted traveler automatically added to the trip group chat'
);
console.log('✅ Test 5 passed: Accepted traveler automatically added to trip group chat and membership.');

// ============================================================================
// 6. Trip Cancellation Flow (Lifecycle, Reason, Non-Destructive)
// ============================================================================
console.log('\n--- 6. Trip Cancellation Flow ---');
const cancelRes = await cancelTrip(
  tripRes.trip.id,
  testHostId,
  'Unforeseen landslide weather alert in Coorg ghats.',
  { name: 'Arjun Mehta', tripTitle: 'Coorg Weekend Escape' }
);
assert.strictEqual(cancelRes.success, true, 'Trip cancellation processed');
assert.strictEqual(cancelRes.status, 'cancelled');
assert.strictEqual(cancelRes.cancellation_reason, 'Unforeseen landslide weather alert in Coorg ghats.');

// Verify group chat remains intact and accessible
const groupAfterCancel = await getTripChatGroup(tripRes.trip.id);
assert.ok(groupAfterCancel, 'Group chat preserved after cancellation');
assert.ok(groupAfterCancel.members.some((m) => m.user_id === testTravelerId), 'Members preserved in group chat');
console.log('✅ Test 6 passed: Cancellation updates status and reason without destroying group chat or members.');

// ============================================================================
// 7. Form Validation in trips.jsx Source Code Inspection
// ============================================================================
console.log('\n--- 7. Form Validation & UI Rules in trips.jsx ---');
const tripsSource = fs.readFileSync(path.resolve('frontend/app/(tabs)/trips.jsx'), 'utf8');

// Ensure validation modal exists
assert.ok(tripsSource.includes('validationModalVisible'), 'Validation modal state exists');
assert.ok(tripsSource.includes('Please Complete Required Fields'), 'Validation modal title exists');
assert.ok(tripsSource.includes('validateForm'), 'validateForm function exists');

// Verify required fields validation
const requiredFieldChecks = [
  'Trip Name',
  'Starting Location (Departing From)',
  'Destination (Going To)',
  'Start Date',
  'Return Date',
  'Travel Style',
  'Transport',
  'Budget (per person)',
  'Group Size',
];
requiredFieldChecks.forEach((field) => {
  assert.ok(tripsSource.includes(field), `Validation checks for "${field}"`);
});

// Ensure cancellation confirmation modal has mandatory questions
assert.ok(tripsSource.includes('Cancel Trip?'), 'Cancellation modal title exists');
assert.ok(
  tripsSource.includes('Have you informed all group members about this trip cancellation?'),
  'Mandatory cancellation question exists'
);
assert.ok(
  tripsSource.includes('Please inform your group members first'),
  'Caution block for "No" choice exists'
);
assert.ok(
  tripsSource.includes('Confirm Trip Cancellation'),
  'Final confirmation button exists'
);

// Ensure Trip Planner Plus is integrated
assert.ok(tripsSource.includes('TripTimelineView'), 'TripTimelineView is imported and rendered');
assert.ok(tripsSource.includes('tripPlannerPlusVisible'), 'Trip Planner Plus modal toggle exists');

// Ensure My Trips section exists with sub-tabs
assert.ok(tripsSource.includes('My Trips ('), 'My Trips segment exists');
assert.ok(tripsSource.includes('myTripsSubTab'), 'My Trips sub-tabs state exists');

console.log('✅ Test 7 passed: All UI requirements, cancellation modal, and validation rules present in trips.jsx.');

console.log('\n🎉 ALL VERIFICATION TESTS PASSED SUCCESSFULLY!');
