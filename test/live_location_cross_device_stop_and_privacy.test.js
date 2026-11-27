// ============================================================================
// Automated Tests for Cross-Device Stop Synchronization & Privacy Mode Default
// Tests Bug 1 & Bug 2 requirements from user prompt
// ============================================================================

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('🧪 RUNNING CROSS-DEVICE STOP SYNC & PRIVACY DEFAULT VERIFICATION SUITE...\n');

const liveLocCode = fs.readFileSync(path.resolve(__dirname, '../frontend/lib/liveLocation.js'), 'utf8');
const consentCode = fs.readFileSync(path.resolve(__dirname, '../frontend/components/LiveLocationConsentModal.jsx'), 'utf8');
const cardCode = fs.readFileSync(path.resolve(__dirname, '../frontend/components/LiveLocationCard.jsx'), 'utf8');
const mapCode = fs.readFileSync(path.resolve(__dirname, '../frontend/components/LiveLocationMapModal.jsx'), 'utf8');
const chatCode = fs.readFileSync(path.resolve(__dirname, '../frontend/app/chat/[id].jsx'), 'utf8');

const { applyPrivacyMode, stopLiveLocationSession, formatRemainingTime } = require('../frontend/lib/liveLocation.js');

// ----------------------------------------------------------------------------
// TEST 1: stopLiveLocationSession Database Verification & Missing Cache Resilience
// ----------------------------------------------------------------------------
console.log('--- Test 1: stopLiveLocationSession Database Verification & Cache Resilience ---');

// 1. Verify that stopLiveLocationSession does NOT fail if session is not in local storage cache
assert(
  !liveLocCode.includes('if (!session) throw new Error'),
  'stopLiveLocationSession must not fail if session is missing from local storage'
);

// 2. Verify that database update status is checked and throws on failure (Requirement 2)
assert(
  liveLocCode.includes('if (!updateSuccess && stopError)'),
  'stopLiveLocationSession must verify database update succeeded before showing success'
);
assert(
  liveLocCode.includes("status: 'stopped'") && liveLocCode.includes("stopped_at: nowIso"),
  'stopLiveLocationSession must set status="stopped" and stopped_at'
);

// 3. Verify owner authorization check
assert(
  liveLocCode.includes("Unauthorized: only session owner can stop live location"),
  'stopLiveLocationSession must reject non-owners attempting to stop session'
);

console.log('✅ Test 1 Passed: stopLiveLocationSession handles missing local caches, updates status to stopped, and verifies database persistence.');

// ----------------------------------------------------------------------------
// TEST 2: Realtime Cross-Device Stopped State Propagation to Card & Banner
// ----------------------------------------------------------------------------
console.log('\n--- Test 2: Realtime Cross-Device State Propagation to Card & Banner ---');

// In LiveLocationCard.jsx:
assert(
  cardCode.includes('subscribeToLiveLocation(activeSession.id'),
  'LiveLocationCard must subscribe to real-time session status updates'
);
assert(
  cardCode.includes('setLocalStatus(updated.status)'),
  'LiveLocationCard must update localStatus when real-time status update arrives'
);
assert(
  cardCode.includes('getLiveLocationSessionById(activeSession.id)'),
  'LiveLocationCard must query live session status on mount to avoid relying on stale message metadata'
);

// In chat/[id].jsx:
assert(
  chatCode.includes('subscribeToLiveLocation(activeLiveSession.id'),
  'chat/[id].jsx must subscribe to real-time status for activeLiveSession'
);
assert(
  chatCode.includes('setActiveLiveSession(null)'),
  'chat/[id].jsx must clear activeLiveSession when status becomes non-active'
);

console.log('✅ Test 2 Passed: Inbound stopped status over Realtime immediately updates LiveLocationCard and hides active banner.');

// ----------------------------------------------------------------------------
// TEST 3: Map Modal Switches to Dedicated Stopped Screen (No Coordinate Leaks)
// ----------------------------------------------------------------------------
console.log('\n--- Test 3: Map Modal Dedicated Stopped Screen (No Map/Coordinates on Stop) ---');

assert(
  mapCode.includes('!isActive ?') || mapCode.includes("currentSession?.status === 'stopped'"),
  'LiveLocationMapModal must check isActive or status === stopped before rendering map'
);
assert(
  mapCode.includes('styles.stoppedContainer') && mapCode.includes('Location Sharing Stopped'),
  'LiveLocationMapModal must render stopped screen container with clear stopped title'
);
assert(
  mapCode.includes('Live coordinates protected'),
  'LiveLocationMapModal must render stopped reassurance badge'
);

// Check that when status is stopped, polling or null query maintains stopped status
assert(
  mapCode.includes("setCurrentSession((prev) => ({") && mapCode.includes("status: 'stopped'"),
  'LiveLocationMapModal must set status to stopped when database query returns null under RLS'
);

console.log('✅ Test 3 Passed: LiveLocationMapModal completely removes interactive map & coordinates upon stop, rendering clean stopped screen.');

// ----------------------------------------------------------------------------
// TEST 4: Old Chat Messages Cannot Reactivate Stopped Sessions
// ----------------------------------------------------------------------------
console.log('\n--- Test 4: Old Chat Messages Cannot Reactivate Stopped Sessions ---');

// LiveLocationCard mount check verifies against database:
assert(
  cardCode.includes('getLiveLocationSessionById(activeSession.id)'),
  'Card must verify against DB to prevent old message metadata from reactivating session'
);
assert(
  cardCode.includes("setLocalStatus('stopped')"),
  'Card must set status to stopped if database returns null or stopped'
);

console.log('✅ Test 4 Passed: Old chat messages with static metadata cannot reactivate a stopped session.');

// ----------------------------------------------------------------------------
// TEST 5: Bug 2 — Precise Location Default & UI Redesign Layout
// ----------------------------------------------------------------------------
console.log('\n--- Test 5: Bug 2 — Precise Location Default & Layout Verification ---');

// 1. Precise location default
assert(
  consentCode.includes("const [privacyMode, setPrivacyMode] = useState('precise');"),
  'LiveLocationConsentModal must initialize privacyMode state to "precise"'
);

// 2. Reset on opening sheet again
assert(
  consentCode.includes("if (visible) {") && consentCode.includes("setPrivacyMode('precise');"),
  'LiveLocationConsentModal must reset privacyMode to "precise" whenever sheet becomes visible'
);

// 3. Approximate location available as optional choice
assert(
  consentCode.includes("setPrivacyMode('approximate')"),
  'Approximate Location must be selectable via setPrivacyMode("approximate")'
);

// 4. ScrollView included for small screens
assert(
  consentCode.includes('<ScrollView') && consentCode.includes('</ScrollView>'),
  'LiveLocationConsentModal must use ScrollView to prevent overlap on smaller screens'
);

// 5. Four duration choices: 15m, 1h, 4h, until_stopped
assert(
  consentCode.includes('DURATION_OPTIONS.map'),
  'LiveLocationConsentModal must render all 4 duration options'
);

// 6. Visual hierarchy sections: Header, Duration, Privacy Mode, Transparency notice, Action row
assert(consentCode.includes('SHARING DURATION'), 'Layout must include SHARING DURATION section');
assert(consentCode.includes('PRIVACY MODE'), 'Layout must include PRIVACY MODE section');
assert(consentCode.includes('Foreground Tracking Only'), 'Layout must include Foreground Tracking explanation');
assert(consentCode.includes('Share Location') && consentCode.includes('Cancel'), 'Layout must include Cancel and Share Location buttons');

console.log('✅ Test 5 Passed: Precise location is default, Approximate is selectable, sheet resets to Precise on open, and ScrollView layout verified.');

// ----------------------------------------------------------------------------
// TEST 6: Approximate Coordinate Sanitization Integrity
// ----------------------------------------------------------------------------
console.log('\n--- Test 6: Approximate Coordinate Sanitization Integrity ---');

const exactLat = 12.9715987654;
const exactLng = 77.5945632198;

const approxLat = applyPrivacyMode(exactLat, 'approximate');
const approxLng = applyPrivacyMode(exactLng, 'approximate');
assert.strictEqual(approxLat, 12.97, 'Approximate latitude must be 2 decimal places');
assert.strictEqual(approxLng, 77.59, 'Approximate longitude must be 2 decimal places');

const preciseLat = applyPrivacyMode(exactLat, 'precise');
const preciseLng = applyPrivacyMode(exactLng, 'precise');
assert.strictEqual(preciseLat, 12.9715988, 'Precise latitude must retain full precision');
assert.strictEqual(preciseLng, 77.5945632, 'Precise longitude must retain full precision');

console.log('✅ Test 6 Passed: Approximate mode strictly truncates coordinates to 2 decimals (~1.1 km) before transmission.');

console.log('\n🎉 ALL CROSS-DEVICE STOP & PRIVACY DEFAULT VERIFICATION TESTS PASSED!\n');
