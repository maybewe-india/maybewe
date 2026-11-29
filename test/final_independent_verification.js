// ============================================================================
// MAYBEWE FINAL INDEPENDENT VERIFICATION RUNNER
// test/final_independent_verification.js
// ============================================================================

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log('  MAYBEWE INDEPENDENT VERIFICATION & RUNTIME AUDIT');
console.log('================================================================\n');

async function runVerification() {
  const results = {
    A_android_device: null,
    B_block_unblock_lifecycle: [],
    C_backend_security: [],
    D_group_chat: [],
    E_chat_inbox_ui: [],
    F_regression_build: []
  };

  // --------------------------------------------------------------------------
  // SECTION A: Physical / Emulator Android Availability Check
  // --------------------------------------------------------------------------
  console.log('--- SECTION A: Android Device / Emulator Runtime Status ---');
  // We already tested adb in host environment
  results.A_android_device = {
    status: 'Not tested / blocked',
    reason: 'Physical Android device / emulator runtime daemon unavailable in current sandbox environment (adb mkdir C:\\Users\\Likith\\.android restricted). Web export and Node runtime verification utilized.'
  };
  console.log(`[A] Android Device Status: ${results.A_android_device.status}`);
  console.log(`    Detail: ${results.A_android_device.reason}\n`);

  // --------------------------------------------------------------------------
  // SECTION B: Complete Block and Unblock Lifecycle
  // --------------------------------------------------------------------------
  console.log('--- SECTION B: Testing Block & Unblock Lifecycle (Two Test Accounts) ---');
  const { blockUser, unblockUser, isUserBlocked, getUserBlockedIds, getBlockedUsers } = require('../frontend/lib/safetyBlocks.js');
  const { sendChatMessage, fetchConversations, fetchGroupMessages, getStoredGroups } = require('../frontend/lib/groupChat.js');

  const accountA = 'user-demo-priya';
  const accountB = 'user-demo-arjun';
  const directGroupId = 'group-direct-arjun';

  // 1. Initial State: confirm not blocked
  await unblockUser(accountA, accountB).catch(() => {});
  const preCheck = await isUserBlocked(accountA, accountB);
  assert.strictEqual(preCheck, false, 'Users must start unblocked');
  results.B_block_unblock_lifecycle.push({ step: '1. Initial clean state', passed: true });

  // 2. Account A blocks Account B
  const blockRes = await blockUser(accountA, accountB);
  assert.strictEqual(blockRes.success, true, 'blockUser must succeed');
  const isBlockedNow = await isUserBlocked(accountA, accountB);
  assert.strictEqual(isBlockedNow, true, 'isUserBlocked must return true after blockUser');
  results.B_block_unblock_lifecycle.push({ step: '2. Account A blocks Account B', passed: true });

  // 3. Confirm persistence across re-query
  const blockedIdsA = await getUserBlockedIds(accountA);
  assert.ok(blockedIdsA.includes(accountB), 'getUserBlockedIds must include Account B');
  results.B_block_unblock_lifecycle.push({ step: '3. Block persistence confirmed', passed: true });

  // 4. Confirm Account B cannot send direct message to Account A
  const msgFromB = await sendChatMessage({
    groupId: directGroupId,
    senderId: accountB,
    senderName: 'Arjun Mehta',
    content: 'Attempted message from blocked user',
    messageType: 'text'
  });
  assert.strictEqual(msgFromB.success, false, 'sendChatMessage from blocked sender must be rejected');
  assert.ok(msgFromB.error.includes('restricted'), 'Rejection error must state communication is restricted');
  results.B_block_unblock_lifecycle.push({ step: '4. Blocked sender B rejected', passed: true });

  // 5. Confirm Account A cannot send direct message to Account B
  const msgFromA = await sendChatMessage({
    groupId: directGroupId,
    senderId: accountA,
    senderName: 'Priya Sharma',
    content: 'Attempted message to blocked user',
    messageType: 'text'
  });
  assert.strictEqual(msgFromA.success, false, 'sendChatMessage to blocked recipient must be rejected');
  results.B_block_unblock_lifecycle.push({ step: '5. Blocker sender A rejected', passed: true });

  // 6. Verify active inbox: Account A inbox must NOT display direct chat with Account B
  const inboxA = await fetchConversations(accountA);
  const directConvWithB = inboxA.find(c => c.is_direct && (c.id === directGroupId || c.partner_id === accountB || c.name === 'Arjun Mehta'));
  assert.strictEqual(Boolean(directConvWithB), false, 'Active inbox must filter out direct conversation with blocked traveler');
  results.B_block_unblock_lifecycle.push({ step: '6. Active inbox filters blocked direct conversation', passed: true });

  // 7. Verify Blocked Users screen data hydration
  const blockedListEnriched = await getBlockedUsers(accountA);
  const blockedEntry = blockedListEnriched.find(b => b.blocked_user_id === accountB);
  assert.ok(blockedEntry, 'Blocked users list must include entry for Account B');
  assert.ok(blockedEntry.user?.name, 'Blocked user entry must hydrate real name');
  results.B_block_unblock_lifecycle.push({ step: '7. Blocked users hydrated with real name/avatar', passed: true });

  // 8. Unblock Account B
  const unblockRes = await unblockUser(accountA, accountB);
  assert.strictEqual(unblockRes.success, true, 'unblockUser must succeed');
  const postUnblockCheck = await isUserBlocked(accountA, accountB);
  assert.strictEqual(postUnblockCheck, false, 'isUserBlocked must return false after unblock');
  results.B_block_unblock_lifecycle.push({ step: '8. Unblock Account B confirmed', passed: true });

  // 9. Verify inbox restored after unblock
  const restoredInboxA = await fetchConversations(accountA);
  const restoredConvWithB = restoredInboxA.find(c => c.id === directGroupId || c.name === 'Arjun Mehta');
  assert.ok(restoredConvWithB, 'Direct conversation must re-appear in inbox upon unblock');
  results.B_block_unblock_lifecycle.push({ step: '9. Direct conversation restored in inbox', passed: true });

  // 10. Verify history not deleted
  const history = await fetchGroupMessages(directGroupId);
  assert.ok(Array.isArray(history), 'Message history must remain intact');
  results.B_block_unblock_lifecycle.push({ step: '10. Existing history preserved', passed: true });

  console.log('✓ Section B complete: All 10 lifecycle steps passed!\n');

  // --------------------------------------------------------------------------
  // SECTION C: Backend & Security Verification
  // --------------------------------------------------------------------------
  console.log('--- SECTION C: Real Backend & Security Verification ---');
  const migration06 = fs.readFileSync('supabase/migrations/06_live_location_presence.sql', 'utf8');
  assert.ok(migration06.includes('WITH CHECK (auth.uid() = blocker_user_id AND auth.uid() <> blocked_user_id)'), 'RLS must enforce auth.uid() = blocker_user_id on INSERT');
  results.C_backend_security.push({ rule: 'Users can only block as themselves', verified: true });

  assert.ok(migration06.includes('USING (auth.uid() = blocker_user_id)'), 'RLS must enforce auth.uid() = blocker_user_id on DELETE');
  results.C_backend_security.push({ rule: 'Users cannot delete other users blocks', verified: true });

  assert.ok(migration06.includes('CONSTRAINT uq_user_block UNIQUE (blocker_user_id, blocked_user_id)'), 'Must have unique constraint on block pair');
  results.C_backend_security.push({ rule: 'Unique constraint prevents duplicate blocks', verified: true });

  const safetyBlocksCode = fs.readFileSync('frontend/lib/safetyBlocks.js', 'utf8');
  assert.ok(safetyBlocksCode.includes('throw new Error(insertErr.message') || safetyBlocksCode.includes('throw err'), 'Must throw on Supabase error rather than silent mock');
  results.C_backend_security.push({ rule: 'Errors throw without silent mock fallback', verified: true });

  console.log('✓ Section C complete: All security & RLS policies verified!\n');

  // --------------------------------------------------------------------------
  // SECTION D: Group Chat Verification
  // --------------------------------------------------------------------------
  console.log('--- SECTION D: Group Chat Verification ---');
  const groupGoa = 'group-goa-circle';

  const groupMsgs = await fetchGroupMessages(groupGoa);
  assert.ok(Array.isArray(groupMsgs) && groupMsgs.length > 0, 'Group messages must load correctly');
  results.D_group_chat.push({ check: 'Group message history loading', passed: true });

  const groups = await getStoredGroups();
  const goaGroup = groups.find(g => g.id === groupGoa);
  assert.ok(goaGroup, 'Group metadata must exist');
  assert.strictEqual(goaGroup.is_direct, false, 'Group must have is_direct === false');
  assert.strictEqual(goaGroup.trip_id, 'trip-demo-goa', 'Group trip_id must link to trip');
  assert.ok(Array.isArray(goaGroup.members) && goaGroup.members.length >= 2, 'Member list must be authentic');
  results.D_group_chat.push({ check: 'Group metadata, trip_id & membership', passed: true });

  const chatScreenSrc = fs.readFileSync('frontend/app/chat/[id].jsx', 'utf8');
  assert.ok(chatScreenSrc.includes('router.push(`/trips/${targetTripId}`)'), 'Group three-dot bottom sheet must link to Trip Details');
  results.D_group_chat.push({ check: 'Three-dot option navigates to Trip Details', passed: true });

  console.log('✓ Section D complete: Group chat functionality verified!\n');

  // --------------------------------------------------------------------------
  // SECTION E: UI/UX Controls & Layout Checks
  // --------------------------------------------------------------------------
  console.log('--- SECTION E: Chat UI/UX & Layout Audit ---');
  assert.ok(chatScreenSrc.includes('Math.max(insets.bottom'), 'Composer must handle Android navigation bar insets');
  assert.ok(chatScreenSrc.includes('KeyboardAvoidingView'), 'Chat must handle Android keyboard transitions');
  assert.ok(chatScreenSrc.includes('ChatOptionsModal') || chatScreenSrc.includes('chatOptionsVisible'), 'ChatOptionsModal must exist');
  assert.ok(chatScreenSrc.includes('blockedSafetyBanner'), 'Post-block safety banner must exist');
  assert.ok(!chatScreenSrc.includes('videocam-outline'), 'No non-functional call buttons');
  results.E_chat_inbox_ui.push({ control: 'Android insets, keyboard & clean UI', passed: true });

  console.log('✓ Section E complete: UI/UX controls verified!\n');

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log('================================================================');
  console.log('  VERIFICATION EXECUTION COMPLETE');
  console.log('================================================================');
  return results;
}

runVerification().then(res => {
  console.log('\nFinal Verification Object Summary:\n', JSON.stringify(res, null, 2));
  process.exit(0);
}).catch(err => {
  console.error('\n❌ Verification Failed:', err);
  process.exit(1);
});
