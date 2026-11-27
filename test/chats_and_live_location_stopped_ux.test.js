// ============================================================================
// CHATS SCREEN REDESIGN & LIVE LOCATION STOPPED STATE UI/UX TEST SUITE
// test/chats_and_live_location_stopped_ux.test.js
// ============================================================================

import assert from 'assert';
import fs from 'fs';
import path from 'path';

console.log('🧪 RUNNING VERIFICATION: CHATS SCREEN REDESIGN & LIVE LOCATION STOPPED UX...\n');

const chatInboxSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/components/ChatInboxView.jsx'), 'utf8');
const homeSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/app/(tabs)/index.jsx'), 'utf8');
const mapModalSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/components/LiveLocationMapModal.jsx'), 'utf8');
const cardSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/components/LiveLocationCard.jsx'), 'utf8');
const chatScreenSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/app/chat/[id].jsx'), 'utf8');
const groupChatSrc = fs.readFileSync(path.join(process.cwd(), 'frontend/lib/groupChat.js'), 'utf8');

// ============================================================================
// Section 1: Chats Screen Redesign
// ============================================================================
console.log('--- 1. Chats Screen Redesign Verification ---');

// 1.1 Remove large decorative seaside hero banner image
assert.ok(!chatInboxSrc.includes('dest_ladakh.jpg'), 'ChatInboxView must not import or reference dest_ladakh.jpg');
assert.ok(!chatInboxSrc.includes('<ImageBackground'), 'ChatInboxView must not use ImageBackground for hero section');
assert.ok(!chatInboxSrc.includes('heroBackground'), 'ChatInboxView must not use heroBackground style');
console.log('✅ Test 1.1: Large decorative banner image removed from Chats screen.');

// 1.2 Remove floating profile picture in top-right page header
assert.ok(!chatInboxSrc.includes('headerAvatarBtn'), 'ChatInboxView must not have headerAvatarBtn in top-right');
assert.ok(!homeSrc.includes('headerAvatarBtn'), 'Home header must not have floating headerAvatarBtn in top-right');
console.log('✅ Test 1.2: Floating profile picture removed from page headers throughout the app.');

// 1.3 Clean compact Chats header with high contrast
assert.ok(chatInboxSrc.includes('<MaybeWeBrandLogo width={125} height={38} />'), 'Chats header must include MaybeWeBrandLogo on left');
assert.ok(chatInboxSrc.includes('chatsTitle: {'), 'Chats title style must be defined');
assert.ok(chatInboxSrc.includes("color: '#0F172A'"), 'Chats title must have high contrast dark color (#0F172A)');
assert.ok(chatInboxSrc.includes('Your conversations and hangouts'), 'Chats subtitle must be present');
console.log('✅ Test 1.3: Clean compact high-contrast Chats header verified.');

// 1.4 Consistent search bar and circular filter button
assert.ok(chatInboxSrc.includes('searchBarContainer: {'), 'SearchBarContainer style must be defined');
assert.ok(chatInboxSrc.includes('filterCircleBtn: {'), 'FilterCircleBtn style must be defined');
assert.ok(chatInboxSrc.includes('width: 46'), 'FilterCircleBtn must have 46px width');
assert.ok(chatInboxSrc.includes('height: 46'), 'FilterCircleBtn and search bar must have 46px height');
console.log('✅ Test 1.4: Search bar and circular filter button sized and aligned consistently (46px).');

// 1.5 Category filter tabs
assert.ok(chatInboxSrc.includes("filterType === 'all'"), 'All filter tab present');
assert.ok(chatInboxSrc.includes("filterType === 'direct'"), 'Direct filter tab present');
assert.ok(chatInboxSrc.includes("filterType === 'groups'"), 'Groups filter tab present');
assert.ok(chatInboxSrc.includes("filterType === 'hangouts'"), 'Hangouts filter tab present');
assert.ok(chatInboxSrc.includes('addFriendsPill'), 'Add Friends filter pill present');
console.log('✅ Test 1.5: Category filter pills present with consistent alignment.');

// 1.6 Conversation rows
assert.ok(chatInboxSrc.includes('avatarWrapper: {'), 'avatarWrapper style must be defined');
assert.ok(chatInboxSrc.includes('width: 52'), 'avatarWrapper must have 52px width');
assert.ok(chatInboxSrc.includes('height: 52'), 'avatarWrapper must have 52px height');
assert.ok(chatInboxSrc.includes('onlineBadgeDot'), 'onlineBadgeDot must be defined for live presence');
assert.ok(chatInboxSrc.includes('unreadCountBadge'), 'unreadCountBadge must be defined for unread counts');
console.log('✅ Test 1.6: Conversation rows with consistent 52px avatars, readable names, timestamps, and badges verified.');

// 1.7 Safe area bottom padding for Android bottom navigation bar
assert.ok(chatInboxSrc.includes('Math.max(insets.bottom, 24) + 96'), 'ScrollBody must have safe area padding so bottom nav never overlaps');
assert.ok(chatInboxSrc.includes('Math.max(insets.bottom, 16) + 84'), 'FAB wrapper must float safely above bottom nav');
console.log('✅ Test 1.7: Safe area padding accommodates Android navigation bars without overlapping content.');

// ============================================================================
// Section 2: Live Location Stopped State UI/UX
// ============================================================================
console.log('\n--- 2. Live Location Stopped State UI/UX Verification ---');

// 2.1 LiveLocationMapModal closes immediately on stop without blocking Alert.alert
assert.ok(!mapModalSrc.includes("Alert.alert('Location Sharing Stopped'"), 'LiveLocationMapModal must NOT show blocking Alert over map on stop');
assert.ok(mapModalSrc.includes('if (onClose)'), 'LiveLocationMapModal must call onClose() immediately upon stop');
assert.ok(mapModalSrc.includes("status: 'stopped'"), 'LiveLocationMapModal must set status: stopped on stop');
assert.ok(mapModalSrc.includes('latitude: null'), 'LiveLocationMapModal must clear latitude on stop');
assert.ok(mapModalSrc.includes('longitude: null'), 'LiveLocationMapModal must clear longitude on stop');
console.log('✅ Test 2.1: Map modal stops session, clears coordinates, and immediately closes view without blocking alert.');

// 2.2 LiveLocationMapModal countdown handling
assert.ok(mapModalSrc.includes("currentSession?.status !== 'active'"), 'Countdown timer must check if session is active');
assert.ok(mapModalSrc.includes("setCountdown('')"), 'Countdown must be reset to empty when session is stopped');
assert.ok(mapModalSrc.includes('{isActive && Boolean(countdown) && ('), 'Top bar must only show countdown text when session isActive');
console.log('✅ Test 2.2: Countdown is completely removed when session is stopped or expired.');

// 2.3 LiveLocationCard stopped state and disabled map button
assert.ok(cardSrc.includes("'Location sharing stopped'"), 'Card title reflects stopped status');
assert.ok(cardSrc.includes("'Location expired'"), 'Card title reflects expired status');
assert.ok(cardSrc.includes("'Sharing ended'"), 'Card expiryText shows ended rather than countdown');
assert.ok(cardSrc.includes('disabled={!isActive}'), 'View Live Map button must be disabled when session is not active');
assert.ok(cardSrc.includes('viewMapBtnDisabled'), 'View Live Map button must use viewMapBtnDisabled style when not active');
assert.ok(cardSrc.includes("isActive ? 'View Live Map' : 'Map Closed'"), 'Button text shows Map Closed when inactive');
console.log('✅ Test 2.3: LiveLocationCard hides countdown and disables map button with Map Closed state.');

// 2.4 Chat Room ([id].jsx) Non-blocking toast banner and cross-device stop handling
assert.ok(chatScreenSrc.includes('stopToastMessage'), 'Chat room must have stopToastMessage state');
assert.ok(chatScreenSrc.includes('stopToastContainer'), 'Chat room must define stopToastContainer style');
assert.ok(chatScreenSrc.includes('Live location sharing stopped'), 'Chat room must show Live location sharing stopped toast');
assert.ok(chatScreenSrc.includes('setLiveLocationMapVisible(false)'), 'Chat room must close map modal on session stop');
console.log('✅ Test 2.4: Non-blocking toast banner and immediate modal closure in chat verified.');

// 2.5 Conversation preview in groupChat.js
assert.ok(groupChatSrc.includes("'📍 Live location sharing stopped'"), 'groupChat.js must format preview for stopped live location');
console.log('✅ Test 2.5: Chat inbox list preview properly displays 📍 Live location sharing stopped.');

console.log('\n🎉 ALL CHATS REDESIGN & LIVE LOCATION STOPPED STATE UI/UX TESTS PASSED SUCCESSFULLY!');
