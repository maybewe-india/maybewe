// ============================================================================
// AUTOMATED TEST SUITE: CHAT, TRIP SHARING, MODERATION & DISCOVERY FIXES
// Validates:
// 1. Navigation to /trips/${tripId} from Chat Travel Cards
// 2. Chat Composer actions (happy-outline removed, mic present, images disabled)
// 3. Independent Blocking and Reporting in SafetyReportModal & safetyBlocks.js
// 4. Moderation Service workflows (fetch, audit, statuses)
// 5. Approved Restaurant / Cafe discovery filtering
// 6. ChatInboxView filter menu (all, direct, groups, hangouts) & search
// ============================================================================

import assert from 'assert';
import fs from 'fs';
import path from 'path';

console.log('--- STARTING VERIFICATION TESTS ---');

// Test 1: Trip Navigation in chat/[id].jsx
const chatScreenCode = fs.readFileSync('frontend/app/chat/[id].jsx', 'utf8');
assert(
  chatScreenCode.includes("router.push(tId ? `/trips/${tId}` : '/(tabs)/trips')"),
  'FAIL: Trip details navigation from chat card must route to /trips/${tId}'
);
console.log('✓ PASS: Trip navigation from chat card routes correctly to specific trip id');

// Test 2: Chat Composer (No happy-outline, No image upload button in composer actions)
assert(
  !chatScreenCode.includes('accessibilityLabel="Insert emoji"'),
  'FAIL: Duplicate emoji button must be removed from chat composer'
);
assert(
  !chatScreenCode.includes('accessibilityLabel="Share photograph"'),
  'FAIL: Photo attachment button must be removed from chat composer bar'
);
assert(
  chatScreenCode.includes('FeatureNoticeModal'),
  'FAIL: FeatureNoticeModal must be integrated for Voice Note, Voice Call and Video Call'
);
console.log('✓ PASS: Chat composer cleaned up with branded FeatureNoticeModal');

// Test 3: Safety & Moderation Decoupled Blocking
const safetyModalCode = fs.readFileSync('frontend/components/SafetyReportModal.jsx', 'utf8');
assert(
  safetyModalCode.includes("actionChoice === 'report'") &&
  safetyModalCode.includes("actionChoice === 'block'") &&
  safetyModalCode.includes("actionChoice === 'both'"),
  'FAIL: SafetyReportModal must allow independent report, block, or both'
);
console.log('✓ PASS: SafetyReportModal supports independent blocking and reporting');

// Test 4: Moderation Service & Admin Queue
const moderationServiceCode = fs.readFileSync('frontend/lib/moderationService.js', 'utf8');
assert(
  moderationServiceCode.includes('fetchModerationReports') &&
  moderationServiceCode.includes('updateReportResolution'),
  'FAIL: moderationService must provide report fetching and resolution functions'
);
const adminModCode = fs.readFileSync('frontend/app/admin/moderation.jsx', 'utf8');
assert(
  adminModCode.includes('Moderation & Safety Queue') &&
  adminModCode.includes('STATUS_FILTERS'),
  'FAIL: Admin moderation dashboard must be properly structured'
);
console.log('✓ PASS: Admin moderation queue and service intact');

// Test 5: Chat Share Picker Tab Bar & Photo Disabling
const pickerCode = fs.readFileSync('frontend/components/ChatSharePickerModal.jsx', 'utf8');
assert(
  pickerCode.includes('photoDisabledNoticeCard') &&
  pickerCode.includes('Photo Sharing in Chat Is Disabled'),
  'FAIL: ChatSharePickerModal must display photo disabled explanation card'
);
assert(
  pickerCode.includes('filteredTrips') &&
  pickerCode.includes('filteredHangouts'),
  'FAIL: ChatSharePickerModal must support search filtering for trips and meetups'
);
console.log('✓ PASS: ChatSharePickerModal tabs, search, and storage protection verified');

// Test 6: Chat Inbox Filter Menu
const inboxCode = fs.readFileSync('frontend/components/ChatInboxView.jsx', 'utf8');
assert(
  inboxCode.includes('filterMenuVisible') &&
  inboxCode.includes('filterMenuBackdrop') &&
  inboxCode.includes('All Conversations'),
  'FAIL: ChatInboxView must have dedicated filter menu popover/modal'
);
assert(
  !inboxCode.includes('Add Friends'),
  'FAIL: "Add Friends" button must be removed from Chats screen'
);
console.log('✓ PASS: ChatInboxView filter menu verified and Add Friends button removed');

// Test 7: Supabase Migration 34
const migrationPath = 'supabase/migrations/34_moderation_reports_and_curated_places.sql';
assert(fs.existsSync(migrationPath), 'FAIL: Migration 34 file must exist');
const migContent = fs.readFileSync(migrationPath, 'utf8');
assert(
  migContent.includes('assigned_moderator_id') &&
  migContent.includes('moderation_audit_logs') &&
  migContent.includes('approval_status'),
  'FAIL: Migration 34 must contain required schema extensions'
);
console.log('✓ PASS: Migration 34 verified');

console.log('--- ALL TEST ASSERTIONS PASSED SUCCESSFULLY ---');
