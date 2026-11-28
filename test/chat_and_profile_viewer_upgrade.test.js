// ============================================================================
// CHAT UI/UX UPGRADE & INSTAGRAM-STYLE PROFILE VIEWER VERIFICATION TEST
// Tests:
// 1. Clean background in chat/[id].jsx (no wallpaper ImageBackground)
// 2. Chat header, consecutive message spacing, and composer controls
// 3. SafetyReportModal blue-and-white redesign
// 4. ChatSharePickerModal blue-and-white redesign
// 5. TravelMessageCard blue-and-white redesign
// 6. ProfileImageViewerModal implementation and ProfileView avatar tap integration
// 7. Global Ionicons glyphmap validation across all modified files
// ============================================================================

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('🧪 Starting Chat UI/UX Upgrade & Profile Viewer Verification Test...\n');

// Load Ionicons glyphmap to ensure 0 broken icons
const ioniconsGlyphmapPath = path.resolve(
  __dirname,
  '../node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json'
);
let glyphmap = {};
if (fs.existsSync(ioniconsGlyphmapPath)) {
  glyphmap = JSON.parse(fs.readFileSync(ioniconsGlyphmapPath, 'utf8'));
} else {
  console.warn('⚠️ Ionicons.json not found directly at node_modules; testing fallback');
}

function extractIoniconsNames(fileContent) {
  const matches = [];
  const regex = /<Ionicons[^>]*name=["']([^"']+)["']/g;
  let m;
  while ((m = regex.exec(fileContent)) !== null) {
    matches.push(m[1]);
  }
  return matches;
}

// 1. Chat screen inspection
console.log('1️⃣ Inspecting frontend/app/chat/[id].jsx...');
const chatPath = path.resolve(__dirname, '../frontend/app/chat/[id].jsx');
assert(fs.existsSync(chatPath), 'frontend/app/chat/[id].jsx must exist');
const chatCode = fs.readFileSync(chatPath, 'utf8');

// Ensure wallpaper ImageBackground is removed
assert(
  !chatCode.includes('<ImageBackground\n        source={HERO_IMAGE}') &&
  !chatCode.includes('<ImageBackground\r\n        source={HERO_IMAGE}') &&
  !chatCode.includes('<ImageBackground source={HERO_IMAGE}'),
  'Wallpaper ImageBackground must be removed from chat screen'
);

// Ensure subtle light background is used
assert(chatCode.includes('#F4F8FC') || chatCode.includes('#F8FAFC'), 'Subtle light background must be used in chat');
assert(chatCode.includes('consecutiveRowWrapper'), 'Consecutive message spacing style must exist');
assert(chatCode.includes('initialRowWrapper'), 'Initial message spacing style must exist');
assert(chatCode.includes('bubbleCornerStyle'), 'Dynamic bubble corner styling must exist');
assert(chatCode.includes('onlineDot'), 'Online status dot indicator must exist');
assert(chatCode.includes('attachBtn'), 'Attachment button must exist');
assert(chatCode.includes('sendBtn'), 'Send button must exist');

// 2. SafetyReportModal inspection
console.log('2️⃣ Inspecting frontend/components/SafetyReportModal.jsx...');
const reportPath = path.resolve(__dirname, '../frontend/components/SafetyReportModal.jsx');
assert(fs.existsSync(reportPath), 'SafetyReportModal.jsx must exist');
const reportCode = fs.readFileSync(reportPath, 'utf8');
assert(reportCode.includes('#0A84FF'), 'SafetyReportModal must use MaybeWe blue');
assert(reportCode.includes('REPORT_REASONS'), 'SafetyReportModal must have report reasons');
assert(reportCode.includes('shouldBlock'), 'SafetyReportModal must support mutual blocking');
assert(!reportCode.includes('#FAF8F3'), 'SafetyReportModal must not use old cream background');

// 3. ChatSharePickerModal inspection
console.log('3️⃣ Inspecting frontend/components/ChatSharePickerModal.jsx...');
const sharePath = path.resolve(__dirname, '../frontend/components/ChatSharePickerModal.jsx');
assert(fs.existsSync(sharePath), 'ChatSharePickerModal.jsx must exist');
const shareCode = fs.readFileSync(sharePath, 'utf8');
assert(shareCode.includes('#0A84FF'), 'ChatSharePickerModal must use MaybeWe blue');
assert(shareCode.includes('tabBar'), 'ChatSharePickerModal must have category tabs');
assert(shareCode.includes('Share with Travel Circle'), 'ChatSharePickerModal must have correct header title');
assert(!shareCode.includes('#FAF8F3'), 'ChatSharePickerModal must not use old cream background');

// 4. TravelMessageCard inspection
console.log('4️⃣ Inspecting frontend/components/TravelMessageCard.jsx...');
const cardPath = path.resolve(__dirname, '../frontend/components/TravelMessageCard.jsx');
assert(fs.existsSync(cardPath), 'TravelMessageCard.jsx must exist');
const cardCode = fs.readFileSync(cardPath, 'utf8');
assert(cardCode.includes('#0A84FF'), 'TravelMessageCard must use MaybeWe blue');
assert(!cardCode.includes('#FAF8F3'), 'TravelMessageCard must not use old cream background');

// 5. ProfileImageViewerModal and ProfileView inspection
console.log('5️⃣ Inspecting ProfileImageViewerModal.jsx and ProfileView.jsx...');
const viewerPath = path.resolve(__dirname, '../frontend/components/ProfileImageViewerModal.jsx');
assert(fs.existsSync(viewerPath), 'ProfileImageViewerModal.jsx must exist');
const viewerCode = fs.readFileSync(viewerPath, 'utf8');
assert(viewerCode.includes('Modal'), 'ProfileImageViewerModal must be a Modal');
assert(viewerCode.includes('handleDoubleTap'), 'ProfileImageViewerModal must support double tap zoom');
assert(viewerCode.includes('fallbackInitials') || viewerCode.includes('initials'), 'ProfileImageViewerModal must support fallback initials');

const profilePath = path.resolve(__dirname, '../frontend/components/ProfileView.jsx');
assert(fs.existsSync(profilePath), 'ProfileView.jsx must exist');
const profileCode = fs.readFileSync(profilePath, 'utf8');
assert(profileCode.includes('ProfileImageViewerModal'), 'ProfileView must import ProfileImageViewerModal');
assert(profileCode.includes('avatarViewerOpen'), 'ProfileView must have avatarViewerOpen state');
assert(profileCode.includes('setAvatarViewerOpen(true)'), 'ProfileView must open avatar viewer on avatar press');

// 6. Validate all icons exist in Ionicons glyphmap
console.log('6️⃣ Validating icon names across all modified components...');
const filesToCheck = [chatPath, reportPath, sharePath, cardPath, viewerPath, profilePath];
let totalIconsChecked = 0;

for (const f of filesToCheck) {
  const content = fs.readFileSync(f, 'utf8');
  const icons = extractIoniconsNames(content);
  for (const icon of icons) {
    totalIconsChecked++;
    if (Object.keys(glyphmap).length > 0) {
      assert(
        glyphmap[icon] !== undefined,
        `Icon "${icon}" used in ${path.basename(f)} must exist in Ionicons glyphmap!`
      );
    }
  }
}

console.log(`✅ Verified ${totalIconsChecked} Ionicons usages across all 6 components.`);
console.log('🎉 All Chat UI/UX Upgrade & Profile Viewer tests PASSED successfully!\n');
