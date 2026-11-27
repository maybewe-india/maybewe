import assert from 'assert';
import { subscribeToMessages, getMessages, sendMessage } from '../frontend/lib/messages.js';
import { subscribeToChatGroup } from '../frontend/lib/groupChat.js';
import { supabase, isSupabaseConfigured } from '../frontend/lib/supabaseClient.js';

console.log('🧪 RUNNING TARGETED VERIFICATION: SUPABASE REALTIME CHAT SUBSCRIPTION LIFECYCLE...\n');

// ============================================================================
// 1. Verify subscribeToMessages function signature and return
// ============================================================================
console.log('--- 1. Verification of subscribeToMessages API & Cleanup ---');
const dummyMatchId = '00000000-0000-0000-0000-000000000001';
let messageReceived = null;

const unsubscribe1 = subscribeToMessages(dummyMatchId, (msg) => {
  messageReceived = msg;
});

assert.strictEqual(typeof unsubscribe1, 'function', 'subscribeToMessages must return an unsubscribe function');
console.log('✅ Test 1 passed: subscribeToMessages returns cleanup function.');

// ============================================================================
// 2. Simulate Rapid React Effect Reruns / StrictMode
// Calling subscribeToMessages repeatedly with same matchId MUST NOT throw:
// "cannot add postgres_changes callbacks for realtime ... after subscribe()"
// ============================================================================
console.log('\n--- 2. React Effect Rerun & Duplicate Prevention ---');
let caughtError = null;
let unsubscribe2;
let unsubscribe3;

try {
  // Simulate second component mount or effect rerun
  unsubscribe2 = subscribeToMessages(dummyMatchId, (msg) => {
    // Listener 2
  });

  // Simulate third effect rerun
  unsubscribe3 = subscribeToMessages(dummyMatchId, (msg) => {
    // Listener 3
  });
} catch (err) {
  caughtError = err;
}

assert.strictEqual(caughtError, null, 'Multiple subscriptions to same matchId must NEVER throw after-subscribe error');
assert.strictEqual(typeof unsubscribe2, 'function', 'unsubscribe2 is a valid function');
assert.strictEqual(typeof unsubscribe3, 'function', 'unsubscribe3 is a valid function');
console.log('✅ Test 2 passed: Zero "cannot add callbacks after subscribe" error on repeated effect runs.');

// ============================================================================
// 3. Listener Unsubscribe & Teardown Lifecycle
// ============================================================================
console.log('\n--- 3. Unsubscribe & Channel Teardown Lifecycle ---');
// Unsubscribe first two listeners
unsubscribe1();
unsubscribe2();

// Unsubscribe last listener (triggers full channel cleanup)
unsubscribe3();
console.log('✅ Test 3 passed: All listeners unsubscribed cleanly without error.');

// ============================================================================
// 4. Re-subscribing after Complete Unmount (Switching Chats and Returning)
// ============================================================================
console.log('\n--- 4. Re-subscribing after Complete Unmount ---');
let unsubscribeNew;
try {
  unsubscribeNew = subscribeToMessages(dummyMatchId, (msg) => {
    // New fresh listener after previous unmount
  });
} catch (err) {
  caughtError = err;
}
assert.strictEqual(caughtError, null, 'Re-subscribing after unmount must create fresh channel without error');
assert.strictEqual(typeof unsubscribeNew, 'function', 'unsubscribeNew is a function');
unsubscribeNew();
console.log('✅ Test 4 passed: Fresh subscription after unmount succeeds seamlessly.');

// ============================================================================
// 5. Switching between different match IDs
// ============================================================================
console.log('\n--- 5. Switching between different Match IDs ---');
const matchA = '00000000-0000-0000-0000-00000000000a';
const matchB = '00000000-0000-0000-0000-00000000000b';

const unsubA = subscribeToMessages(matchA, () => {});
const unsubB = subscribeToMessages(matchB, () => {});

assert.strictEqual(typeof unsubA, 'function');
assert.strictEqual(typeof unsubB, 'function');

unsubA();
unsubB();
console.log('✅ Test 5 passed: Switching between distinct match IDs works cleanly.');

// ============================================================================
// 6. Group Chat Realtime Subscription Lifecycle (subscribeToChatGroup)
// ============================================================================
console.log('\n--- 6. Group Chat Subscription Lifecycle ---');
const dummyGroupId = '00000000-0000-0000-0000-000000000002';
let groupErr = null;
let unsubGroup1;
let unsubGroup2;

try {
  unsubGroup1 = subscribeToChatGroup(dummyGroupId, {
    onNewMessage: () => {},
    onReaction: () => {},
  });
  // Immediate rerun simulation
  unsubGroup2 = subscribeToChatGroup(dummyGroupId, {
    onNewMessage: () => {},
    onMemberChange: () => {},
  });
} catch (err) {
  groupErr = err;
}

assert.strictEqual(groupErr, null, 'subscribeToChatGroup must not throw on rapid effect reruns');
assert.strictEqual(typeof unsubGroup1, 'function');
assert.strictEqual(typeof unsubGroup2, 'function');

unsubGroup1();
unsubGroup2();
console.log('✅ Test 6 passed: Group chat subscriptions handle reruns and clean up cleanly.');

// ============================================================================
// 7. Verify Message Sending and Reading are Preserved
// ============================================================================
console.log('\n--- 7. Message Sending & Fetching Preservation ---');
const testMatch = 'match-local-test-' + Date.now();
const sendRes = await sendMessage({
  matchId: testMatch,
  senderId: 'user-tester-1',
  content: 'Hello traveler! Ready for Goa?',
});
assert.strictEqual(sendRes.success, true, 'sendMessage succeeded');
assert.ok(sendRes.data.id, 'Message has valid ID');
assert.strictEqual(sendRes.data.content, 'Hello traveler! Ready for Goa?');

const msgs = await getMessages(testMatch);
assert.ok(Array.isArray(msgs), 'getMessages returns array');
assert.ok(msgs.some((m) => m.content === 'Hello traveler! Ready for Goa?'), 'Message persisted and retrieved');
console.log('✅ Test 7 passed: Message sending, storage, and retrieval fully preserved.');

console.log('\n🎉 ALL REALTIME CHAT LIFECYCLE TESTS PASSED SUCCESSFULLY!');
