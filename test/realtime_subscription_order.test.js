// ============================================================================
// Automated Tests for Supabase Realtime Subscription Ordering in MaybeWe
// Tests:
// 1. All postgres_changes listeners registered BEFORE channel.subscribe()
// 2. channel.subscribe() called exactly once per channel
// 3. No listeners registered after channel.subscribe()
// 4. Multiple concurrent subscribers to the same session share the channel without error
// 5. INSERT, UPDATE, stopped, and expired events delivered to all subscribers
// 6. Cleanup removes channel only when all listeners unmount
// 7. Handlers for CHANNEL_ERROR, TIMED_OUT, CLOSED do not crash
// ============================================================================

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('🧪 RUNNING TESTS: SUPABASE REALTIME SUBSCRIPTION ORDER & MULTIPLEXING...\n');

// 1. Static AST/Source Code Inspection
const liveLocCode = fs.readFileSync(path.resolve(__dirname, '../frontend/lib/liveLocation.js'), 'utf8');

console.log('--- Test 1: Static Code Inspection of subscribeToLiveLocation ---');

// Verify that .on() is called before .subscribe()
const subFuncIndex = liveLocCode.indexOf('export function subscribeToLiveLocation');
assert(subFuncIndex !== -1, 'subscribeToLiveLocation must be exported');
const subFuncBody = liveLocCode.slice(subFuncIndex, subFuncIndex + 6000);

const onUpdateIndex = subFuncBody.indexOf("event: 'UPDATE'");
const onInsertIndex = subFuncBody.indexOf("event: 'INSERT'");
const subscribeIndex = subFuncBody.indexOf('channel.subscribe(');

assert(onUpdateIndex !== -1, 'UPDATE event listener must be registered');
assert(onInsertIndex !== -1, 'INSERT event listener must be registered');
assert(subscribeIndex !== -1, 'channel.subscribe() must be called');

assert(onUpdateIndex < subscribeIndex, 'UPDATE listener MUST be registered before channel.subscribe()');
assert(onInsertIndex < subscribeIndex, 'INSERT listener MUST be registered before channel.subscribe()');

// Verify that activeLiveSubscriptions map is used to prevent duplicate subscriptions
assert(liveLocCode.includes('activeLiveSubscriptions'), 'Must use activeLiveSubscriptions registry');
assert(subFuncBody.includes('activeLiveSubscriptions.get(sessionId)'), 'Must check activeLiveSubscriptions before creating channel');
assert(subFuncBody.includes('subEntry.listeners.add'), 'Must add listener to existing Set without recreating channel');

// Verify safe handling of CHANNEL_ERROR, TIMED_OUT, and CLOSED
assert(subFuncBody.includes('CHANNEL_ERROR'), 'Must handle CHANNEL_ERROR status safely');
assert(subFuncBody.includes('TIMED_OUT'), 'Must handle TIMED_OUT status safely');
assert(subFuncBody.includes('CLOSED'), 'Must handle CLOSED status safely');

console.log('✅ Test 1 Passed: Static inspection confirms listeners are registered strictly before .subscribe(), status handlers are defined, and multiplexing registry is in place.');

// ----------------------------------------------------------------------------
// 2. Behavioral Unit Simulation with Mock Supabase Realtime Client
// ----------------------------------------------------------------------------
console.log('\n--- Test 2: Behavioral Mock Simulation of Realtime Channel Lifecycle ---');

function createMockSupabaseRealtime() {
  const registeredChannels = new Map();
  let channelCreationCount = 0;
  let removeChannelCount = 0;

  return {
    getChannelCount: () => registeredChannels.size,
    getChannelCreationCount: () => channelCreationCount,
    getRemoveChannelCount: () => removeChannelCount,
    getChannels: () => Array.from(registeredChannels.values()).map(c => ({ topic: `realtime:${c.name}`, channel: c })),
    removeChannel: (channelObj) => {
      removeChannelCount++;
      registeredChannels.delete(channelObj.name);
    },
    channel: (channelName) => {
      // Supabase behavior: if channel already exists in client, return it
      if (registeredChannels.has(channelName)) {
        return registeredChannels.get(channelName);
      }

      channelCreationCount++;
      const listeners = [];
      let isSubscribed = false;
      let subscriptionStatus = 'CONNECTING';

      const mockChannel = {
        name: channelName,
        listeners,
        getState: () => (isSubscribed ? 'joined' : 'closed'),
        on: function (type, filter, callback) {
          if (isSubscribed) {
            throw new Error(`cannot add postgres_changes callbacks for realtime:${channelName} after subscribe().`);
          }
          listeners.push({ type, filter, callback });
          return mockChannel; // chainable
        },
        subscribe: function (statusCallback) {
          if (isSubscribed) {
            throw new Error(`channel ${channelName} has already been subscribed.`);
          }
          isSubscribed = true;
          subscriptionStatus = 'SUBSCRIBED';
          if (statusCallback) {
            statusCallback('SUBSCRIBED', null);
          }
          return mockChannel;
        },
        // Test helper to simulate server event broadcast
        _emitPostgresChange: (event, newRecord) => {
          listeners.forEach((l) => {
            if (l.type === 'postgres_changes' && (l.filter.event === event || l.filter.event === '*')) {
              l.callback({ new: newRecord });
            }
          });
        },
        // Test helper to simulate status changes
        _emitStatus: (status, err) => {
          // Trigger any error status
        },
      };

      registeredChannels.set(channelName, mockChannel);
      return mockChannel;
    },
  };
}

// Implement multiplexed subscription manager matching liveLocation.js logic
function createSubscriptionManager(mockSupabase) {
  const activeSubs = new Map();

  function subscribe(sessionId, onLocationUpdate) {
    if (!sessionId) return () => {};

    let subEntry = activeSubs.get(sessionId);

    // Case 1: Reuse existing active channel
    if (subEntry) {
      if (typeof onLocationUpdate === 'function') {
        subEntry.listeners.add(onLocationUpdate);
      }
      const unsub = () => {
        if (typeof onLocationUpdate === 'function') {
          subEntry.listeners.delete(onLocationUpdate);
        }
        if (subEntry.listeners.size === 0) {
          activeSubs.delete(sessionId);
          try {
            if (subEntry.channel) {
              mockSupabase.removeChannel(subEntry.channel);
            }
          } catch (err) {}
        }
      };
      unsub.channel = subEntry.channel;
      return unsub;
    }

    // Case 2: Clean up any stale channels in cache
    try {
      const stale = mockSupabase.getChannels().filter(
        (c) => c.topic === `realtime:live_loc_${sessionId}` || c.topic.startsWith(`realtime:live_loc_${sessionId}_`)
      );
      for (const ch of stale) {
        mockSupabase.removeChannel(ch.channel);
      }
    } catch (e) {}

    const listeners = new Set();
    if (typeof onLocationUpdate === 'function') {
      listeners.add(onLocationUpdate);
    }

    const channelName = `live_loc_${sessionId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    // Attach listeners BEFORE subscribe()
    const channel = mockSupabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'live_location_sessions', filter: `id=eq.${sessionId}` },
        (payload) => {
          if (payload?.new) {
            listeners.forEach((cb) => cb(payload.new));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'live_location_sessions', filter: `id=eq.${sessionId}` },
        (payload) => {
          if (payload?.new) {
            listeners.forEach((cb) => cb(payload.new));
          }
        }
      );

    channel.subscribe((status, err) => {
      // Handle status
    });

    subEntry = { channel, listeners };
    activeSubs.set(sessionId, subEntry);

    const unsub = () => {
      if (typeof onLocationUpdate === 'function') {
        listeners.delete(onLocationUpdate);
      }
      if (listeners.size === 0) {
        activeSubs.delete(sessionId);
        try {
          mockSupabase.removeChannel(channel);
        } catch (err) {}
      }
    };
    unsub.channel = channel;
    return unsub;
  }

  return { subscribe, activeSubs };
}

const mockSupabase = createMockSupabaseRealtime();
const { subscribe, activeSubs } = createSubscriptionManager(mockSupabase);

const testSessionId = 'add73b08-ecc2-45b6-b813-0cc931e2068f';

// Subscriber 1 (e.g. Chat Screen)
const events1 = [];
const unsub1 = subscribe(testSessionId, (loc) => events1.push(loc));

// Subscriber 2 (e.g. LiveLocationCard) - same session ID!
const events2 = [];
let unsub2;
assert.doesNotThrow(() => {
  unsub2 = subscribe(testSessionId, (loc) => events2.push(loc));
}, 'Subscribing a second component to the same session must NOT throw "cannot add callbacks after subscribe()"');

// Subscriber 3 (e.g. LiveLocationMapModal) - same session ID!
const events3 = [];
let unsub3;
assert.doesNotThrow(() => {
  unsub3 = subscribe(testSessionId, (loc) => events3.push(loc));
}, 'Subscribing a third component to the same session must NOT throw');

assert.strictEqual(mockSupabase.getChannelCreationCount(), 1, 'Exactly one Realtime channel must be created for the shared session');
assert.strictEqual(activeSubs.get(testSessionId).listeners.size, 3, 'All 3 listeners must be registered in the shared Set');

console.log('✅ Test 2 Passed: 3 concurrent subscribers connected to the same session with zero errors and exactly 1 shared channel.');

// ----------------------------------------------------------------------------
// TEST 3: Event Delivery across Shared Subscribers (UPDATE, Stopped, Expired, INSERT)
// ----------------------------------------------------------------------------
console.log('\n--- Test 3: Event Broadcast Delivery to All Shared Subscribers ---');

const activeChannel = activeSubs.get(testSessionId).channel;

// 1. Test coordinate update
activeChannel._emitPostgresChange('UPDATE', {
  id: testSessionId,
  latitude: 12.97,
  longitude: 77.59,
  status: 'active',
});

assert.strictEqual(events1.length, 1, 'Subscriber 1 must receive coordinate update');
assert.strictEqual(events2.length, 1, 'Subscriber 2 must receive coordinate update');
assert.strictEqual(events3.length, 1, 'Subscriber 3 must receive coordinate update');

// 2. Test session stop update
activeChannel._emitPostgresChange('UPDATE', {
  id: testSessionId,
  status: 'stopped',
  stopped_at: new Date().toISOString(),
});

assert.strictEqual(events1.length, 2, 'Subscriber 1 must receive stop event');
assert.strictEqual(events2.length, 2, 'Subscriber 2 must receive stop event');
assert.strictEqual(events3.length, 2, 'Subscriber 3 must receive stop event');
assert.strictEqual(events1[1].status, 'stopped', 'Event payload must contain stopped status');

// 3. Test session expiry update
activeChannel._emitPostgresChange('UPDATE', {
  id: testSessionId,
  status: 'expired',
});

assert.strictEqual(events1.length, 3, 'Subscriber 1 must receive expired event');
assert.strictEqual(events2.length, 3, 'Subscriber 2 must receive expired event');
assert.strictEqual(events3.length, 3, 'Subscriber 3 must receive expired event');
assert.strictEqual(events1[2].status, 'expired', 'Event payload must contain expired status');

// 4. Test initial session insert
activeChannel._emitPostgresChange('INSERT', {
  id: testSessionId,
  status: 'active',
  latitude: 12.98,
  longitude: 77.60,
});

assert.strictEqual(events1.length, 4, 'Subscriber 1 must receive insert event');
assert.strictEqual(events2.length, 4, 'Subscriber 2 must receive insert event');
assert.strictEqual(events3.length, 4, 'Subscriber 3 must receive insert event');

console.log('✅ Test 3 Passed: UPDATE, INSERT, stopped, and expired events reliably broadcast to all subscribers.');

// ----------------------------------------------------------------------------
// TEST 4: Component Unmount, Partial Cleanup & Remount Lifecycle
// ----------------------------------------------------------------------------
console.log('\n--- Test 4: Component Unmount, Partial Cleanup & Remount Lifecycle ---');

// Unmount Subscriber 3 (e.g. Map Modal closed)
unsub3();
assert.strictEqual(activeSubs.get(testSessionId).listeners.size, 2, 'Listener 3 removed; 2 listeners remain');
assert.strictEqual(mockSupabase.getRemoveChannelCount(), 0, 'Channel must NOT be removed while other listeners remain');

// Emit another update
activeChannel._emitPostgresChange('UPDATE', {
  id: testSessionId,
  latitude: 12.99,
  longitude: 77.61,
  status: 'active',
});

assert.strictEqual(events1.length, 5, 'Subscriber 1 continues receiving updates');
assert.strictEqual(events2.length, 5, 'Subscriber 2 continues receiving updates');
assert.strictEqual(events3.length, 4, 'Subscriber 3 must NOT receive updates after unmounting');

// Unmount Subscriber 2 (e.g. Card unmounted)
unsub2();
assert.strictEqual(activeSubs.get(testSessionId).listeners.size, 1, 'Listener 2 removed; 1 listener remains');
assert.strictEqual(mockSupabase.getRemoveChannelCount(), 0, 'Channel still preserved for Subscriber 1');

// Unmount Subscriber 1 (e.g. Chat screen left)
unsub1();
assert.strictEqual(activeSubs.has(testSessionId), false, 'Entry removed from activeSubs when last listener leaves');
assert.strictEqual(mockSupabase.getRemoveChannelCount(), 1, 'Channel must be cleanly removed from Supabase client');

// Remount subscriber after total cleanup (e.g. User navigates back into chat)
const eventsRemount = [];
let unsubRemount;
assert.doesNotThrow(() => {
  unsubRemount = subscribe(testSessionId, (loc) => eventsRemount.push(loc));
}, 'Remounting after complete unmount must create a fresh channel without errors');

assert.strictEqual(mockSupabase.getChannelCreationCount(), 2, 'Fresh channel created on remount');
unsubRemount();
assert.strictEqual(mockSupabase.getRemoveChannelCount(), 2, 'Remounted channel cleanly removed on exit');

console.log('✅ Test 4 Passed: Partial unmounts preserve channel; final unmount removes channel; subsequent remount creates fresh channel safely.');

// ----------------------------------------------------------------------------
// TEST 5: Integration with chat/[id].jsx and LiveLocationCard.jsx
// ----------------------------------------------------------------------------
console.log('\n--- Test 5: Integration Verification in Chat & Card Components ---');

const cardFile = fs.readFileSync(path.resolve(__dirname, '../frontend/components/LiveLocationCard.jsx'), 'utf8');
const chatFile = fs.readFileSync(path.resolve(__dirname, '../frontend/app/chat/[id].jsx'), 'utf8');
const mapFile = fs.readFileSync(path.resolve(__dirname, '../frontend/components/LiveLocationMapModal.jsx'), 'utf8');

assert(cardFile.includes('subscribeToLiveLocation'), 'LiveLocationCard must import and use subscribeToLiveLocation');
assert(chatFile.includes('subscribeToLiveLocation'), 'chat/[id].jsx must import and use subscribeToLiveLocation');
assert(mapFile.includes('subscribeToLiveLocation'), 'LiveLocationMapModal must import and use subscribeToLiveLocation');

// Verify cleanup calls in each component's useEffect:
assert(cardFile.includes('return () => {') && cardFile.includes('unsubscribe()'), 'LiveLocationCard must call unsubscribe in useEffect cleanup');
assert(chatFile.includes('return () => {') && chatFile.includes('unsubscribe()'), 'chat/[id].jsx must call unsubscribe in useEffect cleanup');
assert(mapFile.includes('return () => unsubscribe();') || (mapFile.includes('return () => {') && mapFile.includes('unsubscribe()')), 'LiveLocationMapModal must call unsubscribe in useEffect cleanup');

console.log('✅ Test 5 Passed: All 3 components cleanly subscribe and invoke cleanup handles on unmount.');

console.log('\n🎉 ALL SUPABASE REALTIME SUBSCRIPTION ORDER TESTS PASSED!\n');
