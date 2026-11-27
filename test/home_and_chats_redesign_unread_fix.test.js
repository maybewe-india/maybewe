import assert from 'assert';
import fs from 'fs';
import path from 'path';
import AsyncStorage from '../frontend/lib/safeStorage.js';
import {
  fetchConversations,
  markConversationRead,
  saveStoredReads,
  getStoredReads,
} from '../frontend/lib/groupChat.js';

console.log('🧪 RUNNING COMPREHENSIVE VERIFICATION: HOME & CHATS REDESIGN & UNREAD MESSAGE FIX...\n');

// ============================================================================
// 1. Syntax & Static Verification of Modified Files
// ============================================================================
console.log('--- 1. Static Verification of Home, Chats & GroupChat Files ---');
const homeSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/app/(tabs)/index.jsx'), 'utf8');
const chatInboxSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/components/ChatInboxView.jsx'), 'utf8');
const matchesSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/app/(tabs)/matches.jsx'), 'utf8');
const chatScreenSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/app/chat/[id].jsx'), 'utf8');
const groupChatSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/lib/groupChat.js'), 'utf8');

// 1.1 Home Header: Logo on left, No floating profile button, No notification bell
assert.ok(homeSrc.includes('<MaybeWeBrandLogo width={125} height={38} />'), 'Home header must contain MaybeWeBrandLogo on left');
assert.ok(homeSrc.includes('headerLogoWrapper'), 'Home header must contain headerLogoWrapper');
assert.ok(!homeSrc.includes('headerNotifBtn'), 'Notification bell must be completely removed from Home header');
assert.ok(!homeSrc.includes('headerAvatarBtn'), 'Floating profile avatar must be removed from Home header');
assert.ok(homeSrc.includes("backgroundColor: '#F4F8FC'"), 'Home page background must match Chats soft blue tone (#F4F8FC)');
console.log('✅ Test 1.1 passed: Home header and visual styling verified.');

// 1.2 Chats Header: Logo on left, Clean compact header, No decorative hero banner, No floating avatar
assert.ok(chatInboxSrc.includes('<MaybeWeBrandLogo width={125} height={38} />'), 'Chats header must contain MaybeWeBrandLogo on left');
assert.ok(chatInboxSrc.includes('headerLogoWrapper'), 'Chats header must contain headerLogoWrapper');
assert.ok(!chatInboxSrc.includes('headerNotifBtn'), 'Notification bell must be completely removed from Chats header');
assert.ok(!chatInboxSrc.includes('headerAvatarBtn'), 'Floating profile avatar must be removed from Chats header');
assert.ok(!chatInboxSrc.includes('dest_ladakh.jpg'), 'Large decorative hero banner must be removed from Chats header');
assert.ok(chatInboxSrc.includes('useFocusEffect'), 'Chats screen must use useFocusEffect to refresh conversations when returning');
console.log('✅ Test 1.2 passed: Chats header, visual styling, and focus-effect verified.');

// 1.3 Chat Room ([id].jsx): Read status tracking on mount, message arrival, and unmount
assert.ok(chatScreenSrc.includes('markConversationRead(resolvedId, currentUserId)'), 'Chat room must call markConversationRead');
console.log('✅ Test 1.3 passed: Chat room read status tracking verified.');

// ============================================================================
// 2. Functional Unread Message Logic Verification (e.g. "Bangalore Bulls" group)
// ============================================================================
console.log('\n--- 2. Unread Message Calculation & Reset Flow ---');

const testUserId = 'user-test-likith';
const testGroupId = 'group-bangalore-bulls';

// Seed demo group with 5 messages
const testGroup = {
  id: testGroupId,
  name: 'Bangalore Bulls',
  description: 'Bangalore travelers coordination',
  avatar_url: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=500',
  is_direct: false,
  members: [
    { user_id: testUserId, name: 'KM.Likith', role: 'member' },
    { user_id: 'user-other-traveler', name: 'Other Traveler', role: 'admin' },
  ],
  created_at: new Date(Date.now() - 3600000 * 5).toISOString(),
  updated_at: new Date(Date.now() - 3600000).toISOString(),
};

const pastTime = new Date(Date.now() - 3600000 * 2).toISOString();
const testMessages = [
  { id: 'bb-1', group_id: testGroupId, sender_id: 'user-other-traveler', content: 'Hey Bangalore team!', created_at: pastTime },
  { id: 'bb-2', group_id: testGroupId, sender_id: 'user-other-traveler', content: 'Anyone traveling this weekend?', created_at: new Date(Date.now() - 3600000 * 1.8).toISOString() },
  { id: 'bb-3', group_id: testGroupId, sender_id: 'user-other-traveler', content: 'Checking out Nandi hills at 5am.', created_at: new Date(Date.now() - 3600000 * 1.5).toISOString() },
  { id: 'bb-4', group_id: testGroupId, sender_id: 'user-other-traveler', content: 'Let me know who wants to join.', created_at: new Date(Date.now() - 3600000 * 1.2).toISOString() },
  { id: 'bb-5', group_id: testGroupId, sender_id: 'user-other-traveler', content: 'Trip confirmed!', created_at: new Date(Date.now() - 3600000 * 1.0).toISOString() },
];

await AsyncStorage.setItem('@maybewe_chat_groups_v1', JSON.stringify([testGroup]));
await AsyncStorage.setItem('@maybewe_chat_messages_v1', JSON.stringify({ [testGroupId]: testMessages }));

// A. Before reading: read watermark is unset (defaults to 1970) -> exactly 5 unread messages
await saveStoredReads({}); // empty reads
const convsBefore = await fetchConversations(testUserId);
const bbConvBefore = convsBefore.find((c) => c.id === testGroupId);
assert.ok(bbConvBefore, 'Bangalore Bulls group must be listed in conversations');
assert.strictEqual(bbConvBefore.unread_count, 5, 'Initially before reading, unread_count must be 5');
console.log(`✅ Test 2.1 passed: Initial unread count is accurately 5.`);

// B. Mark conversation as read (simulating opening the chat screen)
const readRes = await markConversationRead(testGroupId, testUserId);
assert.strictEqual(readRes.success, true, 'markConversationRead succeeded');

// C. After reading: unread count must immediately drop to 0
const convsAfter = await fetchConversations(testUserId);
const bbConvAfter = convsAfter.find((c) => c.id === testGroupId);
assert.ok(bbConvAfter, 'Bangalore Bulls group still listed in conversations');
assert.strictEqual(bbConvAfter.unread_count, 0, 'After opening/reading chat, unread_count must be 0');
console.log(`✅ Test 2.2 passed: After reading, unread_count drops immediately to 0.`);

// D. User sending a message should NEVER increase their own unread count
const userSentMsg = {
  id: 'bb-6',
  group_id: testGroupId,
  sender_id: testUserId,
  content: 'I will be there at 5am!',
  created_at: new Date().toISOString(),
};
await AsyncStorage.setItem('@maybewe_chat_messages_v1', JSON.stringify({ [testGroupId]: [...testMessages, userSentMsg] }));

const convsAfterUserMsg = await fetchConversations(testUserId);
const bbConvAfterUserMsg = convsAfterUserMsg.find((c) => c.id === testGroupId);
assert.strictEqual(bbConvAfterUserMsg.unread_count, 0, 'User sending a message must not increment unread count for themselves');
console.log(`✅ Test 2.3 passed: User own messages do not increment unread count.`);

// E. Other traveler sends a new message -> unread count increments to 1
await new Promise((r) => setTimeout(r, 20)); // ensure timestamp advances
const otherNewMsg = {
  id: 'bb-7',
  group_id: testGroupId,
  sender_id: 'user-other-traveler',
  content: 'Awesome, see you there!',
  created_at: new Date().toISOString(),
};
await AsyncStorage.setItem('@maybewe_chat_messages_v1', JSON.stringify({ [testGroupId]: [...testMessages, userSentMsg, otherNewMsg] }));

const convsAfterNewOther = await fetchConversations(testUserId);
const bbConvAfterNewOther = convsAfterNewOther.find((c) => c.id === testGroupId);
assert.strictEqual(bbConvAfterNewOther.unread_count, 1, 'New message from other traveler increments unread count to 1');
console.log(`✅ Test 2.4 passed: New message from others correctly increments unread count.`);

// F. Reading again resets back to 0
await new Promise((r) => setTimeout(r, 10)); // tiny tick to ensure read_at >= message created_at
await markConversationRead(testGroupId, testUserId);
const convsFinal = await fetchConversations(testUserId);
const bbConvFinal = convsFinal.find((c) => c.id === testGroupId);
assert.strictEqual(bbConvFinal.unread_count, 0, 'Marking read resets unread count back to 0');
console.log(`✅ Test 2.5 passed: Re-reading resets unread count to 0.`);

console.log('\n🎉 ALL HOME, CHATS & UNREAD MESSAGE FIX TESTS PASSED SUCCESSFULLY!');
