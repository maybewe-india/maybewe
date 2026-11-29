// ============================================================================
// MAYBEWE CHAT SECTION DEEP AUDIT & BLOCKING VERIFICATION TEST SUITE
// test/chat_full_audit_and_blocking.test.js
// ============================================================================

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('--- Starting MaybeWe Chat Audit & Stabilization Test Suite ---');

// 1. Static Source Audit of Chat Screen
console.log('1. Auditing frontend/app/chat/[id].jsx...');
const chatSrc = fs.readFileSync('frontend/app/chat/[id].jsx', 'utf8');

// 1a. Disappearing Chat Fix: isUnifiedChatGroup decoupled from isGroupChat
assert.ok(chatSrc.includes('isUnifiedChatGroup'), 'chat/[id].jsx must define isUnifiedChatGroup');
assert.ok(chatSrc.includes('isGroupChat'), 'chat/[id].jsx must maintain isGroupChat for visual layout');
assert.ok(!chatSrc.includes('getMessages(resolvedId) && setMessages([])'), 'Must not clear messages on metadata load');

// 1b. Realtime and loading dependencies
assert.ok(chatSrc.includes('isUnifiedChatGroup') && chatSrc.includes('fetchGroupMessages'), 'Must use isUnifiedChatGroup to fetch group messages');
assert.ok(chatSrc.includes('ListEmptyComponent'), 'FlatList must have ListEmptyComponent');
assert.ok(chatSrc.includes('No messages yet'), 'ListEmptyComponent must have genuine empty message');
assert.ok(!chatSrc.includes('fake-message'), 'Must not contain fake seed messages');

// 1c. In-App Three-Dot Options Bottom Sheet Modal
assert.ok(chatSrc.includes('chatOptionsVisible'), 'chat/[id].jsx must have chatOptionsVisible state');
assert.ok(chatSrc.includes('bottomSheetOverlay'), 'chat/[id].jsx must have bottomSheetOverlay style');
assert.ok(chatSrc.includes('bottomSheetContainer'), 'chat/[id].jsx must have bottomSheetContainer style');
assert.ok(chatSrc.includes('Block Traveler'), 'ChatOptionsModal must provide Block Traveler action');
assert.ok(chatSrc.includes('View Trip Details'), 'ChatOptionsModal must provide View Trip Details for group chats');

// 1d. Post-Block Safety Banner
assert.ok(chatSrc.includes('isBlocked'), 'chat/[id].jsx must track isBlocked state');
assert.ok(chatSrc.includes('blockedSafetyBanner'), 'chat/[id].jsx must render blockedSafetyBanner when blocked');
assert.ok(chatSrc.includes('You have blocked this traveler'), 'chat/[id].jsx must inform user they have blocked traveler');

// 1e. Call button removal & clean header
assert.ok(!chatSrc.includes('videocam-outline'), 'Chat header must not contain non-functional video call button');
assert.ok(!chatSrc.includes('call-outline'), 'Chat header must not contain non-functional voice call button');
assert.ok(!chatSrc.includes('Jaipur Travel Match'), 'Chat header must not contain unverified Jaipur Travel Match label');

console.log('✓ Chat screen source audit passed');

// 2. Audit Safety Blocks Service
console.log('2. Auditing frontend/lib/safetyBlocks.js...');
const safetyBlocksSrc = fs.readFileSync('frontend/lib/safetyBlocks.js', 'utf8');
assert.ok(safetyBlocksSrc.includes('blockUser'), 'safetyBlocks.js must export blockUser');
assert.ok(safetyBlocksSrc.includes('unblockUser'), 'safetyBlocks.js must export unblockUser');
assert.ok(safetyBlocksSrc.includes('isUserBlocked'), 'safetyBlocks.js must export isUserBlocked');
assert.ok(safetyBlocksSrc.includes('getUserBlockedIds'), 'safetyBlocks.js must export getUserBlockedIds');
assert.ok(safetyBlocksSrc.includes('getBlockedUsers'), 'safetyBlocks.js must export getBlockedUsers');
assert.ok(safetyBlocksSrc.includes('user_blocks'), 'safetyBlocks.js must interact with user_blocks table');
console.log('✓ Safety blocks service audit passed');

// 3. Audit Group Chat Service
console.log('3. Auditing frontend/lib/groupChat.js...');
const groupChatSrc = fs.readFileSync('frontend/lib/groupChat.js', 'utf8');
assert.ok(groupChatSrc.includes('getUserBlockedIds'), 'groupChat.js must import getUserBlockedIds');
assert.ok(groupChatSrc.includes('isUserBlocked'), 'groupChat.js must import isUserBlocked');
assert.ok(groupChatSrc.includes('blockedIds.includes(partnerId)'), 'fetchConversations must filter blocked direct partners');
assert.ok(groupChatSrc.includes('Cannot send message. Communication with this traveler is restricted'), 'sendChatMessage must block sending to blocked traveler');
console.log('✓ Group chat service audit passed');

// 4. Audit Settings & Privacy Modal
console.log('4. Auditing frontend/components/PrivacySettingsModal.jsx & settings.jsx...');
const privacyModalSrc = fs.readFileSync('frontend/components/PrivacySettingsModal.jsx', 'utf8');
const settingsSrc = fs.readFileSync('frontend/app/settings.jsx', 'utf8');

assert.ok(privacyModalSrc.includes('initialTab'), 'PrivacySettingsModal must support initialTab prop');
assert.ok(privacyModalSrc.includes('Avatar'), 'PrivacySettingsModal must render Avatar in blocked travelers list');
assert.ok(privacyModalSrc.includes('Unblock Traveler?'), 'PrivacySettingsModal must confirm before unblocking');
assert.ok(settingsSrc.includes('Blocked Users'), 'settings.jsx must contain direct Blocked Users row');
assert.ok(settingsSrc.includes("setPrivacyModalTab('safety')"), 'settings.jsx must open safety tab for blocked users');
console.log('✓ Settings and privacy modal audit passed');

// 5. Audit Functional Behavior in Memory
console.log('5. Executing functional tests on safety blocks & chat filters...');
(async () => {
  const { blockUser, unblockUser, isUserBlocked, getUserBlockedIds } = require('../frontend/lib/safetyBlocks.js');
  const userA = 'user-test-alice-123';
  const userB = 'user-test-bob-456';

  // Initially not blocked
  const initialBlocked = await isUserBlocked(userA, userB);
  assert.strictEqual(initialBlocked, false, 'Users should not be blocked initially');

  // Block Bob
  const blockRes = await blockUser(userA, userB);
  assert.strictEqual(blockRes.success, true, 'blockUser must return success: true');

  // Check mutual block barrier
  const blockedAB = await isUserBlocked(userA, userB);
  const blockedBA = await isUserBlocked(userB, userA);
  assert.strictEqual(blockedAB, true, 'User A should see User B as blocked');
  assert.strictEqual(blockedBA, true, 'User B should see mutual block barrier from User A');

  // Verify blocked IDs list
  const blockedList = await getUserBlockedIds(userA);
  assert.ok(blockedList.includes(userB), 'User A blocked IDs must include User B');

  // Unblock Bob
  const unblockRes = await unblockUser(userA, userB);
  assert.strictEqual(unblockRes.success, true, 'unblockUser must return success: true');

  // Verify no longer blocked
  const postUnblock = await isUserBlocked(userA, userB);
  assert.strictEqual(postUnblock, false, 'Users should no longer be blocked after unblock');

  console.log('✓ Functional safety block and unblock lifecycle verified');

  console.log('--- ALL 22 AUDIT & STABILIZATION CHECKS PASSED SUCCESSFULLY ---');
})();
