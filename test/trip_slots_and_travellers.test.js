const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Starting Trip Details Available Slots & Traveller Community Tests ---');

const root = path.join(__dirname, '..');
const {
  parseTripMaxCapacity,
  buildTripTravellerRoster,
  computeTripAvailability,
} = require(path.join(root, 'frontend/lib/tripPlanner.js'));
const {
  followUser,
  unfollowUser,
  getFollowStatus,
} = require(path.join(root, 'frontend/lib/social.js'));

const tripDetailCode = fs.readFileSync(path.join(root, 'frontend/app/trips/[id].jsx'), 'utf8');
const tripsTabCode = fs.readFileSync(path.join(root, 'frontend/app/(tabs)/trips.jsx'), 'utf8');
const destDetailCode = fs.readFileSync(path.join(root, 'frontend/app/destinations/[id].jsx'), 'utf8');

async function run() {
  const baseTrip = {
    id: 'trip-1',
    user_id: 'host-1',
    destination: 'Manali',
    group_size: '4 – 8',
    host: { id: 'host-1', name: 'Asha Rao', verification_status: 'verified' },
  };

  // 1. Host alone: 1 joined
  const hostAlone = computeTripAvailability(baseTrip, []);
  assert.strictEqual(hostAlone.joinedCount, 1);
  assert.strictEqual(hostAlone.maxCapacity, 8);
  assert.strictEqual(hostAlone.remainingSpots, 7);
  assert.strictEqual(hostAlone.capacityLabel, '1 / 8 joined');
  assert.strictEqual(hostAlone.availabilityLabel, '7 spots remaining');
  console.log('✓ 1. Host alone = 1 joined verified');

  // 2 & 3. Host + 4 accepted members = 5 joined; capacity 8 -> 3 spots remaining
  const fourAccepted = [
    { user_id: 'm1', name: 'Rohan', status: 'accepted' },
    { user_id: 'm2', name: 'Meera', status: 'accepted' },
    { user_id: 'm3', name: 'Kabir', status: 'accepted' },
    { user_id: 'm4', name: 'Diya', status: 'accepted' },
  ];
  const fiveJoined = computeTripAvailability(baseTrip, fourAccepted);
  assert.strictEqual(fiveJoined.joinedCount, 5);
  assert.strictEqual(fiveJoined.remainingSpots, 3);
  assert.strictEqual(fiveJoined.capacityLabel, '5 / 8 joined');
  assert.strictEqual(fiveJoined.availabilityLabel, '3 spots remaining');
  assert.strictEqual(fiveJoined.isFull, false);
  console.log('✓ 2 & 3. Host + 4 accepted = 5 / 8 joined, 3 spots remaining verified');

  // 4 & 5. Pending and declined requests do not change count
  const withPendingAndDeclined = computeTripAvailability(baseTrip, [
    ...fourAccepted,
    { user_id: 'p1', name: 'Pending 1', status: 'pending' },
    { user_id: 'p2', name: 'Pending 2', status: 'pending' },
    { user_id: 'd1', name: 'Declined 1', status: 'declined' },
  ]);
  assert.strictEqual(withPendingAndDeclined.joinedCount, 5);
  assert.strictEqual(withPendingAndDeclined.remainingSpots, 3);
  console.log('✓ 4 & 5. Pending & declined requests excluded from count');

  // 6. Accepting a request increases joined count and decreases remaining slots
  const afterAccept = computeTripAvailability(baseTrip, [
    ...fourAccepted,
    { user_id: 'p1', name: 'Pending 1', status: 'accepted' },
  ]);
  assert.strictEqual(afterAccept.joinedCount, 6);
  assert.strictEqual(afterAccept.remainingSpots, 2);
  console.log('✓ 6. Accepting a request increments joined and decrements remaining');

  // 7. Full trip (8/8) disables Request to Join for new users while preserving host/member chat
  const sevenAccepted = [
    ...fourAccepted,
    { user_id: 'm5', name: 'Vikram', status: 'accepted' },
    { user_id: 'm6', name: 'Ananya', status: 'accepted' },
    { user_id: 'm7', name: 'Nikhil', status: 'accepted' },
  ];
  const fullTrip = computeTripAvailability(baseTrip, sevenAccepted);
  assert.strictEqual(fullTrip.joinedCount, 8);
  assert.strictEqual(fullTrip.remainingSpots, 0);
  assert.strictEqual(fullTrip.isFull, true);
  assert.strictEqual(fullTrip.availabilityLabel, 'Trip Full');
  assert(tripDetailCode.includes('availability.isFull'), 'trips/[id].jsx must guard full trips');
  assert(tripDetailCode.includes('Open Trip Group Chat') && tripDetailCode.includes('Accepted • Open Group Chat'), 'Host and accepted member chat preserved');
  console.log('✓ 7. Full trip handling & host/member access preservation verified');

  // 8 & 9. Host appears once; duplicate members are removed
  const deduped = buildTripTravellerRoster(baseTrip, [
    { user_id: 'host-1', name: 'Asha Duplicate', status: 'accepted' },
    { user_id: 'm1', name: 'Rohan', status: 'accepted' },
    { user_id: 'm1', name: 'Rohan Duplicate', status: 'accepted' },
  ]);
  assert.strictEqual(deduped.length, 2);
  assert.strictEqual(deduped[0].user_id, 'host-1');
  assert.strictEqual(deduped[0].roleLabel, 'Trip Host');
  assert.strictEqual(deduped[1].user_id, 'm1');
  assert.strictEqual(deduped[1].roleLabel, 'Traveller');
  console.log('✓ 8 & 9. Host uniqueness & member deduplication verified');

  // Unparseable capacity never invents a number
  assert.strictEqual(parseTripMaxCapacity('Open'), null);
  const openTrip = computeTripAvailability({ ...baseTrip, group_size: 'Flexible' }, []);
  assert.strictEqual(openTrip.maxCapacity, null);
  assert.strictEqual(openTrip.isFull, false);

  // 10, 11, 12. Profile navigation, follow/unfollow, and self-follow guard
  assert(tripDetailCode.includes('router.push(`/profile/${traveller.user_id}`)'), 'Must navigate to /profile/[user_id]');
  assert(tripDetailCode.includes('followUser') && tripDetailCode.includes('unfollowUser') && tripDetailCode.includes('getFollowStatus'), 'Must reuse social.js follow helpers');
  assert(tripDetailCode.includes('{!isSelf && ('), 'Must prevent self-follow button');

  await assert.rejects(() => followUser('u-self', 'u-self'), /cannot follow your own/);
  const followRes = await followUser('u-actor', 'u-target', 'Asha');
  assert.strictEqual(followRes.success, true);
  assert.strictEqual(await getFollowStatus('u-actor', 'u-target'), true);
  const unfollowRes = await unfollowUser('u-actor', 'u-target');
  assert.strictEqual(unfollowRes.success, true);
  assert.strictEqual(await getFollowStatus('u-actor', 'u-target'), false);
  console.log('✓ 10, 11, 12. Profile route, follow/unfollow, and self-follow guard verified');

  // 13 & 14. Unified canonical Trip Details across Flow A (trips.jsx) and Flow B (destinations/[id].jsx)
  assert(!tripsTabCode.includes("currentScreen === 'details'"), 'trips.jsx must not render a duplicate inline details screen');
  assert(tripsTabCode.includes('router.push(`/trips/${trip.id}`)'), 'trips.jsx must route to canonical /trips/[id]');
  assert(destDetailCode.includes('router.push(`/trips/${trip.id}`)'), 'destinations/[id].jsx must route to canonical /trips/[id]');
  assert(tripDetailCode.includes('Trip Travel Circle') && tripDetailCode.includes('TripTimelineView'), 'trips/[id].jsx must include Trip Travel Circle and Trip Planner Plus');
  assert(tripDetailCode.includes('trip.transport') && tripDetailCode.includes('trip.accommodation'), 'trips/[id].jsx must include transport and accommodation details');
  console.log('✓ 13 & 14. Unified canonical /trips/[id] across both flows verified');

  console.log('--- All Trip Details Available Slots & Traveller Community Tests Passed! ---');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
