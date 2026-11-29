// ============================================================================
// TEST: Temporary Report User Removal & Block User Preservation
// Verifies:
// 1. Report User is removed/hidden from user-facing screens (Chat, Profiles, BottomSheet, Settings)
// 2. Report submission UI is disabled for the release while preserving code for future reactivation
// 3. Block User feature remains fully functional and independent
// 4. Moderation dashboard, migrations, and backend services remain completely intact
// ============================================================================

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  blockUser,
  unblockUser,
  getUserBlockedIds,
  isUserBlocked,
} from '../frontend/lib/safetyBlocks.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('🧪 RUNNING REPORT REMOVAL & BLOCK PRESERVATION TESTS...\n');

// 1. Test SafetyReportModal configuration
console.log('--- 1. Testing SafetyReportModal release configuration ---');
const safetyModalCode = fs.readFileSync(
  path.join(__dirname, '../frontend/components/SafetyReportModal.jsx'),
  'utf8'
);

assert(
  safetyModalCode.includes('export const REPORTING_ENABLED = false;'),
  'REPORTING_ENABLED must be exported and set to false for this release'
);
assert(
  safetyModalCode.includes('blockUser(currentUserId, effectiveReportedId)'),
  'SafetyReportModal must execute blockUser'
);
assert(
  safetyModalCode.includes('submitSafetyReport'),
  'SafetyReportModal must preserve submitSafetyReport for future reactivation'
);
assert(
  safetyModalCode.includes('REPORT_REASONS'),
  'SafetyReportModal must preserve REPORT_REASONS for future reactivation'
);
assert(
  safetyModalCode.includes('blockInfoContainer') &&
    safetyModalCode.includes('blockHeroTitle'),
  'SafetyReportModal must contain dedicated Block Traveler UI'
);
console.log('✅ SafetyReportModal: Report UI decoupled & hidden, Block Traveler active, reporting code preserved.\n');

// 2. Test Chat Screen options
console.log('--- 2. Testing Chat screen menus & options ---');
const chatCode = fs.readFileSync(
  path.join(__dirname, '../frontend/app/chat/[id].jsx'),
  'utf8'
);

assert(
  chatCode.includes("text: 'Block Traveler'"),
  'Chat options menu must offer Block Traveler'
);
assert(
  !chatCode.includes("text: 'Report'"),
  'Chat options menu must NOT offer Report'
);
console.log('✅ Chat Screen: Report option removed; Block Traveler available.\n');

// 3. Test Profile screen options
console.log('--- 3. Testing Profile screen menus & options ---');
const profileCode = fs.readFileSync(
  path.join(__dirname, '../frontend/app/profile/[id].jsx'),
  'utf8'
);

assert(
  profileCode.includes("text: 'Block Traveler'"),
  'Profile options menu must offer Block Traveler'
);
assert(
  !profileCode.includes("text: 'Report'"),
  'Profile options menu must NOT offer Report'
);
console.log('✅ Profile Screen: Report option removed; Block Traveler available.\n');

// 4. Test Map UserProfileBottomSheet
console.log('--- 4. Testing UserProfileBottomSheet options ---');
const bottomSheetCode = fs.readFileSync(
  path.join(__dirname, '../frontend/components/map/UserProfileBottomSheet.jsx'),
  'utf8'
);

assert(
  !bottomSheetCode.includes("'Report User'"),
  'UserProfileBottomSheet must NOT contain Report User option'
);
assert(
  bottomSheetCode.includes("'Block User'"),
  'UserProfileBottomSheet must contain Block User option'
);
console.log('✅ UserProfileBottomSheet: Report User removed; Block User available.\n');

// 5. Test Settings Screen
console.log('--- 5. Testing Settings screen queue visibility ---');
const settingsCode = fs.readFileSync(
  path.join(__dirname, '../frontend/app/settings.jsx'),
  'utf8'
);

assert(
  !settingsCode.includes('Trust & Safety Queue'),
  'Settings screen must NOT expose Trust & Safety Queue to ordinary users'
);
console.log('✅ Settings Screen: Moderation queue entry point hidden from ordinary users.\n');

// 6. Test Block functionality in safetyBlocks.js
console.log('--- 6. Testing blockUser & unblockUser functionality ---');
const testUserId = 'test-reporter-' + Date.now();
const testTargetId = 'test-blocked-' + Date.now();

// Initial check: not blocked
const initialCheck = await isUserBlocked(testUserId, testTargetId);
assert.strictEqual(initialCheck, false, 'Target should not be blocked initially');

// Block user
const blockResult = await blockUser(testUserId, testTargetId);
assert.strictEqual(blockResult.success, true, 'blockUser must return success');

// Verify blocked
const afterBlockCheck = await isUserBlocked(testUserId, testTargetId);
assert.strictEqual(afterBlockCheck, true, 'Target must now be blocked');

const blockedList = await getUserBlockedIds(testUserId);
assert(blockedList.includes(testTargetId), 'Blocked IDs list must contain target');

// Unblock user
const unblockResult = await unblockUser(testUserId, testTargetId);
assert.strictEqual(unblockResult.success, true, 'unblockUser must return success');

const finalCheck = await isUserBlocked(testUserId, testTargetId);
assert.strictEqual(finalCheck, false, 'Target must be unblocked');
console.log('✅ safetyBlocks.js: Block and unblock logic completely functional and verified.\n');

// 7. Verify backend preservation
console.log('--- 7. Verifying Backend & Moderation preservation ---');
assert(
  fs.existsSync(path.join(__dirname, '../frontend/app/admin/moderation.jsx')),
  'Admin moderation screen must be preserved'
);
assert(
  fs.existsSync(path.join(__dirname, '../frontend/lib/moderationService.js')),
  'Moderation service must be preserved'
);
assert(
  fs.existsSync(
    path.join(
      __dirname,
      '../supabase/migrations/34_moderation_reports_and_curated_places.sql'
    )
  ),
  'Migration 34 must be preserved'
);
console.log('✅ Backend & Moderation: Admin dashboard, services, and SQL migrations fully preserved.\n');

console.log('🎉 ALL REPORT REMOVAL & BLOCK PRESERVATION TESTS PASSED!');
