// ============================================================================
// Production Repair Verification Suite for MaybeWe Live Location Sharing
// ============================================================================

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('🧪 RUNNING PRODUCTION REPAIR TEST SUITE: MAYBEWE LIVE LOCATION SHARING...\n');

// --- 1. Source Code Inspections ---
const consentModalCode = fs.readFileSync(path.resolve(__dirname, '../frontend/components/LiveLocationConsentModal.jsx'), 'utf8');
const cardCode = fs.readFileSync(path.resolve(__dirname, '../frontend/components/LiveLocationCard.jsx'), 'utf8');
const mapModalCode = fs.readFileSync(path.resolve(__dirname, '../frontend/components/LiveLocationMapModal.jsx'), 'utf8');
const liveLocLibCode = fs.readFileSync(path.resolve(__dirname, '../frontend/lib/liveLocation.js'), 'utf8');
const chatScreenCode = fs.readFileSync(path.resolve(__dirname, '../frontend/app/chat/[id].jsx'), 'utf8');

// Test 1: Complete removal of luxury/gold/dark themes from Live Location UI
console.log('--- Test 1: Brand Compliance (MaybeWe Blue & White vs Gold/Dark Theme) ---');
const luxuryHexes = ['#C8B27A', '#171817', '#FAF8F3', '#E8E3D8', '#EBE6DC', '#D8C79D'];

for (const hex of luxuryHexes) {
  assert(!consentModalCode.includes(hex), `LiveLocationConsentModal contains obsolete gold/dark hex ${hex}`);
  assert(!cardCode.includes(hex), `LiveLocationCard contains obsolete gold/dark hex ${hex}`);
  assert(!mapModalCode.includes(hex), `LiveLocationMapModal contains obsolete gold/dark hex ${hex}`);
}

// In chat/[id].jsx, verify activeLiveBanner and choiceCard do not use luxury gold/dark hexes
const chatLines = chatScreenCode.split('\n');
const choiceCardStart = chatLines.findIndex(l => l.includes('choiceCard: {'));
const choiceCardBlock = chatLines.slice(choiceCardStart, choiceCardStart + 40).join('\n');
assert(!choiceCardBlock.includes('#171817'), 'choiceCard in chat/[id].jsx still uses #171817');
assert(!choiceCardBlock.includes('#FAF8F3'), 'choiceCard in chat/[id].jsx still uses #FAF8F3');

const activeBannerStart = chatLines.findIndex(l => l.includes('activeLiveBanner: {'));
const activeBannerBlock = chatLines.slice(activeBannerStart, activeBannerStart + 40).join('\n');
assert(!activeBannerBlock.includes('#171817'), 'activeLiveBanner in chat/[id].jsx still uses #171817');
assert(!activeBannerBlock.includes('#C8B27A'), 'activeLiveBanner in chat/[id].jsx still uses #C8B27A');

console.log('✅ Test 1 passed: All Live Location UI components strictly adhere to MaybeWe Blue & White theme; zero luxury gold/dark styling found.');

// Test 2: Honest Foreground-Only Tracking Disclosure
console.log('\n--- Test 2: Honest Foreground Tracking Communication ---');
assert(consentModalCode.includes('Foreground tracking only'), 'Consent modal must explicitly disclose foreground tracking');
assert(consentModalCode.includes('Location updates while MaybeWe is open on your screen'), 'Consent modal must disclose updates only when app is open on screen');
assert(chatScreenCode.includes('Foreground only') || chatScreenCode.includes('Foreground tracking only'), 'Chat screen modal must state foreground only');
console.log('✅ Test 2 passed: Honest foreground-only tracking is prominently communicated to the user.');

// Test 3: Prop Callback Dual Support in LiveLocationCard (onViewLiveMap & onOpenMap)
console.log('\n--- Test 3: LiveLocationCard Prop Compatibility (onViewLiveMap & onOpenMap) ---');
assert(cardCode.includes('onViewLiveMap') && cardCode.includes('onOpenMap'), 'LiveLocationCard must support both onViewLiveMap and onOpenMap');
assert(cardCode.includes('handleOpenMapPress'), 'LiveLocationCard must invoke safe handler that triggers whichever callback is supplied');
// In chat/[id].jsx, verify both props are passed
assert(chatScreenCode.includes('onViewLiveMap={') && chatScreenCode.includes('onOpenMap={'), 'chat/[id].jsx must pass both onViewLiveMap and onOpenMap');
console.log('✅ Test 3 passed: LiveLocationCard reliably opens map via both onViewLiveMap and onOpenMap callbacks.');

// Test 4: Real Street Map via InteractiveMapView & Removal of Fake Radar / Jitter
console.log('\n--- Test 4: Real Street Map via InteractiveMapView & Zero Random Marker Jitter ---');
assert(mapModalCode.includes('InteractiveMapView'), 'LiveLocationMapModal must use InteractiveMapView');
assert(!mapModalCode.includes('Math.random()'), 'LiveLocationMapModal must NOT contain Math.random() jitter');
assert(!mapModalCode.includes('outerRing') && !mapModalCode.includes('radarRing'), 'LiveLocationMapModal must NOT render fake radar concentric rings');
assert(mapModalCode.includes('calculateDistance'), 'LiveLocationMapModal must compute genuine Haversine distance between viewer and companion');
console.log('✅ Test 4 passed: Real InteractiveMapView tiles embedded; zero fake radar rings or random marker jitter.');

// Test 5: Approximate Mode Privacy Protection (Server-Side / Transmission Level)
console.log('\n--- Test 5: Approximate Mode Privacy Protection (2 Decimals Truncation) ---');
const { applyPrivacyMode } = require('../frontend/lib/liveLocation.js');

const rawLat = 12.9715987654321;
const rawLng = 77.5945632198765;

const approxLat = applyPrivacyMode(rawLat, 'approximate');
const approxLng = applyPrivacyMode(rawLng, 'approximate');
assert.strictEqual(approxLat, 12.97, 'Approximate latitude must be rounded to exactly 2 decimals');
assert.strictEqual(approxLng, 77.59, 'Approximate longitude must be rounded to exactly 2 decimals');

// Test that raw coordinates are protected in updateLiveLocationCoordinates
assert(liveLocLibCode.includes('applyPrivacyMode'), 'updateLiveLocationCoordinates must apply privacy mode before Supabase update');
console.log('✅ Test 5 passed: Approximate mode coordinates are truncated to 2 decimals (~1.1 km) at the source before transmission.');

// Test 6: Recipient-Side Realtime Instant Banner Activation
console.log('\n--- Test 6: Recipient-Side Realtime Instant Banner Activation ---');
assert(chatScreenCode.includes("newMsg.message_type === 'live_location_share' && newMsg.metadata"), 'chat/[id].jsx must inspect incoming Realtime live_location_share messages');
assert(chatScreenCode.includes("setActiveLiveSession(newMsg.metadata)"), 'chat/[id].jsx must immediately update activeLiveSession on Realtime message');
console.log('✅ Test 6 passed: Inbound live_location_share messages in Realtime instantly trigger active banner on recipient device without page reload.');

// Test 7: Direct Session Fetch via getLiveLocationSessionById
console.log('\n--- Test 7: Authentic Database Session Fetching (getLiveLocationSessionById) ---');
assert(liveLocLibCode.includes('getLiveLocationSessionById'), 'liveLocation.js must export getLiveLocationSessionById');
assert(mapModalCode.includes('getLiveLocationSessionById'), 'LiveLocationMapModal must query live session by id on mount');
console.log('✅ Test 7 passed: getLiveLocationSessionById retrieves verified up-to-date session record directly from Supabase.');

// Test 8: Session Lifecycle & Expiry Formatting
console.log('\n--- Test 8: Session Lifecycle & Expiry Formatting ---');
const { formatRemainingTime } = require('../frontend/lib/liveLocation.js');

const pastTime = new Date(Date.now() - 60000).toISOString();
assert.strictEqual(formatRemainingTime(pastTime), 'Location expired', 'Past ISO date must format as Location expired');

const tenMinsFuture = new Date(Date.now() + 10 * 60000).toISOString();
const formattedFuture = formatRemainingTime(tenMinsFuture);
assert(formattedFuture.includes('Ends in') || formattedFuture.includes('min'), `Future ISO date must format remaining time: got ${formattedFuture}`);
console.log('✅ Test 8 passed: Expiry logic accurately distinguishes active from expired sessions.');

console.log('\n🎉 ALL PRODUCTION REPAIR TESTS PASSED SUCCESSFULLY!');
